"""Live consciousness is calculated from complete Swiss Ephemeris charts."""

from datetime import datetime
import math
import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
os.environ.setdefault("ALCHM_MCP_ENABLED", "false")

import main  # noqa: E402
import utils  # noqa: E402

client = TestClient(main.app)

TESLA = {"name": "Nikola Tesla", "birthDate": "1856-07-09", "birthTime": "22:59"}
EINSTEIN = {"name": "Albert Einstein", "birthDate": "1879-03-14", "birthTime": "10:50"}


def test_batch_returns_measured_birth_data_and_distinct_agent_results():
    response = client.post(
        "/api/consciousness/batch",
        json={"agents": [TESLA, EINSTEIN, {"name": "Undated Agent"}]},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["agentCount"] == 3

    tesla = data["results"][TESLA["name"]]
    einstein = data["results"][EINSTEIN["name"]]
    birth_dt = datetime(1856, 7, 9, 22, 59)
    natal = utils.alchemize(main._planetary_positions_for(birth_dt), dt=birth_dt)
    assert tesla["birthMC"] == pytest.approx(natal["monica"])
    assert tesla["birthKalchm"]["spirit"] == pytest.approx(natal["esms"]["Spirit"])
    assert tesla["liveMC"] != einstein["liveMC"]
    assert math.isfinite(tesla["liveMC"])
    assert tesla["mcChange"] == pytest.approx(tesla["liveMC"] - tesla["birthMC"])
    assert tesla["timestamp"] == einstein["timestamp"] == data["timestamp"]
    assert data["results"]["Undated Agent"]["code"] == "INVALID_BIRTH_CHART"
    assert "liveMC" not in data["results"]["Undated Agent"]


def test_single_and_large_batch_share_the_calculation():
    single = client.post("/api/consciousness/live", json=TESLA)
    assert single.status_code == 200
    agents = [{**TESLA, "name": f"Agent {i}"} for i in range(72)]
    batch = client.post("/api/consciousness/batch", json={"agents": agents})
    assert batch.status_code == 200
    results = batch.json()["results"]
    assert len(results) == 72
    assert len({result["birthMC"] for result in results.values()}) == 1
    assert results["Agent 0"]["birthMC"] == single.json()["birthMC"]


def test_invalid_or_unavailable_charts_do_not_return_metrics(monkeypatch):
    invalid = client.post("/api/consciousness/live", json={"name": "Undated Agent"})
    assert invalid.status_code == 422
    over_limit = client.post("/api/consciousness/batch", json={"agents": [TESLA] * 101})
    assert over_limit.status_code == 422

    monkeypatch.setattr(main, "ephemeris_service", None)
    unavailable = client.post("/api/consciousness/batch", json={"agents": [TESLA]})
    assert unavailable.status_code == 503
    assert "results" not in unavailable.json()
