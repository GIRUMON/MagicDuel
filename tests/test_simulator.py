import json
import subprocess
import sys
import unittest
from datetime import datetime, timezone
from uuid import UUID

from perception.simulator import cast_event


class SimulatorTest(unittest.TestCase):
    def test_cast_candidates_carry_current_match_and_window(self):
        fields = dict(match_id="match", window_id="window", player_id="p1", spell_id="spell")
        event = cast_event(**fields)

        self.assertEqual(event["version"], "0.1")
        self.assertEqual(event["type"], "cast")
        self.assertEqual(event["source"], "simulator")
        self.assertEqual(event["match_id"], "match")
        self.assertEqual(event["cast_window_id"], "window")
        self.assertEqual(event["payload"], {"player_id": "p1", "spell_id": "spell"})
        self.assertEqual(UUID(event["event_id"]).version, 4)
        self.assertNotEqual(event["event_id"], cast_event(**fields)["event_id"])
        timestamp = event["timestamp"]
        self.assertRegex(timestamp, r"\.\d{3}Z$")
        self.assertEqual(datetime.fromisoformat(timestamp[:-1] + "+00:00").tzinfo, timezone.utc)

    def test_device_status_cli_emits_one_json_line(self):
        result = subprocess.run(
            [sys.executable, "-m", "perception.simulator", "device-status",
             "--device-id", "demo-camera", "--state", "disconnected"],
            check=True, capture_output=True, text=True,
        )
        self.assertEqual(len(result.stdout.splitlines()), 1)
        event = json.loads(result.stdout)
        self.assertEqual(event["type"], "device_status")
        self.assertEqual(event["source"], "simulator")
        self.assertIsNone(event["match_id"])
        self.assertIsNone(event["cast_window_id"])
        self.assertEqual(event["payload"], {"device_id": "demo-camera", "state": "disconnected"})
