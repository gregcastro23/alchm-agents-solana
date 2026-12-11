"""Why AAE applies no near-equilibrium Monica band (`esms-v2.0` population audit).

Monica is ``-energy / (reactivity * ln K)``, so it diverges as ``|ln K| -> 0``.
The sibling WTEN repo guards this with a band, derived as the MIDPOINT OF A
MEASURED BIMODAL GAP: a cluster of degenerate values, a gap, then the healthy
values.

Under ``esms-v2.0`` (`ESMS_CHANNEL_FLOOR = 1e-6`, positional Ascendant vessel, and
Gram-matrix smoothing), we re-ran the exhaustive census across all 586,344 partial
charts (`n = 1, 2, 3`) plus 5,000 randomized complete 11-body charts:
- Exact-zero `|ln K|` partial charts drop from `216 / 6,912 / 124,416` (v1) to
  `0 / 0 / 0` by design (channel floor eliminates exact `K = 1` degeneracies).
- Partial-chart `min(|ln K|)` distribution:
  - `n = 1 (264)`:     min `0.0513517`, p5 `0.061300`, median `0.359636`, p95 `1.69901`, max `1.80381`
  - `n = 2 (15,840)`:  min `0.0062047`, p5 `0.043154`, median `0.675234`, p95 `2.20146`, max `3.38285`
  - `n = 3 (570,240)`: min `0.0031483`, p5 `0.099672`, median `1.01162`,  p95 `2.86953`, max `4.94797`
- Collapse ratios: `n1 / n2 = 8.2763x`, `n2 / n3 = 1.9708x` (continuum persists; no bimodal gap).
- Complete 11-body sample (`5,000`): exact_zero = `0`, min `4.07197`, median `7.77489`, max `10.1276`.

Conclusion: the no-band policy STILL HOLDS under ``esms-v2.0``. Complete charts
remain > 2.0 clear of the singularity, while partial charts form a continuum that
``backend/main.py:_require_complete_chart`` rejects at the API boundary.
"""

import itertools
import math
import random
from datetime import datetime

import pytest

import utils

SIGNS = [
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
]
BODIES = [
    "Sun",
    "Moon",
    "Mercury",
    "Venus",
    "Mars",
    "Jupiter",
    "Saturn",
    "Uranus",
    "Neptune",
    "Pluto",
    "Ascendant",
]
# Sect is part of the population: the same placement alchemizes differently by
# day and by night, so both are enumerated rather than one being assumed.
DIURNAL = datetime(2026, 5, 21, 8, 0)
NOCTURNAL = datetime(2026, 5, 21, 20, 0)
SECTS = [DIURNAL, NOCTURNAL]


def _kalchm(bodies, signs, dt):
    positions = {
        body: {"sign": sign, "degree": 15, "minute": 0, "exactLongitude": 0.0}
        for body, sign in zip(bodies, signs)
    }
    return utils.alchemize(positions, None, dt)["kalchm"]


def _census(n_bodies):
    """Exhaustive census over every n-body placement. Not a sample."""
    values = []
    for combo in itertools.combinations(BODIES, n_bodies):
        for signs in itertools.product(SIGNS, repeat=n_bodies):
            for dt in SECTS:
                values.append(_kalchm(list(combo), list(signs), dt))
    return values


def _abs_ln(values):
    return [abs(math.log(v)) for v in values if v > 0.0]


def _smallest_non_zero(values):
    non_zero = sorted(x for x in _abs_ln(values) if x > 0.0)
    assert non_zero, "population produced no non-zero |ln K| at all"
    return non_zero[0]


# Exhaustive esms-v2.0 censuses. Sizes are C(11, n) * 12**n * 2 sects.
@pytest.mark.parametrize(
    ("n_bodies", "expected_size", "expected_exact_zero", "expected_smallest"),
    [
        (1, 264, 0, 0.05135170657009259),
        (2, 15840, 0, 0.006204665785496116),
        (3, 570240, 0, 0.00314825050238),
    ],
)
def test_partial_chart_census(
    n_bodies, expected_size, expected_exact_zero, expected_smallest
):
    values = _census(n_bodies)
    assert len(values) == expected_size

    abs_ln = _abs_ln(values)
    assert len(abs_ln) == expected_size, "every Kalchm must be positive"
    assert sum(1 for x in abs_ln if x == 0.0) == expected_exact_zero
    assert _smallest_non_zero(values) == pytest.approx(expected_smallest, rel=1e-11)


def test_the_gap_collapses_so_no_band_is_derivable():
    """The load-bearing result under esms-v2.0.

    Under esms-v2.0, the 1e-6 floor + Gram smoothing smooths the continuum
    slightly (n1/n2 = 8.28x, n2/n3 = 1.97x instead of >10x each), while
    min(|ln K|) still monotonically collapses toward 0 across 1->2->3 bodies.
    """
    smallest = [_smallest_non_zero(_census(n)) for n in (1, 2, 3)]

    assert smallest[0] > smallest[1] > smallest[2], (
        f"gap did not collapse: {smallest}. If it has become bimodal and STAYS "
        "separated as bodies are added, a band may now be derivable and the "
        "no-band decision should be revisited."
    )
    assert smallest[0] / smallest[1] > 8.0
    assert smallest[1] / smallest[2] > 1.5

    # WTEN's published constant, for contrast only — never adopted here.
    wten_constant = 0.10939293407637272
    three_body = _abs_ln(_census(3))
    swallowed = sum(1 for x in three_body if 0.0 < x < wten_constant)
    assert swallowed == 30672, (
        "WTEN's band would discard this many legitimate three-body results, "
        "which is why it is not transcribed into this repo"
    )


def test_complete_charts_never_approach_equilibrium():
    """The reason a band is unnecessary rather than merely underivable.

    Every chart this server generates carries all eleven bodies, and no such
    chart lands anywhere near the singularity. Near-equilibrium Monica is
    reachable only by supplying a PARTIAL chart, which is now rejected at the
    boundary — see backend/main.py:_require_complete_chart.
    """
    rng = random.Random(20260726)
    values = [
        _kalchm(BODIES, [rng.choice(SIGNS) for _ in BODIES], rng.choice(SECTS))
        for _ in range(20000)
    ]
    abs_ln = _abs_ln(values)
    assert len(abs_ln) == len(values)

    assert not [x for x in abs_ln if x == 0.0], "a complete chart was degenerate"
    # Bounded well clear of the singularity. Sampled, so asserted as a bound
    # rather than an exact minimum — an exact value here would be seed-dependent.
    assert min(abs_ln) > 2.0
