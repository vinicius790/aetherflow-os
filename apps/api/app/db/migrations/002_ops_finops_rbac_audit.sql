-- ============================================================================
-- AETHERFLOW MIGRATION 002: TIMESCALEDB AGGREGATES, RBAC, IMMUTABLE SHA-256
-- AUDIT CHAIN, OPS, WAR ROOM, SAVED ARTIFACTS, FINOPS & CONNECTORS
-- Target Engine: PostgreSQL 17 + TimescaleDB 2.17+
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS timescaledb;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. ALINHAMENTO DE HYPERTABLE, POLÍTICAS DE COMPRESSÃO/RETENÇÃO &
--    CONTINUOUS AGGREGATES HIERÁRQUICAS (1m -> 1h)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'rack_telemetry'
          AND column_name = 'airflow_cfm'
    ) THEN
        ALTER TABLE rack_telemetry
            ADD COLUMN airflow_cfm DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (airflow_cfm >= 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'rack_telemetry'
          AND column_name = 'throttled_gpus'
    ) THEN
        ALTER TABLE rack_telemetry
            ADD COLUMN throttled_gpus INT NOT NULL DEFAULT 0 CHECK (throttled_gpus >= 0);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_rack_telemetry_dc_rack_time
    ON rack_telemetry (datacenter_id, rack_id, time DESC);

-- Compressão colunar automática após 7 dias e retenção de 90 dias na tabela bruta
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM timescaledb_information.hypertables
        WHERE hypertable_schema = 'public'
          AND hypertable_name = 'rack_telemetry'
          AND compression_enabled = TRUE
    ) THEN
        ALTER TABLE rack_telemetry SET (
            timescaledb.compress,
            timescaledb.compress_segmentby = 'datacenter_id, rack_id',
            timescaledb.compress_orderby = 'time DESC'
        );
    END IF;
END $$;

SELECT add_compression_policy('rack_telemetry', INTERVAL '7 days', if_not_exists => TRUE);
SELECT add_retention_policy('rack_telemetry', INTERVAL '90 days', if_not_exists => TRUE);

-- Continuous Aggregate 1 Minuto (gráficos 1H e 24H)
CREATE MATERIALIZED VIEW IF NOT EXISTS rack_telemetry_1m
WITH (timescaledb.continuous) AS
SELECT
    time_bucket('1 minute', time)         AS bucket,
    datacenter_id,
    rack_id,
    COUNT(*)                              AS sample_count,
    SUM(gpu_utilization_pct)              AS sum_gpu_util_pct,
    AVG(gpu_utilization_pct)              AS avg_gpu_util_pct,
    SUM(power_draw_kw)                    AS sum_power_kw,
    AVG(power_draw_kw)                    AS avg_power_kw,
    MIN(inlet_temp_c)                     AS min_inlet_temp_c,
    MAX(inlet_temp_c)                     AS max_inlet_temp_c,
    MAX(exhaust_temp_c)                   AS max_exhaust_temp_c,
    MAX(hbm_temp_c)                       AS max_hbm_temp_c,
    AVG(sm_clock_mhz)                     AS avg_sm_clock_mhz,
    AVG(kepler_joules_sec)                AS avg_kepler_joules_sec,
    AVG(airflow_cfm)                      AS avg_airflow_cfm,
    SUM(throttled_gpus)                   AS sum_throttled_gpus,
    AVG(hourly_cost_usd)                  AS total_hourly_cost_usd
FROM rack_telemetry
GROUP BY time_bucket('1 minute', time), datacenter_id, rack_id
WITH NO DATA;

SELECT add_continuous_aggregate_policy(
    'rack_telemetry_1m',
    start_offset      => INTERVAL '2 hours',
    end_offset        => INTERVAL '1 minute',
    schedule_interval => INTERVAL '1 minute',
    if_not_exists     => TRUE
);

SELECT add_retention_policy('rack_telemetry_1m', INTERVAL '180 days', if_not_exists => TRUE);

