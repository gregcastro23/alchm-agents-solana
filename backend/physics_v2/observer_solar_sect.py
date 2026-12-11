"""Lightweight zero-dependency solar-altitude sect check for NEW_YORK_OBSERVER
(40.7128 deg N, -74.0060 deg E).

Python mirror of ``lib/astrology/observerSolarSect.ts``.
"""

from datetime import datetime, timezone
import math
from typing import Optional

NEW_YORK_OBSERVER_COORDS = {
    "latitude": 40.7128,
    "longitude": -74.006,
}

_DEG_TO_RAD = math.pi / 180.0
_J2000_EPOCH_MS = 946_728_000_000.0  # 2000-01-01T12:00:00.000Z
_MS_PER_DAY = 86_400_000.0
_HORIZON_REFRACTION_DEG = 0.5667


def _wrap_degrees(deg: float) -> float:
    return math.fmod(math.fmod(deg, 360.0) + 360.0, 360.0)


def is_new_york_sky_diurnal_lite(dt: Optional[datetime] = None) -> bool:
    """UTC-safe solar altitude sect check for NEW_YORK_OBSERVER.

    Naive datetimes are treated as UTC (matching backend/utils.py convention).
    """
    if dt is None:
        aware = datetime.now(timezone.utc)
    elif dt.tzinfo is None:
        aware = dt.replace(tzinfo=timezone.utc)
    else:
        aware = dt.astimezone(timezone.utc)

    ms = aware.timestamp() * 1000.0
    if not math.isfinite(ms):
        return False

    days_from_j2000 = (ms - _J2000_EPOCH_MS) / _MS_PER_DAY
    mean_lon_deg = _wrap_degrees(280.46 + 0.9856474 * days_from_j2000)
    mean_anomaly_rad = (
        _wrap_degrees(357.528 + 0.9856003 * days_from_j2000) * _DEG_TO_RAD
    )
    ecliptic_lon_rad = (
        mean_lon_deg
        + 1.915 * math.sin(mean_anomaly_rad)
        + 0.02 * math.sin(2.0 * mean_anomaly_rad)
    ) * _DEG_TO_RAD
    obliquity_rad = (23.439 - 0.0000004 * days_from_j2000) * _DEG_TO_RAD

    right_ascension_rad = math.atan2(
        math.cos(obliquity_rad) * math.sin(ecliptic_lon_rad),
        math.cos(ecliptic_lon_rad),
    )
    declination_rad = math.asin(
        math.sin(obliquity_rad) * math.sin(ecliptic_lon_rad)
    )

    gmst_deg = _wrap_degrees(280.46061837 + 360.98564736629 * days_from_j2000)
    hour_angle_rad = (
        gmst_deg + NEW_YORK_OBSERVER_COORDS["longitude"]
    ) * _DEG_TO_RAD - right_ascension_rad
    lat_rad = NEW_YORK_OBSERVER_COORDS["latitude"] * _DEG_TO_RAD

    sin_alt = (
        math.sin(lat_rad) * math.sin(declination_rad)
        + math.cos(lat_rad) * math.cos(declination_rad) * math.cos(hour_angle_rad)
    )
    clamped_sin_alt = max(-1.0, min(1.0, sin_alt))
    geometric_alt_deg = math.asin(clamped_sin_alt) / _DEG_TO_RAD

    return geometric_alt_deg + _HORIZON_REFRACTION_DEG > 0.0

