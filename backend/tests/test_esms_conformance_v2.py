"""Unified Alchm Physics Model v2 (``esms-v2.0``) Cross-Runtime Python Conformance Suite.

Loads ``test/fixtures/esms_conformance_v2.json`` and asserts Python ``esms-v2.0``
outputs match all 27 golden charts within ``<= 1e-12`` across totals,
``rawTotals``, per-planet channels, ``R_fp`` residual, and ``elemental_balance``,
plus ``backend/utils.py`` ``alchemize()`` integration parity.
"""

from datetime import datetime, timezone
import json
import os
import sys

import pytest

_BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
_REPO_ROOT = os.path.abspath(os.path.join(_BACKEND_DIR, ".."))
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)
if _REPO_ROOT not in sys.path:
    sys.path.insert(0, _REPO_ROOT)

from physics_v2 import (
    ESMS_CHANNEL_FLOOR,
    GRAM_TOTAL,
    PLANETARY_SECTARIAN_ESMS_V2,
    ResolvedBodyStateV2,
    aggregate_zodiac_elementals_v2,
    assert_manifest_invariants,
    calculate_alchemical_from_planets_detailed_v2,
    compute_decan_elemental_weights,
    compute_gram_coupling,
    compute_susceptibility_shares,
    evaluate_all_aspects_v2,
    get_inertial_mass_weight_v2,
    is_new_york_sky_diurnal_lite,
    is_physics_model_version,
    resolve_physics_model_version,
)
import utils as backend_utils

CONF_V2_FILE = os.path.join(
    _REPO_ROOT, "test", "fixtures", "esms_conformance_v2.json"
)
TOLERANCE = 1e-12


def _load_fixture():
    with open(CONF_V2_FILE, "r", encoding="utf-8") as handle:
        return json.load(handle)


FIXTURE = _load_fixture()
CHARTS = FIXTURE["charts"]


def test_fixture_has_27_charts_and_manifest_invariants():
    assert FIXTURE["version"] == "esms-v2.0"
    assert len(CHARTS) == 27
    assert_manifest_invariants()
    assert is_physics_model_version("v1") is False
    assert is_physics_model_version("esms-v2.0") is True
    assert resolve_physics_model_version(None) == "esms-v2.0"
    assert resolve_physics_model_version("esms-v2.0") == "esms-v2.0"


def test_track_b1_sect_table_and_weights():
    assert PLANETARY_SECTARIAN_ESMS_V2["Moon"]["diurnal"] == {
        "Spirit": 0.0,
        "Essence": 1.0,
        "Matter": 1.0,
        "Substance": 0.0,
    }
    assert PLANETARY_SECTARIAN_ESMS_V2["Moon"]["nocturnal"] == {
        "Spirit": 0.0,
        "Essence": 1.0,
        "Matter": 1.0,
        "Substance": 0.0,
    }
    assert PLANETARY_SECTARIAN_ESMS_V2["Uranus"]["diurnal"] == {
        "Spirit": 0.0,
        "Essence": 0.0,
        "Matter": 1.0,
        "Substance": 0.0,
    }
    assert PLANETARY_SECTARIAN_ESMS_V2["Uranus"]["nocturnal"] == {
        "Spirit": 0.0,
        "Essence": 1.0,
        "Matter": 0.0,
        "Substance": 0.0,
    }
    assert round(get_inertial_mass_weight_v2("Uranus"), 6) == pytest.approx(0.525052, abs=1e-6)
    assert round(get_inertial_mass_weight_v2("Moon"), 6) == pytest.approx(0.190356, abs=1e-6)


def test_track_b2_decan_non_degeneracy():
    for sign_idx in range(12):
        for is_diurnal in (True, False):
            d1 = compute_decan_elemental_weights(sign_idx, 5.0, is_diurnal)
            d2 = compute_decan_elemental_weights(sign_idx, 15.0, is_diurnal)
            d3 = compute_decan_elemental_weights(sign_idx, 25.0, is_diurnal)
            assert d1 != d2
            assert d2 != d3
            assert d1 != d3


def test_track_b3_kinematics_and_b4_gram_op1():
    applying = evaluate_all_aspects_v2(
        [
            ResolvedBodyStateV2("Sun", 0.0, 1.0, 1.0, 1.0),
            ResolvedBodyStateV2("Mars", 122.0, 0.4, 0.3, 1.0),
        ],
        is_diurnal=True,
    )
    separating = evaluate_all_aspects_v2(
        [
            ResolvedBodyStateV2("Sun", 0.0, 0.4, 1.0, 1.0),
            ResolvedBodyStateV2("Mars", 122.0, 1.0, 0.3, 1.0),
        ],
        is_diurnal=True,
    )
    assert applying[0]["kinematicState"] == "applying"
    assert abs(applying[0]["motionMultiplier"] - 8.0 / 7.0) <= TOLERANCE
    assert separating[0]["kinematicState"] == "separating"
    assert abs(separating[0]["motionMultiplier"] - 6.0 / 7.0) <= TOLERANCE

    assert GRAM_TOTAL[2][3] == 0.0
    assert GRAM_TOTAL[3][2] == 0.0
    assert compute_gram_coupling((0.0, 0.0, 1.0, 0.0), (0.0, 0.0, 0.0, 1.0)) == 0.0
    alpha_a, alpha_b = compute_susceptibility_shares(1.14, 1.0, 0.9, 0.190356)
    assert alpha_a + alpha_b == 1.0
    assert alpha_b > alpha_a


