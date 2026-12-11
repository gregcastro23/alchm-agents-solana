"""Unified Alchm Physics Model version resolver (Decision 20)."""

from typing import Literal, Optional, Tuple

CANONICAL_PHYSICS_MODEL_VERSION: Literal["esms-v2.0"] = "esms-v2.0"
PhysicsModelVersion = Literal["esms-v2.0"]
PHYSICS_MODEL_VERSIONS: Tuple[PhysicsModelVersion, ...] = (
    CANONICAL_PHYSICS_MODEL_VERSION,
)


def is_physics_model_version(raw: object) -> bool:
    return raw == CANONICAL_PHYSICS_MODEL_VERSION


def resolve_physics_model_version(
    _raw: Optional[str] = None,
) -> PhysicsModelVersion:
    """Resolve any input to the sole canonical ``"esms-v2.0"`` version."""
    return CANONICAL_PHYSICS_MODEL_VERSION