-- Continuous Aggregate Hierárquica 1 Hora (rollup sobre 1m; retida por 2 anos para FinOps)
CREATE MATERIALIZED VIEW IF NOT EXISTS rack_telemetry_1h
WITH (timescaledb.continuous) AS
SELECT
    time_bucket('1 hour', bucket)                        AS bucket,
    datacenter_id,
    rack_id,
    SUM(sample_count)                                    AS sample_count,
    SUM(sum_gpu_util_pct) / NULLIF(SUM(sample_count), 0) AS avg_gpu_util_pct,
    SUM(sum_power_kw) / NULLIF(SUM(sample_count), 0)     AS avg_power_kw,
    MIN(min_inlet_temp_c)                                AS min_inlet_temp_c,
    MAX(max_inlet_temp_c)                                AS max_inlet_temp_c,
    MAX(max_exhaust_temp_c)                              AS max_exhaust_temp_c,
    MAX(max_hbm_temp_c)                                  AS max_hbm_temp_c,
    AVG(avg_sm_clock_mhz)                                AS avg_sm_clock_mhz,
    AVG(avg_kepler_joules_sec)                           AS avg_kepler_joules_sec,
    AVG(avg_airflow_cfm)                                 AS avg_airflow_cfm,
    SUM(sum_throttled_gpus)                              AS sum_throttled_gpus,
    AVG(total_hourly_cost_usd)                           AS total_hourly_cost_usd
FROM rack_telemetry_1m
GROUP BY time_bucket('1 hour', bucket), datacenter_id, rack_id
WITH NO DATA;

SELECT add_continuous_aggregate_policy(
    'rack_telemetry_1h',
    start_offset      => INTERVAL '7 days',
    end_offset        => INTERVAL '1 hour',
    schedule_interval => INTERVAL '15 minutes',
    if_not_exists     => TRUE
);

SELECT add_retention_policy('rack_telemetry_1h', INTERVAL '730 days', if_not_exists => TRUE);

