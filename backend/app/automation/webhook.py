"""
SURAKSHA-SONIC — n8n Automation & Webhook Dispatcher
Provides structured incident dispatching, retry handling, and delivery logging.
"""
import time
import requests
from datetime import datetime
from typing import Dict, Any, List, Optional
from app.core.config import settings
from app.database.db import SessionLocal
from app.database.models import WebhookDeliveryLog

class WebhookManager:
    def __init__(self):
        self.webhook_url: str = settings.N8N_WEBHOOK_URL
        self.enabled: bool = settings.N8N_ENABLED
        self.filter_categories: List[str] = []
        self.filter_severities: List[str] = ["WARNING", "CRITICAL"]
        self.last_delivery: Optional[Dict[str, Any]] = None

    def update_config(self, url: str, enabled: bool, categories: List[str], severities: List[str]):
        self.webhook_url = url.strip()
        self.enabled = enabled
        self.filter_categories = categories
        self.filter_severities = severities

    def should_dispatch(self, category: str, severity: str) -> bool:
        if not self.enabled or not self.webhook_url:
            return False
        if self.filter_severities and severity not in self.filter_severities:
            return False
        if self.filter_categories and category not in self.filter_categories:
            return False
        return True

    def dispatch_event(self, event_data: Dict[str, Any]) -> Dict[str, Any]:
        """Dispatches an event payload to n8n webhook with retry handling."""
        if not self.enabled or not self.webhook_url:
            return {"dispatched": False, "reason": "Webhook disabled or URL not configured"}

        payload = {
            "platform": "SURAKSHA-SONIC",
            "tagline": "Hearing Danger, Securing Borders",
            "project_owner": "Suyog Pawar",
            "timestamp": datetime.utcnow().isoformat(),
            "event_id": event_data.get("event_id"),
            "category": event_data.get("sound_category"),
            "confidence": event_data.get("confidence"),
            "severity": event_data.get("severity"),
            "source_channel": event_data.get("source_channel"),
            "processing_mode": event_data.get("processing_mode", "DEMONSTRATION"),
            "azimuth_deg": event_data.get("azimuth_deg"),
            "distance_m": event_data.get("distance_m"),
            "localization_status": event_data.get("localization_status"),
            "operator_notes": event_data.get("operator_notes", "")
        }

        success = False
        status_code = None
        error_msg = None
        max_retries = 2

        for attempt in range(max_retries):
            try:
                res = requests.post(
                    self.webhook_url,
                    json=payload,
                    timeout=settings.WEBHOOK_TIMEOUT_SECONDS,
                    headers={"Content-Type": "application/json", "User-Agent": "SurakshaSonic-Automation/1.0"}
                )
                status_code = res.status_code
                if 200 <= status_code < 300:
                    success = True
                    break
                else:
                    error_msg = f"HTTP {status_code}: {res.text[:100]}"
            except Exception as e:
                error_msg = str(e)
                time.sleep(0.5)

        # Log delivery
        db = SessionLocal()
        try:
            log_entry = WebhookDeliveryLog(
                event_id=event_data.get("event_id"),
                webhook_url=self.webhook_url,
                status_code=status_code,
                success=success,
                payload_summary=f"Event {event_data.get('event_id')} ({event_data.get('sound_category')})",
                error_message=error_msg
            )
            db.add(log_entry)
            db.commit()
        finally:
            db.close()

        delivery_record = {
            "success": success,
            "status_code": status_code,
            "error": error_msg,
            "timestamp": datetime.utcnow().isoformat()
        }
        self.last_delivery = delivery_record
        return delivery_record

    def test_webhook(self, target_url: str) -> Dict[str, Any]:
        """Sends an immediate test ping payload to verify n8n webhook connectivity."""
        if not target_url:
            return {"success": False, "status_code": None, "message": "Webhook URL cannot be empty."}

        test_payload = {
            "platform": "SURAKSHA-SONIC",
            "type": "TEST_CONNECTIVITY_PING",
            "message": "SURAKSHA-SONIC n8n Automation Bridge Test",
            "timestamp": datetime.utcnow().isoformat(),
            "operator": "Suyog Pawar",
            "status": "OPERATIONAL"
        }

        try:
            res = requests.post(
                target_url,
                json=test_payload,
                timeout=5.0,
                headers={"Content-Type": "application/json", "User-Agent": "SurakshaSonic-Automation/1.0"}
            )
            is_ok = 200 <= res.status_code < 300
            return {
                "success": is_ok,
                "status_code": res.status_code,
                "message": f"Webhook responded with HTTP {res.status_code}." if is_ok else f"Target returned error status {res.status_code}."
            }
        except Exception as e:
            return {
                "success": False,
                "status_code": None,
                "message": f"Failed to connect to webhook: {str(e)}"
            }

webhook_manager = WebhookManager()
