"""Timezone helpers. Streak days are the student's LOCAL calendar days, so a streak
resets at their local midnight regardless of where the server runs."""
from datetime import date, datetime, timedelta
from functools import lru_cache
from zoneinfo import ZoneInfo, available_timezones

from . import clock


@lru_cache(maxsize=1)
def _zones() -> dict[str, str]:
    return {name.lower(): name for name in available_timezones()}


def is_valid_tz(tz) -> bool:
    return isinstance(tz, str) and tz.lower() in _zones()


@lru_cache(maxsize=700)
def _zone(tz: str) -> ZoneInfo:
    return ZoneInfo(_zones().get((tz or "").lower(), "UTC"))


def local_now(tz: str, moment: datetime | None = None) -> datetime:
    return (moment or clock.now()).astimezone(_zone(tz))


def local_date(tz: str, moment: datetime | None = None) -> str:
    """'YYYY-MM-DD' for the student's local date right now (or at `moment`)."""
    return local_now(tz, moment).date().isoformat()


def local_minutes(tz: str, moment: datetime | None = None) -> int:
    """Minutes since local midnight."""
    t = local_now(tz, moment)
    return t.hour * 60 + t.minute


def ms_until_local_midnight(tz: str) -> int:
    t = local_now(tz)
    return (86400 - (t.hour * 3600 + t.minute * 60 + t.second)) * 1000


def add_days(ymd: str, n: int) -> str:
    return (date.fromisoformat(ymd) + timedelta(days=n)).isoformat()


def diff_days(a: str, b: str) -> int:
    """b - a in days."""
    return (date.fromisoformat(b) - date.fromisoformat(a)).days


def iso_week(ymd: str) -> str:
    """ISO week key like '2026-W48'."""
    year, week, _ = date.fromisoformat(ymd).isocalendar()
    return f"{year}-W{week:02d}"


def week_start(ymd: str) -> str:
    """Monday of the ISO week containing ymd."""
    d = date.fromisoformat(ymd)
    return (d - timedelta(days=d.weekday())).isoformat()


def hhmm_to_minutes(s: str) -> int:
    h, m = s.split(":")
    return int(h) * 60 + int(m)
