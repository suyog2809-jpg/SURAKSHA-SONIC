"""
SURAKSHA-SONIC — Hardware Integration & Device Abstraction Layer
Manages serial communication for Arduino UNO (auxiliary telemetry & I2C LCD display)
and surfaces real audio interface telemetry from RealAudioCaptureManager.

ENGINEERING INTEGRITY NOTICE:
An Arduino UNO (ATmega328P @ 16MHz) cannot perform 6-channel 16kHz audio DSP or AI inference.
High-speed synchronized audio acquisition is separated from Arduino serial telemetry.
Hardware status is reported as DISCONNECTED unless a physical connection is verified.
"""
import asyncio
import glob
import json
import math
import os
import re
import time
from datetime import datetime
from typing import Any, Callable, Dict, List, Optional

from app.core.config import settings
from app.database.db import SessionLocal
from app.database.models import AcousticEvent, Alert, MicrophoneChannel, SystemAuditLog


VALID_BAUD_RATES = {9600, 19200, 38400, 57600, 115200, 230400}
ARDUINO_VIDS = {0x2341, 0x2A03, 0x1A86, 0x0403, 0x10C4}


class HardwareManager:
    def __init__(self):
        configured_mode = settings.DEFAULT_OPERATING_MODE.upper()
        self.operating_mode: str = "HARDWARE" if configured_mode == "HARDWARE" else "DEMONSTRATION"
        self.serial_port: str = settings.DEFAULT_SERIAL_PORT
        self.baud_rate: int = settings.SERIAL_BAUD_RATE
        self.connection_timeout_s: float = 1.5
        self.heartbeat_timeout_s: float = 12.0

        self.is_serial_connected: bool = False
        self.is_audio_interface_connected: bool = False
        self.auto_reconnect: bool = True
        self._user_disconnected: bool = False
        self._serial_conn = None
        self._serial_task: Optional[asyncio.Task] = None
        self._broadcast_fn: Optional[Callable] = None

        # Serial telemetry & diagnostics counters
        self.last_packet_at: Optional[str] = None
        self.last_heartbeat_ts: Optional[float] = None
        self.packets_received: int = 0
        self.validation_errors: int = 0
        self.reconnect_attempts: int = 0
        self.disconnect_reason: Optional[str] = None
        self.recent_serial_packets: List[Dict[str, Any]] = []

        # Audio Acquisition Device Settings
        self.audio_device_name: str = "Multichannel USB Audio Interface / Host Mic"
        self.audio_sample_rate: int = settings.DEFAULT_SAMPLE_RATE
        self.audio_bit_depth: int = 24
        self.channel_mapping: Dict[str, int] = {
            "MIC-01": 1, "MIC-02": 2, "MIC-03": 3,
            "MIC-04": 4, "MIC-05": 5, "MIC-06": 6,
        }

        # LCD I2C Status
        self.lcd_i2c_address: str = "0x27"
        self.lcd_line1: str = "SURAKSHA-SONIC"
        self.lcd_line2: str = "SYS: DEMO ACTIVE"

        self.diagnostic_logs: List[Dict[str, Any]] = [
            {
                "timestamp": datetime.utcnow().isoformat(),
                "level": "INFO",
                "component": "HARDWARE_SUBSYSTEM",
                "message": "Hardware abstraction layer initialized. Defaulting to safe Demonstration Mode.",
            },
            {
                "timestamp": datetime.utcnow().isoformat(),
                "level": "NOTICE",
                "component": "ARCH_CHECK",
                "message": "Arduino UNO designated strictly as Serial Auxiliary Controller (telemetry/LCD). Audio capture routed via PortAudio audio adapter.",
            },
        ]

    def set_broadcast_callback(self, fn: Callable):
        self._broadcast_fn = fn

    def log_diag(self, level: str, component: str, message: str):
        self.diagnostic_logs.append({
            "timestamp": datetime.utcnow().isoformat(),
            "level": level,
            "component": component,
            "message": message,
        })
        if len(self.diagnostic_logs) > 100:
            self.diagnostic_logs = self.diagnostic_logs[-100:]

    def list_serial_ports(self) -> Dict[str, Any]:
        """Enumerates host serial ports and identifies USB-Serial / Arduino UNO candidates."""
        ports: List[Dict[str, Any]] = []
        pyserial_installed = False

        try:
            import serial.tools.list_ports
            pyserial_installed = True
            for info in serial.tools.list_ports.comports():
                dev = info.device
                desc = info.description or "Serial Device"
                hwid = info.hwid or ""
                vid = getattr(info, "vid", None)
                pid = getattr(info, "pid", None)
                lower_dev = dev.lower()
                is_bt = "bluetooth" in lower_dev or "blth" in lower_dev
                is_usb = (
                    "usbmodem" in lower_dev
                    or "usbserial" in lower_dev
                    or "wchusb" in lower_dev
                    or "slab" in lower_dev
                    or "ttyacm" in lower_dev
                    or "ttyusb" in lower_dev
                    or (vid in ARDUINO_VIDS if vid is not None else False)
                )
                ports.append({
                    "port": dev,
                    "description": desc,
                    "manufacturer": getattr(info, "manufacturer", None) or "Unknown",
                    "hwid": hwid,
                    "vid": hex(vid) if vid is not None else None,
                    "pid": hex(pid) if pid is not None else None,
                    "port_type": "BLUETOOTH" if is_bt else ("USB_SERIAL" if is_usb else "OTHER"),
                    "is_arduino_candidate": is_usb and not is_bt,
                })
        except ImportError:
            pass

        if not ports:
            for dev in sorted(set(glob.glob("/dev/cu.*") + glob.glob("/dev/tty.*"))):
                lower_dev = dev.lower()
                is_bt = "bluetooth" in lower_dev or "blth" in lower_dev
                is_usb = "usbmodem" in lower_dev or "usbserial" in lower_dev or "wchusb" in lower_dev
                ports.append({
                    "port": dev,
                    "description": "POSIX Serial Device",
                    "manufacturer": "Unknown",
                    "hwid": "POSIX",
                    "vid": None,
                    "pid": None,
                    "port_type": "BLUETOOTH" if is_bt else ("USB_SERIAL" if is_usb else "OTHER"),
                    "is_arduino_candidate": is_usb and not is_bt,
                })

        arduino_candidates = [p for p in ports if p["is_arduino_candidate"]]
        return {
            "pyserial_installed": pyserial_installed,
            "ports": ports,
            "arduino_candidates": arduino_candidates,
            "arduino_detected": len(arduino_candidates) > 0,
        }

    def parse_and_validate_serial_packet(self, raw_line: str) -> Dict[str, Any]:
        """
        Validates incoming Arduino UNO serial frames.
        Accepts:
        - Heartbeats: PONG, OK, READY, HEARTBEAT
        - JSON: {"channel":"MIC-01","signal_dbfs":-28.4,"adc":640,"event":"IMPULSE"}
        - Key/Value: CH=MIC-01,DBFS=-28.4,ADC=640
        """
        if not isinstance(raw_line, str):
            return {"valid": False, "error": "Packet is not a string."}
        line = raw_line.strip()
        if not line:
            return {"valid": False, "error": "Empty serial frame."}
        if len(line) > 512:
            return {"valid": False, "error": "Serial frame exceeds 512-byte safety limit."}

        upper = line.upper()
        if upper in {"PONG", "OK", "READY", "HEARTBEAT"} or upper.startswith("PONG:"):
            return {"valid": True, "packet_type": "HEARTBEAT", "raw": line}

        payload: Dict[str, Any] = {}
        if line.startswith("{") and line.endswith("}"):
            try:
                parsed = json.loads(line)
                if not isinstance(parsed, dict):
                    return {"valid": False, "error": "JSON packet must be an object."}
                payload = parsed
            except json.JSONDecodeError as exc:
                return {"valid": False, "error": f"Invalid JSON telemetry: {exc}"}
        else:
            if "=" in line:
                for token in re.split(r"[,;\s]+", line):
                    if "=" not in token:
                        continue
                    k, v = token.split("=", 1)
                    k_low = k.strip().lower()
                    v_str = v.strip()
                    if k_low in {"ch", "channel", "mic"}:
                        payload["channel"] = v_str.upper()
                    elif k_low in {"dbfs", "signal_dbfs", "rms", "level"}:
                        payload["signal_dbfs"] = v_str
                    elif k_low in {"adc", "raw", "value"}:
                        payload["adc"] = v_str
                    elif k_low in {"event", "trigger", "status"}:
                        payload["event"] = v_str
            else:
                parts = [p.strip() for p in line.split(",")]
                if len(parts) >= 2 and parts[0].upper() in settings.MIC_IDS:
                    payload["channel"] = parts[0].upper()
                    payload["signal_dbfs"] = parts[1]
                    if len(parts) >= 3:
                        payload["adc"] = parts[2]
                else:
                    return {"valid": False, "error": f"Unrecognized serial telemetry format: '{line[:64]}'"}

        channel = str(payload.get("channel") or payload.get("mic") or "MIC-01").upper()
        if channel not in settings.MIC_IDS:
            return {"valid": False, "error": f"Invalid microphone channel '{channel}' (must be MIC-01..MIC-06)."}

        adc_val: Optional[int] = None
        if "adc" in payload and payload["adc"] is not None:
            try:
                adc_num = float(payload["adc"])
                if not math.isfinite(adc_num):
                    raise ValueError("Non-finite ADC")
                adc_int = int(round(adc_num))
                if adc_int < 0 or adc_int > 1023:
                    return {"valid": False, "error": f"ADC value {adc_int} outside 10-bit Arduino range [0, 1023]."}
                adc_val = adc_int
            except (TypeError, ValueError):
                return {"valid": False, "error": f"Malformed ADC value: {payload.get('adc')}"}

        signal_dbfs: Optional[float] = None
        if "signal_dbfs" in payload or "dbfs" in payload or "rms" in payload:
            raw_db = payload.get("signal_dbfs", payload.get("dbfs", payload.get("rms")))
            try:
                db_num = float(raw_db)
                if not math.isfinite(db_num):
                    raise ValueError("Non-finite dBFS")
                if db_num < -120.0 or db_num > 0.0:
                    return {"valid": False, "error": f"signal_dbfs {db_num} outside valid acoustic range [-120.0, 0.0]."}
                signal_dbfs = round(db_num, 2)
            except (TypeError, ValueError):
                return {"valid": False, "error": f"Malformed dBFS value: {raw_db}"}

        if signal_dbfs is None and adc_val is not None:
            dev_from_mid = max(1, abs(adc_val - 512))
            signal_dbfs = round(max(-96.0, min(0.0, 20.0 * math.log10(dev_from_mid / 512.0))), 2)

        if signal_dbfs is None and adc_val is None:
            return {"valid": False, "error": "Telemetry packet missing numeric 'signal_dbfs' or 'adc' measurement."}

        event_flag = str(payload.get("event", "")).strip().upper() or None
        return {
            "valid": True,
            "packet_type": "SENSOR_TELEMETRY",
            "channel_id": channel,
            "signal_dbfs": signal_dbfs,
            "adc": adc_val,
            "event_flag": event_flag,
            "raw": line,
        }

    def process_sensor_payload(self, raw_line: str, data_source: str = "LIVE HARDWARE DATA") -> Dict[str, Any]:
        """Validates an incoming Arduino telemetry line and applies it safely to state & SQLite."""
        parsed = self.parse_and_validate_serial_packet(raw_line)
        if not parsed["valid"]:
            self.validation_errors += 1
            self.log_diag("WARN", "SERIAL_VALIDATION", parsed["error"])
            return {"accepted": False, "error": parsed["error"], "data_source": data_source}

        now_iso = datetime.utcnow().isoformat()
        self.last_packet_at = now_iso
        self.last_heartbeat_ts = time.time()
        self.packets_received += 1

        if parsed["packet_type"] == "HEARTBEAT":
            return {"accepted": True, "packet": parsed, "data_source": data_source}

        channel_id = parsed["channel_id"]
        signal_dbfs = parsed["signal_dbfs"]
        is_active = signal_dbfs > -38.0
        processing_mode = "LIVE_HARDWARE_DATA" if data_source == "LIVE HARDWARE DATA" else "SOFTWARE_TEST_DATA"

        record = {
            "timestamp": now_iso,
            "data_source": data_source,
            **parsed,
        }
        self.recent_serial_packets.append(record)
        self.recent_serial_packets = self.recent_serial_packets[-25:]

        evt_id = None
        db = SessionLocal()
        try:
            mic = db.query(MicrophoneChannel).filter(MicrophoneChannel.channel_id == channel_id).first()
            if mic:
                mic.source_type = processing_mode
                mic.status = "ONLINE" if data_source == "LIVE HARDWARE DATA" else "SIMULATED"
                mic.signal_level_dbfs = signal_dbfs
                mic.audio_activity = "ACTIVE" if is_active else "SILENT"
                mic.last_updated = datetime.utcnow()

            if parsed.get("event_flag") or signal_dbfs > -22.0:
                evt_count = db.query(AcousticEvent).count() + 1
                evt_id = f"EVT-{datetime.utcnow().year}-{evt_count:04d}-{int(time.time() * 10) % 1000:03d}"
                severity = "WARNING" if signal_dbfs > -22.0 else "INFORMATION"
                db.add(
                    AcousticEvent(
                        event_id=evt_id,
                        timestamp=datetime.utcnow(),
                        sound_category="Unknown or unclassified audio",
                        confidence=0.65,
                        source_channel=channel_id,
                        processing_mode=processing_mode,
                        verification_status="UNVERIFIED",
                        is_alert=signal_dbfs > -22.0,
                        severity=severity,
                        peak_dbfs=signal_dbfs,
                        dominant_frequency_hz=0.0,
                        spectral_centroid=0.0,
                        localization_status="UNAVAILABLE",
                        operator_notes=f"[{data_source}] Arduino serial telemetry trigger (ADC={parsed.get('adc')}, Flag={parsed.get('event_flag')}). Waveform audio requires audio interface.",
                    )
                )
            db.commit()
        finally:
            db.close()

        return {
            "accepted": True,
            "packet": parsed,
            "event_id": evt_id,
            "data_source": data_source,
        }

    def get_hardware_status(self) -> Dict[str, Any]:
        """Returns comprehensive hardware diagnostics including serial & audio interfaces."""
        serial_ports_info = self.list_serial_ports()

        try:
            from app.audio.capture import audio_capture_manager
            audio_live = audio_capture_manager.get_status()
            self.is_audio_interface_connected = audio_live["input_detected"]
        except Exception:
            audio_live = {
                "input_detected": False,
                "devices": [],
                "active_device": None,
                "is_live_monitoring": False,
                "multichannel_capability": "Audio capture module unavailable",
            }

        return {
            "operating_mode": self.operating_mode,
            "serial_connection": {
                "port": self.serial_port,
                "baud_rate": self.baud_rate,
                "status": "ONLINE" if self.is_serial_connected else "DISCONNECTED",
                "controller": "Arduino UNO (ATmega328P, 16 MHz) — Auxiliary Telemetry & LCD Only",
                "verified_hardware": self.is_serial_connected,
                "auto_reconnect": self.auto_reconnect,
                "packets_received": self.packets_received,
                "validation_errors": self.validation_errors,
                "last_packet_at": self.last_packet_at,
                "disconnect_reason": self.disconnect_reason,
                "recent_packets": self.recent_serial_packets[-8:],
            },
            "available_serial_ports": serial_ports_info,
            "audio_acquisition": {
                "device_name": (
                    audio_live["active_device"]["name"]
                    if audio_live.get("active_device")
                    else "No physical audio interface detected"
                ),
                "status": (
                    "STREAMING"
                    if audio_live.get("is_live_monitoring")
                    else ("READY" if audio_live.get("input_detected") else "DISCONNECTED")
                ),
                "sample_rate": (
                    audio_live["active_device"]["default_samplerate"]
                    if audio_live.get("active_device")
                    else self.audio_sample_rate
                ),
                "bit_depth": self.audio_bit_depth,
                "channels": (
                    audio_live["active_device"]["max_input_channels"]
                    if audio_live.get("active_device")
                    else 0
                ),
                "capsule_type": "CMA-454PF-W Electret Condenser / Host Audio Interface",
                "channel_mapping": self.channel_mapping,
                "verified_hardware": bool(audio_live.get("input_detected")),
                "live_audio": audio_live,
            },
            "lcd_display": {
                "interface": "I2C 2-Wire (SDA/SCL)",
                "i2c_address": self.lcd_i2c_address,
                "dimensions": "16x2 Character Matrix",
                "line1": self.lcd_line1,
                "line2": self.lcd_line2,
                "status": "ACTIVE" if self.is_serial_connected else "SIMULATED_PREVIEW",
            },
            "diagnostic_logs": self.diagnostic_logs[-20:],
        }

    def update_lcd(self, line1: str, line2: str) -> Dict[str, Any]:
        """Updates the I2C LCD character display (via persistent serial handle if connected)."""
        self.lcd_line1 = (line1[:16]).ljust(16)
        self.lcd_line2 = (line2[:16]).ljust(16)
        self.log_diag("INFO", "LCD_I2C", f"LCD buffer updated: L1='{self.lcd_line1.strip()}', L2='{self.lcd_line2.strip()}'")
        serial_transmitted = False
        if self.is_serial_connected and self._serial_conn is not None:
            try:
                self._serial_conn.write(f"LCD:{self.lcd_line1.strip()}|{self.lcd_line2.strip()}\n".encode("utf-8"))
                self._serial_conn.flush()
                serial_transmitted = True
            except Exception as e:
                self._handle_serial_disconnect(f"Serial LCD write failed: {e}")
        return {
            "success": True,
            "line1": self.lcd_line1,
            "line2": self.lcd_line2,
            "status": "SENT_TO_I2C" if serial_transmitted else "SIMULATED_DISPLAY",
        }

    def _close_serial_handle(self):
        if self._serial_conn is not None:
            try:
                self._serial_conn.close()
            except Exception:
                pass
            self._serial_conn = None

    def _handle_serial_disconnect(self, reason: str):
        was_connected = self.is_serial_connected
        self._close_serial_handle()
        self.is_serial_connected = False
        self.disconnect_reason = reason
        if was_connected:
            self.log_diag("WARN", "SERIAL_DISCONNECT", reason)
            db = SessionLocal()
            try:
                db.add(SystemAuditLog(category="SYSTEM", message="Arduino serial connection lost", details=reason))
                db.commit()
            finally:
                db.close()

    def disconnect_serial(self) -> Dict[str, Any]:
        self._user_disconnected = True
        self._close_serial_handle()
        self.is_serial_connected = False
        self.disconnect_reason = "Disconnected by operator"
        self.log_diag("INFO", "SERIAL_PROBE", f"Serial port {self.serial_port} closed by operator.")
        return {"connected": False, "port": self.serial_port, "message": "Serial connection closed."}

    def test_connection(self, port: str, baud_rate: int) -> Dict[str, Any]:
        """Attempts physical serial probe and keeps an open connection when verified."""
        if baud_rate not in VALID_BAUD_RATES:
            return {"connected": False, "error": f"Unsupported baud rate {baud_rate}. Choose one of {sorted(VALID_BAUD_RATES)}."}

        self.serial_port = port.strip()
        self.baud_rate = baud_rate
        self._user_disconnected = False
        self._close_serial_handle()

        try:
            import serial
        except ImportError:
            self.is_serial_connected = False
            self.disconnect_reason = "pyserial library not installed"
            return {
                "connected": False,
                "error": "pyserial not installed. Remaining in Demonstration Mode.",
            }

        ports_info = self.list_serial_ports()
        available_names = [p["port"] for p in ports_info["ports"]]
        port_entry = next((p for p in ports_info["ports"] if p["port"] == self.serial_port), None)

        if port_entry and port_entry["port_type"] == "BLUETOOTH":
            self.is_serial_connected = False
            self.disconnect_reason = "Selected port is a Bluetooth port, not Arduino USB-Serial."
            self.log_diag("NOTICE", "SERIAL_PROBE", f"Rejected Bluetooth port {self.serial_port} for Arduino UNO.")
            return {
                "connected": False,
                "available_ports": available_names,
                "error": f"{self.serial_port} is a Bluetooth port. Connect Arduino UNO via USB (/dev/cu.usbmodem* or /dev/cu.usbserial*).",
            }

        if self.serial_port not in available_names and not os.path.exists(self.serial_port):
            self.is_serial_connected = False
            self.disconnect_reason = f"Device {self.serial_port} not attached."
            self.log_diag("NOTICE", "SERIAL_PROBE", f"Port {self.serial_port} not found. Remaining in Demonstration Mode.")
            return {
                "connected": False,
                "available_ports": available_names,
                "arduino_candidates": [p["port"] for p in ports_info["arduino_candidates"]],
                "error": f"Device {self.serial_port} not attached. Physical Arduino UNO USB connection required for Hardware Mode.",
            }

        try:
            ser = serial.Serial(
                self.serial_port,
                self.baud_rate,
                timeout=self.connection_timeout_s,
                write_timeout=self.connection_timeout_s,
            )
            time.sleep(0.35)
            ser.reset_input_buffer()
            ser.write(b"PING\n")
            ser.flush()
            response = ser.readline().decode("utf-8", errors="ignore").strip()

            if not response:
                ser.close()
                self.is_serial_connected = False
                self.disconnect_reason = f"Handshake timeout ({self.connection_timeout_s}s) on {self.serial_port}"
                self.log_diag("WARN", "SERIAL_PROBE", self.disconnect_reason)
                return {
                    "connected": False,
                    "error": f"Port {self.serial_port} opened, but Arduino did not respond within {self.connection_timeout_s}s.",
                }

            self._serial_conn = ser
            self.is_serial_connected = True
            self.disconnect_reason = None
            self.last_heartbeat_ts = time.time()
            self.log_diag("INFO", "SERIAL_PROBE", f"Arduino UNO verified on {self.serial_port} ({self.baud_rate} baud). Handshake: '{response}'")

            if response.upper() not in {"PONG", "OK", "READY", "HEARTBEAT"}:
                self.process_sensor_payload(response, data_source="LIVE HARDWARE DATA")

            return {"connected": True, "port": self.serial_port, "baud_rate": self.baud_rate, "response": response}
        except Exception as e:
            self._close_serial_handle()
            self.is_serial_connected = False
            self.disconnect_reason = str(e)
            self.log_diag("WARN", "SERIAL_PROBE", f"Port {self.serial_port} probe failed: {e}")
            return {"connected": False, "error": str(e)}

    async def monitor_serial_loop(self):
        """Background monitor for incoming Arduino packets, disconnect detection, and auto-recovery."""
        while True:
            try:
                if self.is_serial_connected and self._serial_conn is not None:
                    if not os.path.exists(self.serial_port):
                        self._handle_serial_disconnect(f"Physical device {self.serial_port} removed.")
                        if self._broadcast_fn:
                            await self._broadcast_fn({"type": "HARDWARE_STATUS_UPDATE", "serial_connected": False, "reason": self.disconnect_reason})
                    else:
                        try:
                            if getattr(self._serial_conn, "in_waiting", 0) > 0:
                                raw = self._serial_conn.readline().decode("utf-8", errors="ignore").strip()
                                if raw:
                                    res = self.process_sensor_payload(raw, data_source="LIVE HARDWARE DATA")
                                    if res.get("accepted") and self._broadcast_fn:
                                        pkt = res["packet"]
                                        if pkt.get("packet_type") == "SENSOR_TELEMETRY":
                                            await self._broadcast_fn({
                                                "type": "MIC_TELEMETRY",
                                                "timestamp": datetime.utcnow().isoformat(),
                                                "data_source": "LIVE HARDWARE DATA",
                                                "microphones": [{
                                                    "channel_id": pkt["channel_id"],
                                                    "status": "ONLINE",
                                                    "source_type": "LIVE_HARDWARE_DATA",
                                                    "data_source": "LIVE HARDWARE DATA",
                                                    "signal_level_dbfs": pkt["signal_dbfs"],
                                                    "audio_activity": "ACTIVE" if pkt["signal_dbfs"] > -38.0 else "SILENT",
                                                }],
                                            })
                        except Exception as exc:
                            self._handle_serial_disconnect(f"Serial read failure: {exc}")
                            if self._broadcast_fn:
                                await self._broadcast_fn({"type": "HARDWARE_STATUS_UPDATE", "serial_connected": False, "reason": self.disconnect_reason})
                elif (
                    self.auto_reconnect
                    and not self._user_disconnected
                    and self.disconnect_reason
                    and os.path.exists(self.serial_port)
                    and "bluetooth" not in self.serial_port.lower()
                ):
                    self.reconnect_attempts += 1
                    res = await asyncio.to_thread(self.test_connection, self.serial_port, self.baud_rate)
                    if res.get("connected") and self._broadcast_fn:
                        await self._broadcast_fn({"type": "HARDWARE_STATUS_UPDATE", "serial_connected": True, "port": self.serial_port})

                await asyncio.sleep(0.5)
            except asyncio.CancelledError:
                break
            except Exception:
                await asyncio.sleep(1.5)


hardware_manager = HardwareManager()