def test_observer_solar_sect_utc_safe():
    ny_noon_utc = datetime(2026, 6, 21, 16, 0, 0, tzinfo=timezone.utc)
    ny_midnight_utc = datetime(2026, 6, 21, 4, 0, 0, tzinfo=timezone.utc)
    assert is_new_york_sky_diurnal_lite(ny_noon_utc) is True
    assert is_new_york_sky_diurnal_lite(ny_midnight_utc) is False
    assert backend_utils.is_sect_diurnal(ny_noon_utc) is True
    assert backend_utils.is_sect_diurnal(ny_midnight_utc) is False


@pytest.mark.parametrize("chart", CHARTS, ids=[c["id"] for c in CHARTS])
def test_golden_chart_conformance(chart):
    detail = calculate_alchemical_from_planets_detailed_v2(
        chart["planetary_positions"],
        is_diurnal=chart["is_diurnal"],
        inject_ascendant=True,
    )

    sum_clamped = {"Spirit": 0.0, "Essence": 0.0, "Matter": 0.0, "Substance": 0.0}
    expected_per_planet = chart["expected_per_planet_esms"]

    for body, contrib in detail["perPlanet"].items():
        assert body in expected_per_planet
        for axis in ("Spirit", "Essence", "Matter", "Substance"):
            assert contrib["esms"][axis] >= ESMS_CHANNEL_FLOOR
            assert abs(contrib["esms"][axis] - expected_per_planet[body][axis]) <= TOLERANCE
            sum_clamped[axis] += contrib["esms"][axis]

    for axis, lower in (
        ("Spirit", "spirit"),
        ("Essence", "essence"),
        ("Matter", "matter"),
        ("Substance", "substance"),
    ):
        assert detail["totals"][axis] >= ESMS_CHANNEL_FLOOR
        assert abs(detail["totals"][axis] - chart["expected"][lower]) <= TOLERANCE
        assert abs(detail["rawTotals"][axis] - chart["expected_raw_totals"][lower]) <= TOLERANCE
        assert abs(detail["residual"][axis] - chart["expected_residual"][lower]) <= TOLERANCE
        assert abs(
            detail["aspectModifications"][axis] - chart["expected_aspect_modifications"][lower]
        ) <= TOLERANCE
        assert abs(sum_clamped[axis] + detail["residual"][axis] - detail["totals"][axis]) <= TOLERANCE

    elem_positions = dict(chart["planetary_positions"])
    if detail["ascendantInjected"]:
        elem_positions["Ascendant"] = {"sign": "aries", "degree": 0}
    elem = aggregate_zodiac_elementals_v2(elem_positions, is_diurnal=chart["is_diurnal"])
    for el in ("Fire", "Water", "Earth", "Air"):
        assert abs(elem[el] - chart["expected_elemental_balance"][el]) <= TOLERANCE


def test_backend_utils_alchemize_uses_esms_v2():
    chart0 = CHARTS[0]
    ny_noon_utc = datetime(2026, 6, 21, 16, 0, 0, tzinfo=timezone.utc)
    diurnal = backend_utils.is_sect_diurnal(ny_noon_utc)
    expected = calculate_alchemical_from_planets_detailed_v2(
        chart0["planetary_positions"],
        is_diurnal=diurnal,
        inject_ascendant=True,
    )
    res = backend_utils.alchemize(chart0["planetary_positions"], dt=ny_noon_utc)
    assert res["physicsVersion"] == "esms-v2.0"
    for axis in ("Spirit", "Essence", "Matter", "Substance"):
        assert abs(res["esms"][axis] - expected["totals"][axis]) <= TOLERANCE
        assert abs(res["esmsResidual"][axis] - expected["residual"][axis]) <= TOLERANCE

    detailed = backend_utils.alchemize_detailed(chart0["planetary_positions"], dt=ny_noon_utc)
    for body, contrib in expected["perPlanet"].items():
        for axis in ("Spirit", "Essence", "Matter", "Substance"):
            assert abs(detailed["perPlanet"][body]["esms"][axis] - contrib["esms"][axis]) <= TOLERANCE
