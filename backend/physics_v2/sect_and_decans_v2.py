"""Track B.1 & B.2 — ``esms-v2.0`` Sect Table (§1a) & Decan Elemental Modulation
(Decisions 8 & 15, ``docs/physics/UNIFIED_PHYSICS_MODEL.md``).

Bit-exact Python mirror of ``src/utils/physicsV2/sectAndDecansV2.ts`` and
``src/utils/physicsV2/planetaryPrimitives.ts``.
"""

import math
from typing import Any, Dict, Mapping, Optional, Tuple

ESMS_CHANNEL_FLOOR: float = 1e-6

CANONICAL_V2_BODIES: Tuple[str, ...] = (
    "Sun", "Moon", "Mercury", "Venus", "Mars",
    "Jupiter", "Saturn", "Uranus", "Neptune", "Pluto", "Ascendant",
)

CANONICAL_BODY_MAP: Dict[str, str] = {body.lower(): body for body in CANONICAL_V2_BODIES}

PLANETARY_SECTARIAN_ESMS_V2: Dict[str, Dict[str, Dict[str, float]]] = {
    "Sun": {
        "diurnal": {"Spirit": 1.0, "Essence": 0.0, "Matter": 0.0, "Substance": 0.0},
        "nocturnal": {"Spirit": 1.0, "Essence": 0.0, "Matter": 0.0, "Substance": 0.0},
    },
    "Moon": {
        "diurnal": {"Spirit": 0.0, "Essence": 1.0, "Matter": 1.0, "Substance": 0.0},
        "nocturnal": {"Spirit": 0.0, "Essence": 1.0, "Matter": 1.0, "Substance": 0.0},
    },
    "Mercury": {
        "diurnal": {"Spirit": 1.0, "Essence": 0.0, "Matter": 0.0, "Substance": 0.0},
        "nocturnal": {"Spirit": 0.0, "Essence": 0.0, "Matter": 0.0, "Substance": 1.0},
    },
    "Venus": {
        "diurnal": {"Spirit": 0.0, "Essence": 1.0, "Matter": 0.0, "Substance": 0.0},
        "nocturnal": {"Spirit": 0.0, "Essence": 0.0, "Matter": 1.0, "Substance": 0.0},
    },
    "Mars": {
        "diurnal": {"Spirit": 0.0, "Essence": 1.0, "Matter": 0.0, "Substance": 0.0},
        "nocturnal": {"Spirit": 0.0, "Essence": 0.0, "Matter": 1.0, "Substance": 0.0},
    },
    "Jupiter": {
        "diurnal": {"Spirit": 1.0, "Essence": 0.0, "Matter": 0.0, "Substance": 0.0},
        "nocturnal": {"Spirit": 0.0, "Essence": 1.0, "Matter": 0.0, "Substance": 0.0},
    },
    "Saturn": {
        "diurnal": {"Spirit": 1.0, "Essence": 0.0, "Matter": 0.0, "Substance": 0.0},
        "nocturnal": {"Spirit": 0.0, "Essence": 0.0, "Matter": 1.0, "Substance": 0.0},
    },
    "Uranus": {
        "diurnal": {"Spirit": 0.0, "Essence": 0.0, "Matter": 1.0, "Substance": 0.0},
        "nocturnal": {"Spirit": 0.0, "Essence": 1.0, "Matter": 0.0, "Substance": 0.0},
    },
    "Neptune": {
        "diurnal": {"Spirit": 0.0, "Essence": 1.0, "Matter": 0.0, "Substance": 0.0},
        "nocturnal": {"Spirit": 0.0, "Essence": 0.0, "Matter": 0.0, "Substance": 1.0},
    },
    "Pluto": {
        "diurnal": {"Spirit": 0.0, "Essence": 1.0, "Matter": 0.0, "Substance": 0.0},
        "nocturnal": {"Spirit": 0.0, "Essence": 0.0, "Matter": 1.0, "Substance": 0.0},
    },
    "Ascendant": {
        "diurnal": {"Spirit": 1.0, "Essence": 1.0, "Matter": 1.0, "Substance": 1.0},
        "nocturnal": {"Spirit": 1.0, "Essence": 1.0, "Matter": 1.0, "Substance": 1.0},
    },
}

