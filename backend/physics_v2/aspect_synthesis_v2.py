"""Track B.3 & B.4 — ``esms-v2.0`` 5-Major Aspect Discovery, Applying/Separating
Kinematics (Decision 11), Gram-Matrix Pair Interaction (OP2), and
Susceptibility Attribution (OP1).

Bit-exact Python mirror of ``src/utils/physicsV2/aspectSynthesisV2.ts`` and
``src/utils/aspectKinematics.ts``.
"""

import math
from typing import Any, Dict, List, Mapping, NamedTuple, Optional, Sequence, Tuple

from .gram_matrix_and_overrides_v2 import (
    MAJOR_ASPECT_POLARITY,
    MOTION_MULTIPLIERS,
    OP2_ETA,
    Vector4,
    compute_gram_coupling,
    compute_susceptibility_shares,
    get_active_sectarian_vector_v2,
    get_unit_synthesis_signature,
    lookup_archetypal_override,
    vector4_to_properties,
)
from .sect_and_decans_v2 import (
    is_finite_number,
    js_mod_360,
    sign_index_from_name,
)

STATIONARY_EPS: float = 1e-4
DT_DAYS: float = 1.0 / 1440.0

MAJOR_ASPECT_DEFS: Tuple[Tuple[str, float, float], ...] = (
    ("conjunction", 0.0, 8.0),
    ("opposition", 180.0, 8.0),
    ("trine", 120.0, 8.0),
    ("square", 90.0, 7.0),
    ("sextile", 60.0, 6.0),
)


class ResolvedBodyStateV2(NamedTuple):
    body: str
    longitude: Optional[float]
    longitude_speed: Optional[float]
    inertia: float
    dignity_multiplier: float


def signed_orb(long1: float, long2: float, aspect_angle: float) -> float:
    diff = math.fmod(abs(long1 - long2), 360.0)
    if diff > 180.0:
        diff = 360.0 - diff
    return diff - aspect_angle


def compute_aspect_kinematics_state(
    long1: float,
    long2: float,
    aspect_angle: float,
    speed1: float,
    speed2: float,
) -> str:
    """Exact mirror of ``computeAspectKinematics`` in ``src/utils/aspectKinematics.ts``."""
    signed_now = signed_orb(long1, long2, aspect_angle)
    long1_next = math.fmod(long1 + speed1 * DT_DAYS + 360.0, 360.0)
    long2_next = math.fmod(long2 + speed2 * DT_DAYS + 360.0, 360.0)
    signed_next = signed_orb(long1_next, long2_next, aspect_angle)
    signed_rate = (signed_next - signed_now) / DT_DAYS

    if signed_now == 0.0:
        orb_velocity = abs(signed_rate)
    else:
        sign_s = 1.0 if signed_now > 0.0 else -1.0
        orb_velocity = sign_s * signed_rate

    if abs(orb_velocity) < STATIONARY_EPS:
        return "stationary"
    return "applying" if orb_velocity < -STATIONARY_EPS else "separating"


def resolve_body_ecliptic_longitude(
    position: Mapping[str, Any], sign: str
) -> Optional[float]:
    raw_exact = position.get("exactLongitude")
    if is_finite_number(raw_exact):
        return js_mod_360(float(raw_exact))
    sign_idx = sign_index_from_name(sign)
    if sign_idx < 0:
        return None
    raw_deg = position.get("degree")
    if is_finite_number(raw_deg):
        return js_mod_360(sign_idx * 30.0 + float(raw_deg))
    return None


def resolve_body_longitude_speed(position: Mapping[str, Any]) -> Optional[float]:
    raw_speed = position.get("longitudeSpeed")
    if is_finite_number(raw_speed):
        return float(raw_speed)
    return None


def _find_best_major_aspect(
    long1: float, long2: float, body1: str, body2: str
) -> Optional[Tuple[str, float, float, float, float]]:
    diff = abs(long1 - long2)
    if diff > 180.0:
        diff = 360.0 - diff

    is_luminary = body1 in ("Sun", "Moon") or body2 in ("Sun", "Moon")
    orb_mult = 1.2 if is_luminary else 1.0

    best: Optional[Tuple[str, float, float, float, float]] = None
    for aspect_type, angle, base_max_orb in MAJOR_ASPECT_DEFS:
        adjusted_max_orb = base_max_orb * orb_mult
        orb = abs(diff - angle)
        if orb <= adjusted_max_orb:
            cosine_bell = 0.5 * (1.0 + math.cos((math.pi * orb) / adjusted_max_orb))
            if best is None or cosine_bell > best[4]:
                best = (aspect_type, angle, orb, adjusted_max_orb, cosine_bell)
    return best


