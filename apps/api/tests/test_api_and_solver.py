from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health_ready() -> None:
    resp = client.get("/healthz/ready")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ready"


def test_sparse_cfd_l_shape_exact_convergence() -> None:
    # 6x6 simple Dirichlet box: left=200, right/top/bottom=0
    rows, cols = 6, 6
    kind = [0] * (rows * cols)
    fixed = [0.0] * (rows * cols)
    for r in range(rows):
        for c in range(cols):
            i = r * cols + c
            if c == 0:
                kind[i] = 3
                fixed[i] = 200.0
            elif r == 0 or r == rows - 1 or c == cols - 1:
                kind[i] = 3
                fixed[i] = 0.0

    resp = client.post(
        "/api/v1/cfd/solve-batch",
        json={
            "rows": rows,
            "cols": cols,
            "kind_grid": kind,
            "fixed_values": fixed,
            "heat_source_q": [0.0] * (rows * cols),
            "u_vel": [0.0] * (rows * cols),
            "v_vel": [0.0] * (rows * cols),
            "dx": 0.1,
            "dy": 0.1,
            "gamma": 10.0,
            "rho": 1.0,
            "scheme": "LAPLACE_DIFFUSION",
            "half_cell_wall": False,
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["active_count"] == 16
    assert 0.0 <= data["min"] <= data["max"] <= 200.0


def test_argo_canary_gate_blocks_unsafe_thermal_change() -> None:
    resp = client.post(
        "/api/v1/sre/canary-gate",
        json={
            "cr_code": "CR-4091",
            "delta_temp_c": 7.4,
            "rci_hi_after": 88.1,
            "dew_point_margin_c": 5.8,
            "blast_radius_gpus": 256,
            "monthly_cost_delta_usd": 18450,
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["argo_phase"] == "Failed"
    assert body["auto_rollback_triggered"] is True


def test_focus_sci_endpoint() -> None:
    resp = client.get("/api/v1/finops/focus-sci")
    assert resp.status_code == 200
    body = resp.json()
    assert body["x_sci_score_gco2_per_r"] > 0
    assert body["x_thermal_throttle_waste_usd"] > 0


def test_cdu_modbus_registers_endpoint() -> None:
    resp = client.get(
        "/api/v1/telemetry/cdu-modbus-registers",
        params={
            "water_class": "W27",
            "it_liquid_load_kw": 128.4,
            "secondary_flow_lpm": 165.0,
            "ambient_temp_c": 25.0,
            "ambient_rh_pct": 50.0,
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["water_class"] == "W27"
    assert body["water_class_max_supply_c"] == 27.0
    registers = body["registers"]
    addresses = [r["address"] for r in registers]
    assert 30001 in addresses
    assert 40005 in addresses
    assert min(addresses) == 30001
    assert max(addresses) == 40005


def test_silvae_dmrv_endpoint() -> None:
    resp = client.post("/api/v1/telemetry/silvae-dmrv", json={})
    assert resp.status_code == 200
    body = resp.json()
    assert body["plot_id"] == "Plot 07"
    assert 0.0 < body["ndvi"] <= 1.0
    assert -1.0 <= body["ndmi"] <= 1.0
    assert body["evi2"] > 0.0
    assert 0.0 < body["ks_water_stress_coeff"] <= 1.0
    assert body["et0_mm_day"] > 0.0
    assert body["net_irrigation_mm_day"] >= 0.0
    assert body["verra_vm0047_tco2e"] > 0.0
    assert body["canadian_fwi"] > 0.0


def test_revops_v43_endpoint() -> None:
    resp = client.get("/api/v1/finops/revops-v43")
    assert resp.status_code == 200
    body = resp.json()
    assert body["primary_account"] == "Saffron Retail"
    assert body["currency_mode"] == "INR_CR_L"
    assert body["arr_display"] == "₹1.63Cr"
    assert body["pipeline_expansion_display"] == "₹38.0L"
    assert body["open_tickets"] == 4
    assert body["avg_first_response_min"] == 9
    assert body["sla_breaches"] == 1
    assert body["csat_score"] == 4.8


def test_switchboard_summary_endpoint() -> None:
    resp = client.get("/api/v1/tasks-warroom/switchboard-summary")
    assert resp.status_code == 200
    body = resp.json()
    assert body["runs_today"] == 1285
    assert body["spend_mtd_usd"] == 18426.0
    assert body["tokens_millions"] == 938.5
    assert body["cache_hit_pct"] == 38.6
    assert body["eval_pass_rate_pct"] == 88.3
    assert body["faithfulness_pct"] == 91.0
    assert body["tool_accuracy"] == 0.92


def test_kanbo_sprint_endpoint() -> None:
    resp = client.get("/api/v1/tasks-warroom/kanbo-sprint")
    assert resp.status_code == 200
    body = resp.json()
    assert body["project"] == "Mobile app 2.0 / AetherFlow v6"
    assert body["sprint"] == "Sprint 14"
    assert body["progress_pct"] == 85
    assert body["velocity_pts"] == 228
    assert body["completed_tasks"] == 34
    assert body["total_tasks"] == 40


def test_aurora_carbon_endpoint() -> None:
    resp = client.get("/api/v1/tasks-warroom/aurora-carbon")
    assert resp.status_code == 200
    body = resp.json()
    assert body["workspace"] == "Aurora Carbon V10"
    assert body["projects"] == [
        {"name": "Solar rollout", "count": 12},
        {"name": "Fleet electrification", "count": 8},
        {"name": "Supplier audit", "count": 5},
    ]
    assert body["pending_reports"] == 3

