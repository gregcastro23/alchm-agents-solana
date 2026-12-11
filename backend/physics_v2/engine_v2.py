"""Unified Alchm Physics Model v2 (``esms-v2.0``) Core Engine — Python Port.

Bit-exact Python mirror of ``src/utils/physicsV2/engineV2.ts``.
Enforces cross-runtime parity within ``<= 1e-12`` across every body, channel,
and Decision 16 reconciliation residual ``R_fp``.
"""

from typing import Any, Dict, List, Mapping, Optional, Tuple

from .dignity_manifest import (
    MANIFEST_PLANETS,
    dignity_folds_for_sign,
    score_dignity,
    to_legacy_dignity_type,
    to_legacy_esms_scale,
)
from .aspect_synthesis_v2 import (
    ResolvedBodyStateV2,
    evaluate_all_aspects_v2,
    resolve_body_ecliptic_longitude,
    resolve_body_longitude_speed,
)
from .sect_and_decans_v2 import (
    CANONICAL_V2_BODIES,
    ESMS_CHANNEL_FLOOR,
    PLANETARY_SECTARIAN_ESMS_V2,
    ZODIAC_SIGNS_LOWER,
    element_from_sign_index,
    get_gravitational_inertia_v2,
    is_excluded_aspect_body_v2,
    is_finite_number,
    resolve_canonical_v2_body,
)

NO_DIGNITY_FOLDS: Dict[str, Any] = {
    "domicile": 0.0,
    "exaltation": 0.0,
    "triplicity": 0.0,
    "term": 0.0,
    "face": 0.0,
    "detriment": 0.0,
    "fall": 0.0,
    "score": 0.0,
    "multiplier": 1.0,
    "resolution": "degree",
}

IGNORED_META_KEYS = frozenset(
    {
        "midheaven",
        "lunarphase",
        "moonphase",
        "physicsversion",
        "physics_model_version",
    }
)


def _zero_esms() -> Dict[str, float]:
    return {"Spirit": 0.0, "Essence": 0.0, "Matter": 0.0, "Substance": 0.0}


def _add_esms(a: Mapping[str, float], b: Mapping[str, float]) -> Dict[str, float]:
    return {
        "Spirit": a["Spirit"] + b["Spirit"],
        "Essence": a["Essence"] + b["Essence"],
        "Matter": a["Matter"] + b["Matter"],
        "Substance": a["Substance"] + b["Substance"],
    }


def _scale_esms(a: Mapping[str, float], factor: float) -> Dict[str, float]:
    return {
        "Spirit": a["Spirit"] * factor,
        "Essence": a["Essence"] * factor,
        "Matter": a["Matter"] * factor,
        "Substance": a["Substance"] * factor,
    }


def _clamp_esms_floor(raw: Mapping[str, float]) -> Dict[str, float]:
    return {
        "Spirit": max(raw["Spirit"], ESMS_CHANNEL_FLOOR),
        "Essence": max(raw["Essence"], ESMS_CHANNEL_FLOOR),
        "Matter": max(raw["Matter"], ESMS_CHANNEL_FLOOR),
        "Substance": max(raw["Substance"], ESMS_CHANNEL_FLOOR),
    }


