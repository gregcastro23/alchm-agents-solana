"""
Swiss Ephemeris Service and API Endpoints (FastAPI)
===================================================

Provides high-accuracy astronomical calculations using Swiss Ephemeris (via pyswisseph)
for planetary positions, house systems, and consciousness parameters.

Endpoints:
- POST /api/planets/positions
- POST /api/planets/batch-positions
- POST /api/planets/houses
- POST /api/planets/calculate
- GET  /api/planets/available
"""

import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
import swisseph as swe
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from physics_v2 import (
    PLANETARY_SECTARIAN_ESMS_V2,
    calculate_alchemical_from_planets_v2,
    get_gravitational_inertia_v2,
    is_new_york_sky_diurnal_lite,
)

router = APIRouter()

# Planet constants mapped to pyswisseph IDs
PLANETS: Dict[str, int] = {
    "sun": swe.SUN,
    "moon": swe.MOON,
    "mercury": swe.MERCURY,
    "venus": swe.VENUS,
    "mars": swe.MARS,
    "jupiter": swe.JUPITER,
    "saturn": swe.SATURN,
    "uranus": swe.URANUS,
    "neptune": swe.NEPTUNE,
    "pluto": swe.PLUTO,
    "north-node": swe.TRUE_NODE,
    "chiron": swe.CHIRON,
}

ZODIAC_SIGNS_LOWER = (
    "aries",
    "taurus",
    "gemini",
    "cancer",
    "leo",
    "virgo",
    "libra",
    "scorpio",
    "sagittarius",
    "capricorn",
    "aquarius",
    "pisces",
)
ELEMENT_CYCLE = ("fire", "earth", "air", "water")
KEY_TO_V2_BODY = {
    "sun": "Sun",
    "moon": "Moon",
    "mercury": "Mercury",
    "venus": "Venus",
    "mars": "Mars",
    "jupiter": "Jupiter",
    "saturn": "Saturn",
    "uranus": "Uranus",
    "neptune": "Neptune",
    "pluto": "Pluto",
}


# --- Request & Response Models ---

class PositionsRequest(BaseModel):
    date: str = Field(..., description="ISO 8601 date string")
    latitude: Optional[float] = Field(None, ge=-90.0, le=90.0)
    longitude: Optional[float] = Field(None, ge=-180.0, le=180.0)
    planets: Optional[List[str]] = Field(None, description="Array of planet keys to compute")


class BatchPositionItem(BaseModel):
    date: str
    planet: str


class BatchPositionsRequest(BaseModel):
    requests: List[BatchPositionItem]


class HousesRequest(BaseModel):
    date: str = Field(..., description="ISO 8601 date string")
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)
    houseSystem: Optional[str] = Field("P", description="Single char house system code, default 'P'")


class BirthData(BaseModel):
    date: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None


class ConsciousnessRequest(BaseModel):
    birthData: BirthData
    currentDate: Optional[str] = None


# --- Calculation Helpers ---

def parse_iso_date(date_str: str) -> tuple[datetime, float]:
    """Parse ISO8601 date string into UTC datetime and Julian Day number."""
    try:
        normalized = date_str.replace("Z", "+00:00")
        dt = datetime.fromisoformat(normalized)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid ISO 8601 date: {date_str} ({e})")

    if dt.tzinfo is not None:
        dt = dt.astimezone(timezone.utc)
    else:
        dt = dt.replace(tzinfo=timezone.utc)

    decimal_hour = dt.hour + dt.minute / 60.0 + dt.second / 3600.0 + dt.microsecond / 3600000000.0
    jd = swe.julday(dt.year, dt.month, dt.day, decimal_hour, swe.GREG_CAL)
    return dt, jd


def calculate_single_planet(planet_id: int, jd: float) -> Dict[str, float]:
    """Calculate planet position using Swiss Ephemeris MOSHIER mode with speed."""
    flags = swe.FLG_MOSEPH | swe.FLG_SPEED
    res, _ = swe.calc_ut(jd, planet_id, flags)
    return {
        "longitude": float(res[0]),
        "latitude": float(res[1]),
        "distance": float(res[2]),
        "speed": float(res[3]),
    }


