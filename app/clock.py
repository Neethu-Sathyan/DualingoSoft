"""Central clock. All "now" values go through here so that the server - never the
client - decides what day it is (anti-cheat), and so dev tools can time-travel."""
from datetime import datetime, timedelta, timezone

_offset = timedelta(0)


def now() -> datetime:
    return datetime.now(timezone.utc) + _offset


def iso(moment: datetime | None = None) -> str:
    """'2027-01-01T06:05:37.123Z', the format the browser expects."""
    return (moment or now()).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def utc_today() -> str:
    return now().date().isoformat()


def advance(**delta: float) -> None:
    global _offset
    _offset += timedelta(**delta)


def reset() -> None:
    global _offset
    _offset = timedelta(0)


def offset_hours() -> float:
    return _offset.total_seconds() / 3600
