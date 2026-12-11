/**
 * SURAKSHA-SONIC — Core TypeScript Interfaces
 */

export type OperatingMode = 'DEMONSTRATION' | 'HARDWARE';

export type AlertSeverity = 'INFORMATION' | 'WARNING' | 'CRITICAL';

export type AlertStatus = 'NEW' | 'ACKNOWLEDGED' | 'REVIEWED' | 'RESOLVED';

export type SensorStatus = 'ONLINE' | 'OFFLINE' | 'DEGRADED' | 'SIMULATED';

export interface MicrophoneChannel {
  channel_id: string;
  name: string;
  status: SensorStatus;
  source_type: 'SIMULATED' | 'HARDWARE';
  signal_level_dbfs: number;
  audio_activity: 'SILENT' | 'ACTIVE' | 'OVERLOAD';
  snr_db: number;
  x_pos: number;
  y_pos: number;
  z_pos: number;
  is_enabled: boolean;
  hardware_pin?: string;
  last_updated: string;
}

export interface AcousticEvent {
  id: number;
  event_id: string;
  timestamp: string;
  sound_category: string;
  confidence: number;
  source_channel: string;
  processing_mode: string;
  verification_status: 'UNVERIFIED' | 'VERIFIED' | 'REJECTED';
  is_alert: boolean;
  severity: AlertSeverity;
  duration_ms: number;
  peak_dbfs: number;
  dominant_frequency_hz: number;
  spectral_centroid: number;
  azimuth_deg?: number;
  distance_m?: number;
  localization_status: 'CALCULATED' | 'SIMULATED' | 'UNAVAILABLE';
  operator_notes?: string;
}

export interface SecurityAlert {
  id: number;
  alert_id: string;
  event_id: string;
  category: string;
  severity: AlertSeverity;
  source_channel: string;
  confidence: number;
  operating_mode: OperatingMode;
  status: AlertStatus;
  is_human_confirmed: boolean;
  operator_notes?: string;
  created_at: string;
  updated_at: string;
}

export interface TDOAPairResult {
  mic_a: string;
  mic_b: string;
  mic_a_coords: { x: number; y: number };
  mic_b_coords: { x: number; y: number };
  distance_between_mics_m: number;
  speed_of_sound_ms: number;
  time_delay_delta_t_ms: number;
  path_length_delta_d_m: number;
  estimated_bearing_deg?: number;
  cross_correlation_peak: number;
  localization_status: 'CALCULATED' | 'SIMULATED' | 'UNAVAILABLE';
  explanation: string;
  correlation_lags: number[];
  correlation_values: number[];
  mic_a_waveform: number[];
  mic_b_waveform: number[];
}
