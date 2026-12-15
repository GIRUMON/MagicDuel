"""Common envelope for the draft MagicDuel event protocol."""

from datetime import datetime, timezone
from uuid import uuid4


VERSION = "0.1"
EVENT_TYPES = ("cast", "battle_state", "feedback", "device_status")
PLAYER_IDS = ("p1", "p2")
DEVICE_STATES = ("connected", "disconnected", "error")


def make_event(event_type, *, source, payload, match_id=None, cast_window_id=None):
    """Build an envelope for a new event. Keep it intact when resending."""
    if event_type not in EVENT_TYPES:
        raise ValueError(f"Unknown event type: {event_type!r}")

    return {
        "version": VERSION,
        "event_id": str(uuid4()),
        "type": event_type,
        "timestamp": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        "source": source,
        "match_id": match_id,
        "cast_window_id": cast_window_id,
        "payload": payload,
    }
