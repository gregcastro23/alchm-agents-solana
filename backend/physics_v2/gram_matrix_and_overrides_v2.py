"""Track B.4 — Open Problems 1 & 2 (``docs/physics/UNIFIED_PHYSICS_MODEL.md``):
- OP1 Susceptibility Attribution (``u_k = max(D_k, 0.1) / Lambda_k``)
- OP2 45-Pair Gram-Matrix Reinforcement + Synthesis (``G_reinf + G_syn`` with
  Substance x Matter null ``G_{M,Sigma} = G_{Sigma,M} = 0``, ``eta = 0.04``)
- 10 Archetypal Pair Overrides (``SYNTHESIS_MODEL.md`` §12)

Bit-exact Python mirror of ``src/utils/physicsV2/gramMatrixAndOverridesV2.ts``.
"""

from typing import Dict, Optional, Tuple
from .sect_and_decans_v2 import PLANETARY_SECTARIAN_ESMS_V2

Vector4 = Tuple[float, float, float, float]

OP2_ETA: float = 0.04
MIN_DIGNITY_SUSCEPTIBILITY_FLOOR: float = 0.1

GRAM_TOTAL: Tuple[Vector4, Vector4, Vector4, Vector4] = (
    (3.0, 2.5, 2.0, 2.5),
    (2.5, 2.0, 1.5, 2.0),
    (2.0, 1.5, 1.0, 0.0),
    (2.5, 2.0, 0.0, 2.0),
)

MAJOR_ASPECT_POLARITY: Dict[str, float] = {
    "conjunction": 1.0,
    "trine": 2.0 / 3.0,
    "sextile": 1.0 / 3.0,
    "square": -0.5,
    "opposition": -1.0,
}

MOTION_MULTIPLIERS: Dict[str, float] = {
    "applying": 8.0 / 7.0,
    "stationary": 1.0,
    "separating": 6.0 / 7.0,
    "static": 1.0,
}

UNIT_SYNTHESIS_SIGNATURES: Dict[str, Vector4] = {
    "Sun": (1.0, 0.0, 0.0, 0.0),
    "Moon": (0.0, 0.5, 0.5, 0.0),
    "Mercury": (0.5, 0.0, 0.0, 0.5),
    "Venus": (0.0, 0.5, 0.5, 0.0),
    "Mars": (0.0, 0.5, 0.5, 0.0),
    "Jupiter": (0.5, 0.5, 0.0, 0.0),
    "Saturn": (0.5, 0.0, 0.5, 0.0),
    "Uranus": (0.0, 0.5, 0.5, 0.0),
    "Neptune": (0.0, 0.5, 0.0, 0.5),
    "Pluto": (0.0, 0.5, 0.5, 0.0),
    "Ascendant": (0.25, 0.25, 0.25, 0.25),
}

ARCHETYPAL_PAIR_OVERRIDES: Dict[str, Dict[str, Vector4]] = {
    "Moon-Sun": {
        "conjunction": (-0.5, -0.5, 0.0, 0.0),
        "opposition": (0.3, 0.3, 0.0, 0.0),
        "square": (-0.1, -0.1, 0.2, 0.0),
    },
    "Mars-Venus": {
        "conjunction": (0.0, 0.4, 0.2, 0.0),
        "opposition": (0.0, -0.2, 0.0, 0.2),
        "square": (0.0, -0.1, 0.3, 0.0),
    },
    "Jupiter-Mercury": {
        "conjunction": (0.4, 0.0, 0.0, 0.2),
        "opposition": (0.1, 0.0, 0.0, 0.2),
    },
    "Saturn-Sun": {
        "conjunction": (-0.3, 0.0, 0.4, 0.2),
        "opposition": (0.0, 0.0, 0.2, 0.3),
    },
}


def get_unit_synthesis_signature(body: str) -> Vector4:
    return UNIT_SYNTHESIS_SIGNATURES[body]


def get_active_sectarian_vector_v2(body: str, is_diurnal: bool) -> Vector4:
    sect_key = "diurnal" if is_diurnal else "nocturnal"
    entry = PLANETARY_SECTARIAN_ESMS_V2[body][sect_key]
    return (
        entry["Spirit"],
        entry["Essence"],
        entry["Matter"],
        entry["Substance"],
    )


def lookup_archetypal_override(
    body_a: str, body_b: str, aspect_type: str
) -> Optional[Vector4]:
    pair_key = f"{body_a}-{body_b}" if body_a < body_b else f"{body_b}-{body_a}"
    pair_map = ARCHETYPAL_PAIR_OVERRIDES.get(pair_key)
    if pair_map is None:
        return None
    return pair_map.get(aspect_type)


def compute_gram_coupling(u: Vector4, v: Vector4) -> float:
    total = 0.0
    for i in range(4):
        ui = u[i]
        if ui == 0.0:
            continue
        row = GRAM_TOTAL[i]
        for j in range(4):
            gij = row[j]
            vj = v[j]
            if gij != 0.0 and vj != 0.0:
                total += ui * gij * vj
    return total


def compute_susceptibility_shares(
    dignity_a: float,
    inertia_a: float,
    dignity_b: float,
    inertia_b: float,
) -> Tuple[float, float]:
    d_a = max(dignity_a, MIN_DIGNITY_SUSCEPTIBILITY_FLOOR)
    d_b = max(dignity_b, MIN_DIGNITY_SUSCEPTIBILITY_FLOOR)
    u_a = d_a / inertia_a
    u_b = d_b / inertia_b
    alpha_a = u_a / (u_a + u_b)
    alpha_b = 1.0 - alpha_a
    return alpha_a, alpha_b


def vector4_to_properties(vec: Vector4) -> Dict[str, float]:
    return {
        "Spirit": vec[0],
        "Essence": vec[1],
        "Matter": vec[2],
        "Substance": vec[3],
    }