def calculate_positional_ascendant_vessel_v2(
    sign: str, degree: float = 0.0
) -> Dict[str, float]:
    clean = str(sign).strip().lower()
    idx = ZODIAC_SIGNS_LOWER.index(clean) if clean in ZODIAC_SIGNS_LOWER else -1
    element = element_from_sign_index(idx) or "Earth"
    deg_val = float(degree) if is_finite_number(degree) else 0.0
    deg = max(0.0, min(29.999, deg_val))
    decan_index = int(deg // 10.0)

    vessel = {"Spirit": 0.5, "Essence": 0.5, "Matter": 0.5, "Substance": 0.5}
    if element == "Fire":
        vessel["Spirit"] += 0.5
        vessel["Substance"] += 0.25
    elif element == "Earth":
        vessel["Matter"] += 0.5
        vessel["Substance"] += 0.25
    elif element == "Water":
        vessel["Essence"] += 0.5
        vessel["Matter"] += 0.25
    else:
        vessel["Spirit"] += 0.25
        vessel["Substance"] += 0.5

    if decan_index == 0:
        vessel["Matter"] += 0.1
    elif decan_index == 1:
        vessel["Essence"] += 0.1
    else:
        vessel["Spirit"] += 0.1
    return vessel


def _extract_distance_au(position: Mapping[str, Any]) -> Optional[float]:
    raw = position.get("distance")
    if raw is None:
        raw = position.get("distanceAu")
    if is_finite_number(raw):
        return float(raw)
    return None


def _normalize_input_positions(
    planetary_positions: Mapping[str, Any], inject_ascendant: bool
) -> Tuple[Dict[str, Dict[str, Any]], bool]:
    by_body: Dict[str, Dict[str, Any]] = {}
    for raw_key, raw_pos in planetary_positions.items():
        compact = "".join(str(raw_key).lower().split())
        if is_excluded_aspect_body_v2(raw_key) or compact in IGNORED_META_KEYS:
            continue
        body = resolve_canonical_v2_body(raw_key)
        if body is None:
            continue
        if isinstance(raw_pos, str):
            pos_obj: Dict[str, Any] = {"sign": raw_pos}
        elif isinstance(raw_pos, Mapping):
            pos_obj = dict(raw_pos)
        else:
            continue
        sign = pos_obj.get("sign")
        if not isinstance(sign, str) or not sign.strip():
            continue
        by_body[body] = pos_obj

    ascendant_injected = bool(inject_ascendant and "Ascendant" not in by_body)
    if ascendant_injected:
        by_body["Ascendant"] = {"sign": "aries", "degree": 0.0}
    return by_body, ascendant_injected


def _compute_body_layer12(
    body: str, position: Mapping[str, Any], is_diurnal: bool
) -> Tuple[Dict[str, float], Dict[str, Any], ResolvedBodyStateV2]:
    sign = str(position["sign"])
    sect_key = "diurnal" if is_diurnal else "nocturnal"
    if body == "Ascendant":
        raw_deg = position.get("degree")
        deg_val = float(raw_deg) if is_finite_number(raw_deg) else 0.0
        base_esms = calculate_positional_ascendant_vessel_v2(sign, deg_val)
    else:
        base_esms = PLANETARY_SECTARIAN_ESMS_V2[body][sect_key]

    distance_au = _extract_distance_au(position)
    inertia = get_gravitational_inertia_v2(body, distance_au)
    longitude = resolve_body_ecliptic_longitude(position, sign)
    longitude_speed = resolve_body_longitude_speed(position)

    if body not in MANIFEST_PLANETS:
        dignity_folds = dict(NO_DIGNITY_FOLDS)
    elif longitude is not None:
        dignity_folds = score_dignity(body, longitude, sect_key)
    else:
        dignity_folds = dignity_folds_for_sign(body, sign, sect_key)

    dignity_multiplier = float(dignity_folds["multiplier"])
    layer12 = _scale_esms(base_esms, inertia * dignity_multiplier)
    state = ResolvedBodyStateV2(
        body=body,
        longitude=longitude,
        longitude_speed=longitude_speed,
        inertia=inertia,
        dignity_multiplier=dignity_multiplier,
    )
    return layer12, dignity_folds, state


def calculate_alchemical_from_planets_detailed_v2(
    planetary_positions: Mapping[str, Any],
    is_diurnal: bool,
    inject_ascendant: bool = False,
) -> Dict[str, Any]:
    by_body, ascendant_injected = _normalize_input_positions(
        planetary_positions, inject_ascendant
    )

    states: List[ResolvedBodyStateV2] = []
    layer12_by_body: Dict[str, Dict[str, float]] = {}
    folds_by_body: Dict[str, Dict[str, Any]] = {}
    aspect_share_by_body: Dict[str, Dict[str, float]] = {}
    raw_layer12_sum = _zero_esms()

    for body in CANONICAL_V2_BODIES:
        pos = by_body.get(body)
        if pos is None:
            continue
        layer12, dignity_folds, state = _compute_body_layer12(body, pos, is_diurnal)
        layer12_by_body[body] = layer12
        folds_by_body[body] = dignity_folds
        aspect_share_by_body[body] = _zero_esms()
        raw_layer12_sum = _add_esms(raw_layer12_sum, layer12)
        if not ascendant_injected or body != "Ascendant":
            states.append(state)

    aspects = evaluate_all_aspects_v2(states, is_diurnal)
    aspect_modifications = _zero_esms()
    for aspect in aspects:
        delta = aspect["delta"]
        aspect_modifications = _add_esms(aspect_modifications, delta)
        p1 = aspect["planet1"]
        p2 = aspect["planet2"]
        aspect_share_by_body[p1] = _add_esms(
            aspect_share_by_body[p1], _scale_esms(delta, aspect["alpha1"])
        )
        aspect_share_by_body[p2] = _add_esms(
            aspect_share_by_body[p2], _scale_esms(delta, aspect["alpha2"])
        )

    raw_totals = _add_esms(raw_layer12_sum, aspect_modifications)
    totals = _clamp_esms_floor(raw_totals)

    per_planet: Dict[str, Dict[str, Any]] = {}
    clamped_body_sum = _zero_esms()

    for body in CANONICAL_V2_BODIES:
        pos = by_body.get(body)
        if pos is None:
            continue
        layer12_esms = layer12_by_body[body]
        dignity_folds = folds_by_body[body]
        aspect_share_esms = aspect_share_by_body[body]
        unclamped_esms = _add_esms(layer12_esms, aspect_share_esms)
        esms = _clamp_esms_floor(unclamped_esms)
        clamped_body_sum = _add_esms(clamped_body_sum, esms)

        distance_au = _extract_distance_au(pos)
        per_planet[body] = {
            "esms": esms,
            "layer12Esms": layer12_esms,
            "aspectShareEsms": aspect_share_esms,
            "unclampedEsms": unclamped_esms,
            "sign": pos["sign"],
            "alchmWeight": get_gravitational_inertia_v2(body, distance_au),
            "dignityType": to_legacy_dignity_type(dignity_folds),
            "dignityEsmsScale": to_legacy_esms_scale(float(dignity_folds["score"])),
            "dignityMultiplier": float(dignity_folds["multiplier"]),
            "dignityFolds": dignity_folds,
            "isGroundingVessel": body == "Ascendant",
        }

    residual = {
        "Spirit": totals["Spirit"] - clamped_body_sum["Spirit"],
        "Essence": totals["Essence"] - clamped_body_sum["Essence"],
        "Matter": totals["Matter"] - clamped_body_sum["Matter"],
        "Substance": totals["Substance"] - clamped_body_sum["Substance"],
    }

    return {
        "physicsVersion": "esms-v2.0",
        "totals": totals,
        "rawTotals": raw_totals,
        "residual": residual,
        "aspectModifications": aspect_modifications,
        "aspects": aspects,
        "perPlanet": per_planet,
        "ascendantInjected": ascendant_injected,
    }


def calculate_alchemical_from_planets_v2(
    planetary_positions: Mapping[str, Any],
    is_diurnal: bool,
    inject_ascendant: bool = False,
) -> Dict[str, float]:
    return calculate_alchemical_from_planets_detailed_v2(
        planetary_positions, is_diurnal=is_diurnal, inject_ascendant=inject_ascendant
    )["totals"]