PLANETARY_SECTARIAN_ELEMENTS_V2: Dict[str, Dict[str, str]] = {
    "Sun": {"diurnal": "Fire", "nocturnal": "Fire"},
    "Moon": {"diurnal": "Water", "nocturnal": "Water"},
    "Mercury": {"diurnal": "Air", "nocturnal": "Earth"},
    "Venus": {"diurnal": "Water", "nocturnal": "Earth"},
    "Mars": {"diurnal": "Fire", "nocturnal": "Water"},
    "Jupiter": {"diurnal": "Air", "nocturnal": "Fire"},
    "Saturn": {"diurnal": "Air", "nocturnal": "Earth"},
    "Uranus": {"diurnal": "Water", "nocturnal": "Air"},
    "Neptune": {"diurnal": "Water", "nocturnal": "Water"},
    "Pluto": {"diurnal": "Earth", "nocturnal": "Water"},
}

PLANET_MASS_WEIGHTS_V2: Dict[str, float] = {
    "Sun": 333054.2532, "Jupiter": 317.8165, "Saturn": 95.1608,
    "Neptune": 17.1467, "Uranus": 14.5362, "Earth": 1.0000,
    "Venus": 0.8150, "Mars": 0.1070, "Mercury": 0.0550,
    "Moon": 0.0123, "Pluto": 0.0022,
}

PLANET_MEAN_GEOCENTRIC_AU_V2: Dict[str, float] = {
    "Sun": 1.0001517506922113, "Moon": 0.002571016680904456,
    "Mercury": 1.0527771261580632, "Venus": 1.0162138470401183,
    "Mars": 1.9442585501420186, "Jupiter": 5.429789190115696,
    "Saturn": 9.484384119258557, "Uranus": 19.49876988921305,
    "Neptune": 29.88354939796314, "Pluto": 35.52718536398905,
}

EXCLUDED_ASPECT_BODIES_V2 = frozenset({
    "northnode", "southnode", "truenode", "meannode",
    "chiron", "lilith", "vertex", "parsfortune", "mc",
})

ZODIAC_SIGNS_LOWER: Tuple[str, ...] = (
    "aries", "taurus", "gemini", "cancer", "leo", "virgo",
    "libra", "scorpio", "sagittarius", "capricorn", "aquarius", "pisces",
)

ELEMENT_CYCLE: Tuple[str, ...] = ("Fire", "Earth", "Air", "Water")
CHALDEAN_FACE_ORDER: Tuple[str, ...] = (
    "Saturn", "Jupiter", "Mars", "Sun", "Venus", "Mercury", "Moon",
)
CHALDEAN_START_OFFSET: int = 2
_INERTIAL_LOG_MIN: float = math.log10(0.0022 / 10.0)
_INERTIAL_LOG_MAX: float = math.log10(333054.2532)


def is_finite_number(val: object) -> bool:
    return (
        not isinstance(val, bool)
        and isinstance(val, (int, float))
        and math.isfinite(float(val))
    )


def is_excluded_aspect_body_v2(planet: str) -> bool:
    return "".join(str(planet).lower().split()) in EXCLUDED_ASPECT_BODIES_V2


def resolve_canonical_v2_body(raw: str) -> Optional[str]:
    return CANONICAL_BODY_MAP.get(str(raw).strip().lower())


def get_inertial_mass_weight_v2(planet: str) -> float:
    if planet == "Ascendant":
        return 1.0
    rel_mass = PLANET_MASS_WEIGHTS_V2[planet]
    return (math.log10(max(rel_mass, 1e-9)) - _INERTIAL_LOG_MIN) / (
        _INERTIAL_LOG_MAX - _INERTIAL_LOG_MIN
    )


def get_gravitational_inertia_v2(
    planet: str, distance_au: Optional[float] = None
) -> float:
    """Matches TS ``mass * (rBar / r) * (rBar / r)`` multiplication order for 0-ulp parity."""
    mass = get_inertial_mass_weight_v2(planet)
    rbar = PLANET_MEAN_GEOCENTRIC_AU_V2.get(planet)
    if rbar is None:
        return mass
    r = distance_au if (distance_au is not None and distance_au > 0.0) else rbar
    ratio = rbar / r
    return mass * ratio * ratio


def sign_index_from_name(sign: Optional[str]) -> int:
    if not sign:
        return -1
    clean = str(sign).strip().lower()
    return ZODIAC_SIGNS_LOWER.index(clean) if clean in ZODIAC_SIGNS_LOWER else -1