def _evaluate_aspect_delta_vector(
    body1: str,
    body2: str,
    aspect_type: str,
    cosine_bell: float,
    motion_multiplier: float,
    dignity_geom_mean: float,
    gram_coupling: float,
    is_diurnal: bool,
) -> Tuple[Vector4, bool]:
    override = lookup_archetypal_override(body1, body2, aspect_type)
    if override is not None:
        scale = cosine_bell * motion_multiplier * dignity_geom_mean
        return (
            (
                override[0] * scale,
                override[1] * scale,
                override[2] * scale,
                override[3] * scale,
            ),
            True,
        )

    s1 = get_active_sectarian_vector_v2(body1, is_diurnal)
    s2 = get_active_sectarian_vector_v2(body2, is_diurnal)
    polarity = MAJOR_ASPECT_POLARITY[aspect_type]
    coeff = (
        OP2_ETA
        * polarity
        * cosine_bell
        * motion_multiplier
        * dignity_geom_mean
        * gram_coupling
    )
    half_coeff = coeff * 0.5
    return (
        (
            half_coeff * (s1[0] + s2[0]),
            half_coeff * (s1[1] + s2[1]),
            half_coeff * (s1[2] + s2[2]),
            half_coeff * (s1[3] + s2[3]),
        ),
        False,
    )


def evaluate_pair_aspect_v2(
    state1: ResolvedBodyStateV2,
    state2: ResolvedBodyStateV2,
    is_diurnal: bool,
) -> Optional[Dict[str, Any]]:
    if state1.longitude is None or state2.longitude is None:
        return None

    match = _find_best_major_aspect(
        state1.longitude, state2.longitude, state1.body, state2.body
    )
    if match is None:
        return None

    aspect_type, angle, orb, max_orb, cosine_bell = match
    kinematic_state = "static"
    if state1.longitude_speed is not None and state2.longitude_speed is not None:
        kinematic_state = compute_aspect_kinematics_state(
            state1.longitude,
            state2.longitude,
            angle,
            state1.longitude_speed,
            state2.longitude_speed,
        )

    motion_multiplier = MOTION_MULTIPLIERS[kinematic_state]
    gram_coupling = compute_gram_coupling(
        get_unit_synthesis_signature(state1.body),
        get_unit_synthesis_signature(state2.body),
    )
    dignity_geom_mean = math.sqrt(
        state1.dignity_multiplier * state2.dignity_multiplier
    )

    delta_vec, override_applied = _evaluate_aspect_delta_vector(
        state1.body,
        state2.body,
        aspect_type,
        cosine_bell,
        motion_multiplier,
        dignity_geom_mean,
        gram_coupling,
        is_diurnal,
    )

    alpha1, alpha2 = compute_susceptibility_shares(
        state1.dignity_multiplier,
        state1.inertia,
        state2.dignity_multiplier,
        state2.inertia,
    )

    return {
        "planet1": state1.body,
        "planet2": state2.body,
        "type": aspect_type,
        "orb": orb,
        "maxOrb": max_orb,
        "cosineBell": cosine_bell,
        "kinematicState": kinematic_state,
        "motionMultiplier": motion_multiplier,
        "gramCoupling": gram_coupling,
        "overrideApplied": override_applied,
        "alpha1": alpha1,
        "alpha2": alpha2,
        "delta": vector4_to_properties(delta_vec),
    }


def evaluate_all_aspects_v2(
    states: Sequence[ResolvedBodyStateV2], is_diurnal: bool
) -> List[Dict[str, Any]]:
    results: List[Dict[str, Any]] = []
    n = len(states)
    for i in range(n):
        for j in range(i + 1, n):
            contrib = evaluate_pair_aspect_v2(states[i], states[j], is_diurnal)
            if contrib is not None:
                results.append(contrib)
    return results
