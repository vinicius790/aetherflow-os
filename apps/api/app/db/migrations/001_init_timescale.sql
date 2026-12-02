CREATE EXTENSION IF NOT EXISTS timescaledb;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS rack_telemetry (
    time                TIMESTAMPTZ      NOT NULL,
    datacenter_id       TEXT             NOT NULL,
    rack_id             TEXT             NOT NULL,
    grid_row            INT              NOT NULL,
    grid_col            INT              NOT NULL,
    gpu_utilization_pct DOUBLE PRECISION NOT NULL,
    power_draw_kw       DOUBLE PRECISION NOT NULL,
    inlet_temp_c        DOUBLE PRECISION NOT NULL,
    exhaust_temp_c      DOUBLE PRECISION NOT NULL,
    hbm_temp_c          DOUBLE PRECISION NOT NULL,
    sm_clock_mhz        DOUBLE PRECISION NOT NULL,
    kepler_joules_sec   DOUBLE PRECISION NOT NULL,
    hourly_cost_usd     DOUBLE PRECISION NOT NULL
);

SELECT create_hypertable('rack_telemetry', 'time', if_not_exists => TRUE);
CREATE INDEX IF NOT EXISTS idx_rack_telemetry_dc_time ON rack_telemetry (datacenter_id, time DESC);

CREATE TABLE IF NOT EXISTS cfd_snapshots (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    datacenter_id       TEXT NOT NULL,
    preset_id           TEXT NOT NULL,
    title               TEXT NOT NULL,
    author              TEXT NOT NULL,
    mesh_rows           INT  NOT NULL,
    mesh_cols           INT  NOT NULL,
    physics_json        JSONB NOT NULL,
    peak_scalar         DOUBLE PRECISION NOT NULL,
    mean_scalar         DOUBLE PRECISION NOT NULL,
    residual_l2         DOUBLE PRECISION NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS change_moderation_requests (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cr_code             TEXT UNIQUE NOT NULL,
    title               TEXT NOT NULL,
    category            TEXT NOT NULL,
    status              TEXT NOT NULL CHECK (status IN ('PENDING', 'APPROVED', 'DECLINED')),
    cost_delta_usd      NUMERIC(12, 2) NOT NULL,
    temp_before_c       DOUBLE PRECISION NOT NULL,
    temp_after_c        DOUBLE PRECISION NOT NULL,
    risk_score          INT NOT NULL CHECK (risk_score BETWEEN 0 AND 100),
    cfd_snapshot_id     UUID REFERENCES cfd_snapshots(id),
    reviewed_by         TEXT,
    reviewed_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_immutable_log (
    seq_id              BIGSERIAL PRIMARY KEY,
    event_time          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actor               TEXT NOT NULL,
    action_kind         TEXT NOT NULL,
    payload_json        JSONB NOT NULL,
    prev_hash_sha256    TEXT NOT NULL,
    entry_hash_sha256   TEXT NOT NULL
);
