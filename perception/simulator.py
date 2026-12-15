"""Emit candidate input events without accessing hardware."""

import argparse
import json

from shared.events import DEVICE_STATES, PLAYER_IDS, make_event


def cast_event(*, match_id, window_id, player_id, spell_id):
    if not all((match_id.strip(), window_id.strip(), spell_id.strip())):
        raise ValueError("Match, window and spell IDs must be nonempty")
    if player_id not in PLAYER_IDS:
        raise ValueError(f"Unknown player ID: {player_id!r}")

    return make_event(
        "cast",
        source="simulator",
        match_id=match_id,
        cast_window_id=window_id,
        payload={"player_id": player_id, "spell_id": spell_id},
    )


def device_status_event(*, device_id, state):
    if not device_id.strip():
        raise ValueError("Device ID must be nonempty")
    if state not in DEVICE_STATES:
        raise ValueError(f"Unknown device state: {state!r}")

    return make_event(
        "device_status",
        source="simulator",
        payload={"device_id": device_id, "state": state},
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    subcommands = parser.add_subparsers(dest="command", required=True)

    cast = subcommands.add_parser("cast", help="Emit a candidate spell cast")
    cast.add_argument("--match-id", required=True)
    cast.add_argument("--window-id", required=True)
    cast.add_argument("--player", dest="player_id", choices=PLAYER_IDS, required=True)
    cast.add_argument("--spell", dest="spell_id", required=True)
    cast.set_defaults(build_event=cast_event)

    status = subcommands.add_parser("device-status", help="Emit a device status")
    status.add_argument("--device-id", required=True)
    status.add_argument("--state", choices=DEVICE_STATES, required=True)
    status.set_defaults(build_event=device_status_event)

    arguments = vars(parser.parse_args())
    build_event = arguments.pop("build_event")
    arguments.pop("command")
    try:
        event = build_event(**arguments)
    except ValueError as error:
        parser.error(str(error))
    print(json.dumps(event))


if __name__ == "__main__":
    main()