def compute_positions_dict(jd: float, requested_planets: Optional[List[str]] = None) -> Dict[str, Dict[str, float]]:
    targets = requested_planets if requested_planets else list(PLANETS.keys())
    positions: Dict[str, Dict[str, float]] = {}

    for name in targets:
        k = name.lower()
        if k not in PLANETS:
            continue
        pid = PLANETS[k]
        try:
            positions[k] = calculate_single_planet(pid, jd)
        except Exception:
            # Skip unsupported bodies under Moshier (e.g. Chiron) without failing the batch
            continue

    return positions


def compute_house_system(jd: float, latitude: float, longitude: float, house_system: str = "P") -> Dict[str, Any]:
    code = (house_system or "P")[0].encode("ascii")
    try:
        cusps, ascmc = swe.houses(jd, latitude, longitude, code)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"House system calculation failed: {e}")

    return {
        "houses": [float(c) for c in cusps],
        "ascendant": float(ascmc[0]),
        "mc": float(ascmc[1]),
    }


# --- API Routes ---

@router.post("/positions")
async def post_planetary_positions(payload: PositionsRequest):
    start = time.perf_counter()
    dt, jd = parse_iso_date(payload.date)
    positions = compute_positions_dict(jd, payload.planets)
    elapsed_ms = round((time.perf_counter() - start) * 1000, 2)

    return {
        "success": True,
        "data": positions,
        "metadata": {
            "computeTime": elapsed_ms,
            "requestDate": dt.isoformat(),
            "totalPlanets": len(positions),
            "coordinates": (
                {"latitude": payload.latitude, "longitude": payload.longitude}
                if payload.latitude is not None and payload.longitude is not None
                else None
            ),
        },
    }


@router.post("/batch-positions")
async def post_batch_planetary_positions(payload: BatchPositionsRequest):
    start = time.perf_counter()
    results = []

    for req_item in payload.requests:
        _, jd = parse_iso_date(req_item.date)
        k = req_item.planet.lower()
        pos = None
        if k in PLANETS:
            try:
                pos = calculate_single_planet(PLANETS[k], jd)
            except Exception:
                pos = None
        results.append({
            "date": req_item.date,
            "planet": req_item.planet,
            "position": pos,
        })

    elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
    return {
        "success": True,
        "data": results,
        "metadata": {
            "computeTime": elapsed_ms,
            "totalRequests": len(payload.requests),
        },
    }


@router.post("/houses")
async def post_houses(payload: HousesRequest):
    start = time.perf_counter()
    dt, jd = parse_iso_date(payload.date)
    hsys = payload.houseSystem or "P"
    houses_data = compute_house_system(jd, payload.latitude, payload.longitude, hsys)
    elapsed_ms = round((time.perf_counter() - start) * 1000, 2)

    return {
        "success": True,
        "data": houses_data,
        "metadata": {
            "computeTime": elapsed_ms,
            "requestDate": dt.isoformat(),
            "coordinates": {"latitude": payload.latitude, "longitude": payload.longitude},
            "houseSystem": hsys,
        },
    }