-- ----------------------------------------------------------------------------
-- 2. USUÁRIOS E ESCOPOS RBAC ENTERPRISE
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users_rbac (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id          TEXT UNIQUE NOT NULL,
    email               TEXT UNIQUE NOT NULL,
    display_name        TEXT NOT NULL,
    role                TEXT NOT NULL CHECK (role IN (
                            'VIEWER_AUDITOR',
                            'FINOPS_ANALYST',
                            'THERMAL_ARCHITECT',
                            'SRE_OPERATOR',
                            'CAB_APPROVER',
                            'PLATFORM_ADMIN'
                        )),
    datacenter_scopes   TEXT[] NOT NULL DEFAULT ARRAY['dc-us-east-h100'],
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    mfa_verified_at     TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_rbac_role
    ON users_rbac (role) WHERE is_active = TRUE;

-- ----------------------------------------------------------------------------
-- 3. TRILHA DE AUDITORIA IMUTÁVEL COM ENCADEAMENTO CRIPTOGRÁFICO SHA-256
-- ----------------------------------------------------------------------------
-- Caso a migration 001 tenha criado a versão stub inicial de audit_immutable_log,
-- promove o schema de forma idempotente antes de aplicar índices e triggers WORM.
DO $$
BEGIN
    IF to_regclass('public.audit_immutable_log') IS NOT NULL
       AND EXISTS (
           SELECT 1
           FROM information_schema.columns
           WHERE table_schema = 'public'
             AND table_name = 'audit_immutable_log'
             AND column_name = 'seq_id'
       )
       AND NOT EXISTS (
           SELECT 1
           FROM information_schema.columns
           WHERE table_schema = 'public'
             AND table_name = 'audit_immutable_log'
             AND column_name = 'id'
       ) THEN
        ALTER TABLE audit_immutable_log RENAME COLUMN seq_id TO id;
        ALTER TABLE audit_immutable_log RENAME COLUMN event_time TO occurred_at;
        ALTER TABLE audit_immutable_log RENAME COLUMN actor TO actor_role;
        ALTER TABLE audit_immutable_log RENAME COLUMN action_kind TO action;
        ALTER TABLE audit_immutable_log RENAME COLUMN prev_hash_sha256 TO prev_hash;
        ALTER TABLE audit_immutable_log RENAME COLUMN entry_hash_sha256 TO entry_hash;

        ALTER TABLE audit_immutable_log
            ALTER COLUMN prev_hash TYPE CHAR(64) USING rpad(left(prev_hash, 64), 64, '0'),
            ALTER COLUMN entry_hash TYPE CHAR(64) USING rpad(left(entry_hash, 64), 64, '0'),
            ADD COLUMN IF NOT EXISTS event_uuid UUID NOT NULL DEFAULT gen_random_uuid(),
            ADD COLUMN IF NOT EXISTS actor_user_id UUID REFERENCES users_rbac(id) ON DELETE RESTRICT,
            ADD COLUMN IF NOT EXISTS resource_type TEXT NOT NULL DEFAULT 'legacy',
            ADD COLUMN IF NOT EXISTS resource_id TEXT NOT NULL DEFAULT 'unknown',
            ADD COLUMN IF NOT EXISTS hmac_signature CHAR(64) NOT NULL DEFAULT repeat('0', 64);
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS audit_immutable_log (
    id                  BIGSERIAL PRIMARY KEY,
    event_uuid          UUID NOT NULL DEFAULT gen_random_uuid(),
    occurred_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actor_user_id       UUID REFERENCES users_rbac(id) ON DELETE RESTRICT,
    actor_role          TEXT NOT NULL,
    action              TEXT NOT NULL,
    resource_type       TEXT NOT NULL,
    resource_id         TEXT NOT NULL,
    payload_json        JSONB NOT NULL,
    prev_hash           CHAR(64) NOT NULL,
    entry_hash          CHAR(64) NOT NULL,
    hmac_signature      CHAR(64) NOT NULL DEFAULT repeat('0', 64)
);

CREATE INDEX IF NOT EXISTS idx_audit_occurred_at
    ON audit_immutable_log (occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_resource
    ON audit_immutable_log (resource_type, resource_id);

-- Trigger 1: Calcula prev_hash e entry_hash sob advisory lock transacional (cadeia linear sem forks)
CREATE OR REPLACE FUNCTION fn_audit_compute_chain()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_last_hash CHAR(64);
    v_raw_input TEXT;
BEGIN
    PERFORM pg_advisory_xact_lock(7742091);

    SELECT entry_hash INTO v_last_hash
    FROM audit_immutable_log
    ORDER BY id DESC
    LIMIT 1;

    IF v_last_hash IS NULL THEN
        v_last_hash := repeat('0', 64);
    END IF;

    NEW.prev_hash := v_last_hash;
    IF NEW.occurred_at IS NULL THEN
        NEW.occurred_at := NOW();
    END IF;
    IF NEW.event_uuid IS NULL THEN
        NEW.event_uuid := gen_random_uuid();
    END IF;
    IF NEW.hmac_signature IS NULL THEN
        NEW.hmac_signature := repeat('0', 64);
    END IF;

    v_raw_input := concat_ws(
        '|',
        NEW.prev_hash,
        NEW.event_uuid::text,
        to_char(NEW.occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
        NEW.actor_role,
        NEW.action,
        NEW.resource_type,
        NEW.resource_id,
        NEW.payload_json::text
    );

    NEW.entry_hash := encode(digest(convert_to(v_raw_input, 'UTF8'), 'sha256'), 'hex');
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_hash_chain ON audit_immutable_log;
CREATE TRIGGER trg_audit_hash_chain
    BEFORE INSERT ON audit_immutable_log
    FOR EACH ROW
    EXECUTE FUNCTION fn_audit_compute_chain();

-- Trigger 2: Bloqueio físico de UPDATE, DELETE e TRUNCATE (WORM - Write Once Read Many)
CREATE OR REPLACE FUNCTION fn_audit_reject_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'SECURITY VIOLATION: audit_immutable_log is strictly append-only (% forbidden).', TG_OP;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_immutable_guard ON audit_immutable_log;
CREATE TRIGGER trg_audit_immutable_guard
    BEFORE UPDATE OR DELETE ON audit_immutable_log
    FOR EACH ROW
    EXECUTE FUNCTION fn_audit_reject_mutation();

DROP TRIGGER IF EXISTS trg_audit_immutable_truncate_guard ON audit_immutable_log;
CREATE TRIGGER trg_audit_immutable_truncate_guard
    BEFORE TRUNCATE ON audit_immutable_log
    FOR EACH STATEMENT
    EXECUTE FUNCTION fn_audit_reject_mutation();

-- Função forense para validar integridade da cadeia SHA-256 de ponta a ponta
CREATE OR REPLACE FUNCTION verify_audit_chain(p_start_id BIGINT DEFAULT 1)
RETURNS TABLE(is_valid BOOLEAN, broken_at_id BIGINT, total_checked BIGINT)
LANGUAGE plpgsql
AS $$
DECLARE
    rec           RECORD;
    v_prev_hash   CHAR(64) := repeat('0', 64);
    v_expected    CHAR(64);
    v_raw         TEXT;
    v_count       BIGINT := 0;
BEGIN
    IF p_start_id > 1 THEN
        SELECT entry_hash INTO v_prev_hash
        FROM audit_immutable_log
        WHERE id < p_start_id
        ORDER BY id DESC
        LIMIT 1;

        IF v_prev_hash IS NULL THEN
            v_prev_hash := repeat('0', 64);
        END IF;
    END IF;

    FOR rec IN
        SELECT * FROM audit_immutable_log WHERE id >= p_start_id ORDER BY id ASC
    LOOP
        v_count := v_count + 1;

        IF rec.prev_hash <> v_prev_hash THEN
            RETURN QUERY SELECT FALSE, rec.id, v_count;
            RETURN;
        END IF;

        v_raw := concat_ws(
            '|',
            rec.prev_hash,
            rec.event_uuid::text,
            to_char(rec.occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
            rec.actor_role,
            rec.action,
            rec.resource_type,
            rec.resource_id,
            rec.payload_json::text
        );
        v_expected := encode(digest(convert_to(v_raw, 'UTF8'), 'sha256'), 'hex');

        IF rec.entry_hash <> v_expected THEN
            RETURN QUERY SELECT FALSE, rec.id, v_count;
            RETURN;
        END IF;

        v_prev_hash := rec.entry_hash;
    END LOOP;

    RETURN QUERY SELECT TRUE, NULL::BIGINT, v_count;
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. TAREFAS DE INCIDENTE & REMEDIAÇÃO (MÓDULO 06)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS incidents (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    datacenter_id       TEXT NOT NULL,
    title               TEXT NOT NULL,
    bucket              TEXT NOT NULL CHECK (bucket IN ('OVERDUE', 'TODAY', 'UPCOMING', 'COMPLETED')),
    category            TEXT NOT NULL CHECK (category IN ('THERMAL_ALERT', 'SRE', 'CAPACITY', 'FINOPS')),
    severity            TEXT NOT NULL CHECK (severity IN ('P0', 'P1', 'P2', 'P3')),
    assignee_id         UUID REFERENCES users_rbac(id) ON DELETE SET NULL,
    assignee_name       TEXT NOT NULL,
    linked_preset_id    TEXT,
    linked_row          INT,
    linked_col          INT,
    linked_temp_c       DOUBLE PRECISION,
    due_at              TIMESTAMPTZ NOT NULL,
    resolved_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_incidents_bucket_due
    ON incidents (bucket, due_at ASC);

-- ----------------------------------------------------------------------------
-- 5. THREADS E MENSAGENS DO WAR ROOM (MÓDULO 07)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS warroom_threads (
    id                   TEXT PRIMARY KEY,
    title                TEXT NOT NULL,
    channel_type         TEXT NOT NULL CHECK (channel_type IN ('INCIDENT', 'CAB', 'FINOPS', 'DIRECT', 'COPILOT')),
    last_message_preview TEXT,
    operator_metadata    JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS warroom_messages (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    thread_id               TEXT NOT NULL REFERENCES warroom_threads(id) ON DELETE CASCADE,
    sender_id               TEXT NOT NULL,
    sender_name             TEXT NOT NULL,
    sender_role             TEXT NOT NULL CHECK (sender_role IN ('OPERATOR', 'AETHERBOT_AI', 'SYSTEM')),
    content_markdown        TEXT NOT NULL,
    attachment_type         TEXT CHECK (attachment_type IN ('CFD_SNAPSHOT', 'RUNBOOK_PDF', 'PROMQL_QUERY', 'AUDIO_BRIEF')),
    attachment_label        TEXT,
    attachment_payload_ref  TEXT,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_warroom_msg_thread_time
    ON warroom_messages (thread_id, created_at ASC);

-- ----------------------------------------------------------------------------
-- 6. SNAPSHOTS SALVOS, POST-MORTEMS & ÁUDIOS DE BRIEFING (MÓDULO 08)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS saved_snapshots (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    collection_name         TEXT NOT NULL,
    kind                    TEXT NOT NULL CHECK (kind IN ('CFD_SNAPSHOT', 'ARCHITECTURE_DOC', 'WARROOM_AUDIO', 'RUNBOOK_NOTE')),
    title                   TEXT NOT NULL,
    summary                 TEXT NOT NULL,
    highlight_metric        TEXT,
    audio_duration_sec      INT,
    waveform_peaks          JSONB,
    linked_cfd_snapshot_id  UUID REFERENCES cfd_snapshots(id) ON DELETE SET NULL,
    author_name             TEXT NOT NULL,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_saved_snapshots_kind_created
    ON saved_snapshots (kind, created_at DESC);

-- ----------------------------------------------------------------------------
-- 7. METAS FINOPS & POLÍTICAS DE AUTOMAÇÃO TÉRMICA (MÓDULO 04)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS finops_goals (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    datacenter_id        TEXT NOT NULL,
    title                TEXT NOT NULL,
    category             TEXT NOT NULL CHECK (category IN ('PUE', 'THERMAL', 'COOLING_CAPEX', 'GREEN_PPA', 'CARBON')),
    target_amount_usd    NUMERIC(14, 2) NOT NULL CHECK (target_amount_usd > 0),
    allocated_amount_usd NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (allocated_amount_usd >= 0),
    due_date             DATE NOT NULL,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_finops_goals_dc_due
    ON finops_goals (datacenter_id, due_date ASC);

CREATE TABLE IF NOT EXISTS finops_automation_policies (
    id                            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    datacenter_id                 TEXT NOT NULL,
    switch_key                    TEXT NOT NULL,
    label                         TEXT NOT NULL,
    description                   TEXT NOT NULL,
    enabled                       BOOLEAN NOT NULL DEFAULT FALSE,
    estimated_monthly_savings_usd NUMERIC(12, 2) NOT NULL DEFAULT 0,
    thermal_delta_c               DOUBLE PRECISION NOT NULL DEFAULT 0,
    numeric_value                 DOUBLE PRECISION,
    updated_at                    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (datacenter_id, switch_key)
);

-- ----------------------------------------------------------------------------
-- 8. CONECTORES ENTERPRISE & COMUNICADOS OPERACIONAIS (MÓDULO 10)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS connectors (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                 TEXT NOT NULL,
    provider             TEXT NOT NULL UNIQUE,
    endpoint_masked      TEXT NOT NULL,
    secret_ref           TEXT,
    enabled              BOOLEAN NOT NULL DEFAULT TRUE,
    health_status        TEXT NOT NULL CHECK (health_status IN ('HEALTHY', 'DEGRADED', 'OFFLINE')),
    polling_interval_sec INT NOT NULL DEFAULT 15 CHECK (polling_interval_sec >= 1),
    last_latency_ms      INT NOT NULL DEFAULT 0,
    last_sync_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS announcements (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title           TEXT NOT NULL,
    body_markdown   TEXT NOT NULL,
    priority        TEXT NOT NULL CHECK (priority IN ('LOW', 'NORMAL', 'HIGH', 'CRITICAL')),
    category        TEXT NOT NULL CHECK (category IN ('WEATHER_COOLING', 'UPS_MAINTENANCE', 'KERNEL_UPDATE', 'SECURITY_POLICY')),
    author_name     TEXT NOT NULL,
    published_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_announcements_published
    ON announcements (published_at DESC);

-- ----------------------------------------------------------------------------
-- 9. SEEDS INICIAIS IDEMPOTENTES
-- ----------------------------------------------------------------------------
INSERT INTO finops_automation_policies (
    datacenter_id, switch_key, label, description, enabled, estimated_monthly_savings_usd, thermal_delta_c
) VALUES
('dc-us-east-h100', 'auto_throttle_idle_cuda', 'Auto-Throttle Idle CUDA Kernels (>15m idle)', 'Reduz P-state de GPUs ociosas', TRUE, 4820.00, -2.4),
('dc-us-east-h100', 'dynamic_crac_cfd_curve', 'Dynamic CRAC Fan Curve from Live CFD Setpoint', 'Ajusta CFM via BACnet usando gradiente CFD', FALSE, 6350.00, -3.8),
('dc-us-east-h100', 'zero_downtime_spot_failover', 'Zero-downtime Spot GPU Failover', 'Migra checkpoints antes do throttling térmico', TRUE, 3910.00, -1.6)
ON CONFLICT (datacenter_id, switch_key) DO NOTHING;

INSERT INTO connectors (
    name, provider, endpoint_masked, enabled, health_status, polling_interval_sec, last_latency_ms
) VALUES
('NVIDIA DCGM Exporter', 'NVIDIA_DCGM', 'http://dcgm-exporter.monitoring:9400/metrics', TRUE, 'HEALTHY', 5, 9),
('Prometheus / Thanos Metrics', 'PROMETHEUS_THANOS', 'https://thanos-querier.internal:9090', TRUE, 'HEALTHY', 15, 14),
('Kubernetes / Slurm Scheduler', 'KUBERNETES_SLURM', 'https://slurmctld-api.internal:6820', TRUE, 'HEALTHY', 10, 11),
('OpenTelemetry & Grafana Tempo', 'OTEL_TEMPO', 'http://otel-collector.observability:4317', TRUE, 'HEALTHY', 30, 7),
('BACnet / Modbus Facility BMS', 'BACNET_MODBUS_BMS', 'modbus+tcp://bms-gateway.dc-east:502', TRUE, 'DEGRADED', 10, 38),
('AWS CUR / GCP Billing Export', 'CLOUD_BILLING_CUR', 's3://aether-finops-cur-prod/us-east/', TRUE, 'HEALTHY', 300, 84)
ON CONFLICT (provider) DO NOTHING;

INSERT INTO warroom_threads (
    id, title, channel_type, last_message_preview, operator_metadata
) VALUES
('inc-402-hall-b-hotspot', '#inc-402-hall-b-hotspot', 'INCIDENT', 'Rack B-14 atingiu 84.7°C no canto reentrante do Hall-L', '{"name":"Marcus Bell","role":"Lead Thermal SRE","shiftStatus":"ON_CALL_PRIMARY","slaImpactUsdPerHour":20000,"mttrMinutes":11,"assignedRacks":["B-14","B-12","CRAC-04"]}'::jsonb),
('cab-thermal-reviews', '#cab-thermal-reviews', 'CAB', 'CR-4091 precisa de ajuste no fluxo antes da aprovação', '{"name":"Ana Silva","role":"Principal DC Architect","shiftStatus":"SECONDARY","slaImpactUsdPerHour":14500,"mttrMinutes":16,"assignedRacks":["Hall-B Wing","CRAC-02"]}'::jsonb),
('aetherbot-copilot', '@AetherBot', 'COPILOT', 'Pronto para /simulate-rack, /runbook ou /snapshot', '{"name":"AetherBot v2","role":"Autonomous Telemetry Copilot","shiftStatus":"AI_COPILOT","slaImpactUsdPerHour":0,"mttrMinutes":1,"assignedRacks":["ALL-HALLS"]}'::jsonb)
ON CONFLICT (id) DO NOTHING;
