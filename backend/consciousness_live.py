"""Live consciousness from actual natal and current ESMS measurements."""

from datetime import datetime
import math
import re
from typing import Any

import utils
from thermodynamics import calculate_kalchm, calculate_monica, calculate_thermodynamics

AXES = ("Spirit", "Essence", "Matter", "Substance")


class InvalidBirthChart(ValueError):
    pass


class UncomputedConsciousness(ValueError):
    pass


def birth_instant(chart: dict[str, Any]) -> datetime:
    """The wire birth date and time describe a UTC instant, never a guessed date."""
    date, clock = chart.get("birthDate"), chart.get("birthTime")
    if not isinstance(date, str) or not isinstance(clock, str):
        raise InvalidBirthChart("Birth date and time are required in UTC.")
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", date) or not re.fullmatch(r"\d{2}:\d{2}(:\d{2})?", clock):
        raise InvalidBirthChart("Expected YYYY-MM-DD and HH:MM[:SS] in UTC.")
    try:
        return datetime.fromisoformat(f"{date}T{clock}")
    except ValueError as exc:
        raise InvalidBirthChart("The birth date or time is invalid.") from exc


def _measured_axes(alchemy: dict[str, Any]) -> dict[str, float]:
    values = {axis: alchemy["esms"][axis] for axis in AXES}
    if not all(math.isfinite(value) for value in values.values()):
        raise UncomputedConsciousness("ESMS could not be computed.")
    return values


def _axis_payload(axes: dict[str, float], kalchm: float) -> dict[str, float]:
    return {
        **{axis.lower(): axes[axis] for axis in AXES},
        "aNumber": sum(axes.values()),
        "kalchm": kalchm,
    }


def _apply_transits(
    natal: dict[str, float], sky: dict[str, float]
) -> tuple[dict[str, float], str]:
    # Port the existing consciousness transit modifiers from the retired Bun
    # route (backend/src/routes/consciousness.ts). The current sky provides
    # the modifier and the natal axes remain the individual's baseline.
    intensity = max(0.1, min(2.0, abs(sum(sky.values())) / 10))
    modifiers = {}
    effect = "neutral"
    for axis, positive, negative in (
        ("Spirit", 0.15, 0.10),
        ("Essence", 0.15, 0.10),
        ("Matter", 0.12, 0.08),
        ("Substance", 0.12, 0.08),
    ):
        value = sky[axis]
        if value > 5:
            modifier = value * intensity * positive
        elif value < -2:
            modifier = value * intensity * negative
        else:
            modifier = 0.0
        modifiers[axis] = modifier
        if effect == "neutral" and modifier != 0:
            effect = f"{axis.lower()}_{'enhancement' if modifier > 0 else 'challenge'}"
    return {axis: max(0.0, natal[axis] + modifiers[axis]) for axis in AXES}, effect


def calculate_live_consciousness(
    natal_alchemy: dict[str, Any], sky_alchemy: dict[str, Any], timestamp: str
) -> dict[str, Any]:
    birth_axes = _measured_axes(natal_alchemy)
    sky_axes = _measured_axes(sky_alchemy)
    birth_monica = natal_alchemy["monica"]
    if birth_monica is None or not math.isfinite(birth_monica):
        raise UncomputedConsciousness("Birth Monica could not be computed.")

    live_axes, effect = _apply_transits(birth_axes, sky_axes)
    # The documented transit model modulates ESMS. The natal elemental
    # constitution remains fixed, and the thermodynamic engine evaluates the
    # resulting state using its shared canonical equations.
    elements = natal_alchemy["elementalProperties"]
    thermo = calculate_thermodynamics(
        *(live_axes[axis] for axis in AXES),
        *(elements[element] for element in ("Fire", "Water", "Air", "Earth")),
    )
    live_kalchm = calculate_kalchm(*(live_axes[axis] for axis in AXES))
    live_monica = calculate_monica(thermo["gregs_energy"], thermo["reactivity"], live_kalchm)
    if live_monica is None or not math.isfinite(live_monica):
        raise UncomputedConsciousness("Live Monica could not be computed.")

    change = live_monica - birth_monica
    percent_change = 100 * change / abs(birth_monica) if birth_monica != 0 else None
    if percent_change is not None and not math.isfinite(percent_change):
        percent_change = None
    # Consciousness classifications belong to the Phi Axis Index, which is
    # separate from the thermodynamic Monica values displayed by this API.
    birth_pai = utils.calculate_monica_constant(*(birth_axes[axis] for axis in AXES))
    live_pai = utils.calculate_monica_constant(*(live_axes[axis] for axis in AXES))
    return {
        "birthMC": birth_monica,
        "birthKalchm": _axis_payload(birth_axes, natal_alchemy["kalchm"]),
        "liveMC": live_monica,
        "liveKalchm": _axis_payload(live_axes, live_kalchm),
        "mcChange": change,
        "mcPercentChange": percent_change,
        "dominantTransitEffect": effect,
        "birthPhiAxisIndex": birth_pai,
        "livePhiAxisIndex": live_pai,
        "consciousnessLevel": utils.get_consciousness_level(birth_pai),
        "liveConsciousnessLevel": utils.get_consciousness_level(live_pai),
        "interpretations": {
            "mcChange": "Monica increased." if change > 0 else "Monica decreased." if change < 0 else "Monica is unchanged.",
            "transitInfluence": effect.replace("_", " ").capitalize(),
            "cosmicWeather": "Computed from the current Swiss Ephemeris chart.",
        },
        "timestamp": timestamp,
        "physicsVersion": "esms-v2.0",
        "source": "swiss-ephemeris",
    }