@router.post("/calculate")
async def post_consciousness_calculate(payload: ConsciousnessRequest):
    start = time.perf_counter()
    birth_dt, _ = parse_iso_date(payload.birthData.date)
    transit_dt, transit_jd = parse_iso_date(payload.currentDate) if payload.currentDate else (
        datetime.now(timezone.utc),
        swe.julday(
            datetime.now(timezone.utc).year,
            datetime.now(timezone.utc).month,
            datetime.now(timezone.utc).day,
            datetime.now(timezone.utc).hour + datetime.now(timezone.utc).minute / 60.0 + datetime.now(timezone.utc).second / 3600.0,
            swe.GREG_CAL,
        )
    )

    positions = compute_positions_dict(transit_jd)
    diurnal = is_new_york_sky_diurnal_lite(transit_dt)
    v2_positions: Dict[str, Dict[str, Any]] = {}
    influences: Dict[str, Dict[str, Any]] = {}

    for planet_name, pos in positions.items():
        canonical = KEY_TO_V2_BODY.get(planet_name)
        if not canonical:
            continue
        norm_lon = float(pos["longitude"]) % 360.0
        sign_idx = int(norm_lon // 30) % 12
        v2_positions[canonical] = {
            "sign": ZODIAC_SIGNS_LOWER[sign_idx],
            "degree": norm_lon % 30.0,
            "exactLongitude": norm_lon,
            "longitudeSpeed": float(pos["speed"]),
            "distance": float(pos["distance"]),
        }
        influences[planet_name] = {
            "element": ELEMENT_CYCLE[sign_idx % 4],
            "strength": get_gravitational_inertia_v2(canonical, float(pos["distance"])),
        }

    esms = calculate_alchemical_from_planets_v2(v2_positions, diurnal)
    spirit = float(esms["Spirit"])
    essence = float(esms["Essence"])
    matter = float(esms["Matter"])
    substance = float(esms["Substance"])
    total_sum = spirit + essence + matter + substance or 1.0
    phi = 1.618033988749895
    norm_spirit = spirit / total_sum
    norm_essence = essence / total_sum
    norm_matter = matter / total_sum
    norm_substance = substance / total_sum

    monica = (norm_spirit * phi + norm_essence) / (norm_matter + norm_substance + 1.0)
    elapsed_ms = round((time.perf_counter() - start) * 1000, 2)

    return {
        "success": True,
        "data": {
            "physicsVersion": "esms-v2.0",
            "spirit": spirit,
            "essence": essence,
            "matter": matter,
            "substance": substance,
            "monicaConstant": monica,
            "planetaryInfluences": influences,
        },
        "metadata": {
            "computeTime": elapsed_ms,
            "physicsVersion": "esms-v2.0",
            "birthDate": birth_dt.isoformat(),
            "transitDate": transit_dt.isoformat(),
            "coordinates": (
                {"latitude": payload.birthData.latitude, "longitude": payload.birthData.longitude}
                if payload.birthData.latitude is not None and payload.birthData.longitude is not None
                else None
            ),
        },
    }


@router.get("/available")
async def get_available_planets():
    def _v2_axes(body: str) -> Dict[str, Any]:
        diurnal = PLANETARY_SECTARIAN_ESMS_V2[body]["diurnal"]
        return {
            "spirit": diurnal["Spirit"],
            "essence": diurnal["Essence"],
            "matter": diurnal["Matter"],
            "substance": diurnal["Substance"],
        }

    available = [
        {"id": "sun", "name": "Sun", "element": "fire", "alchemy": _v2_axes("Sun")},
        {"id": "moon", "name": "Moon", "element": "water", "alchemy": _v2_axes("Moon")},
        {"id": "mercury", "name": "Mercury", "element": "air", "alchemy": _v2_axes("Mercury")},
        {"id": "venus", "name": "Venus", "element": "water", "alchemy": _v2_axes("Venus")},
        {"id": "mars", "name": "Mars", "element": "fire", "alchemy": _v2_axes("Mars")},
        {"id": "jupiter", "name": "Jupiter", "element": "air", "alchemy": _v2_axes("Jupiter")},
        {"id": "saturn", "name": "Saturn", "element": "earth", "alchemy": _v2_axes("Saturn")},
        {"id": "uranus", "name": "Uranus", "element": "earth", "alchemy": _v2_axes("Uranus")},
        {"id": "neptune", "name": "Neptune", "element": "water", "alchemy": _v2_axes("Neptune")},
        {"id": "pluto", "name": "Pluto", "element": "earth", "alchemy": _v2_axes("Pluto")},
        {"id": "north-node", "name": "North Node", "element": "spirit", "alchemy": {"spirit": 0, "essence": 0, "matter": 0, "substance": 0}},
        {"id": "chiron", "name": "Chiron", "element": "hybrid", "alchemy": {"spirit": 0, "essence": 0, "matter": 0, "substance": 0}},
    ]
    return {
        "success": True,
        "data": available,
        "metadata": {
            "total": len(available),
            "physicsVersion": "esms-v2.0",
            "alchemicalPrinciple": "Canonical esms-v2.0 sectarian planetary ESMS vectors",
        },
    }