def element_from_sign_index(sign_index: int) -> Optional[str]:
    if sign_index < 0 or sign_index >= 12:
        return None
    return ELEMENT_CYCLE[sign_index % 4]


def get_chaldean_face_ruler(sign_index: int, decan_index: int) -> str:
    return CHALDEAN_FACE_ORDER[(sign_index * 3 + decan_index + CHALDEAN_START_OFFSET) % 7]


def js_mod_360(deg: float) -> float:
    return math.fmod(math.fmod(deg, 360.0) + 360.0, 360.0)


def extract_degree_in_sign(position: Mapping[str, Any]) -> Optional[float]:
    raw_lon = position.get("exactLongitude")
    if is_finite_number(raw_lon):
        return math.fmod(js_mod_360(float(raw_lon)), 30.0)
    raw_deg = position.get("degree")
    if is_finite_number(raw_deg):
        return max(0.0, min(29.999999999, float(raw_deg)))
    return None


def compute_decan_elemental_weights(
    sign_index: int, degree_in_sign: float, is_diurnal: bool
) -> Dict[str, float]:
    clamped_deg = max(0.0, min(29.999999999, degree_in_sign))
    decan_index = min(2, int(math.floor(clamped_deg / 10.0)))
    face_index = sign_index * 3 + decan_index
    face_ruler = get_chaldean_face_ruler(sign_index, decan_index)
    sect_pair = PLANETARY_SECTARIAN_ELEMENTS_V2.get(face_ruler)
    sect_key = "diurnal" if is_diurnal else "nocturnal"
    face_element = sect_pair[sect_key] if sect_pair is not None else ELEMENT_CYCLE[sign_index % 4]
    out = {"Fire": 0.0, "Water": 0.0, "Earth": 0.0, "Air": 0.0}
    out[face_element] += 0.06
    out[ELEMENT_CYCLE[face_index % 4]] += 0.04
    return out


def _accumulate_body_elementals_v2(
    totals: Dict[str, float], canonical: str, raw_pos: Any, is_diurnal: bool
) -> float:
    if isinstance(raw_pos, str):
        pos_obj: Dict[str, Any] = {"sign": raw_pos}
        is_str = True
    elif isinstance(raw_pos, Mapping):
        pos_obj = dict(raw_pos)
        is_str = False
    else:
        return 0.0

    sign_idx = sign_index_from_name(pos_obj.get("sign"))
    sign_element = element_from_sign_index(sign_idx)
    if sign_element is None:
        return 0.0

    sect_pair = PLANETARY_SECTARIAN_ELEMENTS_V2.get(canonical)
    sect_key = "diurnal" if is_diurnal else "nocturnal"
    sect_element = sect_pair[sect_key] if sect_pair is not None else sign_element
    weight = get_inertial_mass_weight_v2(canonical)
    degree_in_sign = None if is_str else extract_degree_in_sign(pos_obj)

    if degree_in_sign is None:
        totals[sign_element] += weight * 0.6
        totals[sect_element] += weight * 0.4
        return weight

    decan_weights = compute_decan_elemental_weights(sign_idx, degree_in_sign, is_diurnal)
    totals[sign_element] += weight * 0.5
    for el in ELEMENT_CYCLE:
        totals[el] += weight * decan_weights[el]
    totals[sect_element] += weight * 0.4
    return weight


def aggregate_zodiac_elementals_v2(
    planetary_positions: Mapping[str, Any], is_diurnal: bool
) -> Dict[str, float]:
    totals = {"Fire": 0.0, "Water": 0.0, "Earth": 0.0, "Air": 0.0}
    total_weight = 0.0
    by_canonical: Dict[str, Any] = {}
    for raw_key, raw_pos in planetary_positions.items():
        if not is_excluded_aspect_body_v2(raw_key):
            canonical = resolve_canonical_v2_body(raw_key)
            if canonical is not None:
                by_canonical[canonical] = raw_pos

    for body in CANONICAL_V2_BODIES:
        if body in by_canonical:
            total_weight += _accumulate_body_elementals_v2(
                totals, body, by_canonical[body], is_diurnal
            )

    if total_weight == 0.0:
        return {"Fire": 0.25, "Water": 0.25, "Earth": 0.25, "Air": 0.25}
    return {k: totals[k] / total_weight for k in ("Fire", "Water", "Earth", "Air")}
