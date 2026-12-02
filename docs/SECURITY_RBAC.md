# AETHERFLOW — Security Architecture, RBAC & Browser Isolation

> **Scope:** 6-Role × 10-Module RBAC Matrix, OIDC / JWT RS256 Authentication Plane, COOP/COEP Cross-Origin Isolation, and War-Room Anti-XSS Sanitization  
> **Codebase Alignment Note:** Sections explicitly distinguish between **controls currently enforced in repository configuration/code** (`vite.config.ts`, `nginx.conf`, `001_init_timescale.sql`, `main.py`, `WarRoomMessagesPage.tsx`) and **enterprise production hardening specifications** required before multi-tenant production exposure.

---

## 1. Security Posture & Defense-in-Depth Overview

AETHERFLOW bridges **high-privilege physical infrastructure actuators** (DMTF Redfish BMC power capping, CDU Modbus TCP valve/pump setpoints, CRAC BACnet/IP fan curves, Argo Rollouts canary gates) with **high-performance client-side compute** (WebGPU, Rust/WASM threads, `SharedArrayBuffer`) and an **AI-assisted War-Room** (`@AetherBot` + OpenTelemetry `gen_ai.*` traces).

### Current Repository Controls vs. Enterprise Production Target

| Layer | Implemented in Repository Today | Enterprise Production Target (Specification) |
| :--- | :--- | :--- |
| **Browser Thread Isolation** | `Cross-Origin-Opener-Policy: same-origin` & `Cross-Origin-Embedder-Policy: require-corp` in `apps/web/vite.config.ts` and `apps/web/nginx.conf`; `X-Content-Type-Options: nosniff` in Nginx. | Add strict `Content-Security-Policy` (nonce-based script-src, `worker-src 'self'`, `connect-src` allowlist) and `Strict-Transport-Security`. |
| **API AuthN / AuthZ** | Open demo FastAPI routes (`apps/api/app/main.py`) with `CORSMiddleware(allow_origins=["*"])` for local development. | OIDC Authorization Code + PKCE in SPA; FastAPI `JWTBearer` verifying **RS256** signatures via IdP JWKS + RBAC scope enforcement; explicit CORS origin allowlist. |
| **Input Validation** | Strict Pydantic bounds in `main.py` (`rows/cols: 3..512`, `dx/dy/gamma/rho > 0`) and SQL `CHECK` constraints in `001_init_timescale.sql`. | Add server-side length validation (`len(kind_grid) == rows * cols`), rate limiting via Redis 7, and WebSocket JWT handshake verification. |
| **War-Room XSS Defense** | React 19 JSX auto-escaping on `msg.content` and `otelSpans` in `WarRoomMessagesPage.tsx` (no `dangerouslySetInnerHTML`); safe recursive-descent AST parser in `ReactiveSpreadsheetEngine.ts` (no `eval()`). | Strict `DOMPurify` + Markdown AST allowlist if rich formatting is enabled, URI scheme validation (`https:` only), and prompt-injection guardrails on `@AetherBot` tool invocations. |
| **Auditability** | PostgreSQL `audit_immutable_log` table with `prev_hash_sha256` and `entry_hash_sha256` (`001_init_timescale.sql`). | Append-only DB role (`REVOKE UPDATE, DELETE`) + periodic Merkle root anchoring to WORM object storage. |

---

## 2. RBAC Matrix: 6 Roles × 10 Modules

The 10 workspace modules are canonically typed as `WorkspaceModuleId` in `packages/shared-types/src/index.ts`.

### 2.1 Role Definitions
1. **`PLATFORM_ADMIN`** — Platform Security & Infrastructure Administrator (full IAM, connector credentials, and emergency override).
2. **`THERMAL_SRE`** — Thermal & AI-Cluster Site Reliability Engineer (CFD Twin simulation, DCGM/Redfish mitigation, incident command, War-Room `@AetherBot`).
3. **`FACILITIES_BMS_ENG`** — Facilities & Liquid Cooling Mechanical Engineer (CDU GB200 dew-point PID, CRAC BACnet/IP curves, ASHRAE TC 9.9 compliance).
4. **`FINOPS_LEAD`** — Cloud/Cluster FinOps & Sustainability Lead (FOCUS 1.1 budgets, ISO 21031 SCI targets, automation switches).
5. **`CAB_APPROVER`** — Change Advisory Board / Release Governance Officer (Change Request approval/rejection & Argo Rollouts gate sign-off).
6. **`EXECUTIVE_AUDITOR`** — Read-Only Executive & Compliance Auditor (KPIs, immutable ledger, saved snapshots, non-mutating inspection).

### 2.2 Permission Legend
- **`-`** : No access (navigation hidden; API returns `403 Forbidden`)
- **`R`** : Read-only view & export of non-sensitive telemetry
- **`RW`** : Read + create/edit simulations, tasks, messages, or budget configurations
- **`ACT`** : Execute physical/infra control actions (Redfish PATCH, BACnet/Modbus setpoints, FinOps CFD-coupled switches, `@AetherBot` tool calls)
- **`APPROVE`** : Approve/Decline Change Requests & override/sign-off Argo Canary Gates
- **`ADMIN`** : Full administrative control (connector secrets, RBAC policies, system-wide overrides)

### 2.3 Canonical 6 × 10 Access Control Matrix

| Module (`WorkspaceModuleId`) | `PLATFORM_ADMIN` | `THERMAL_SRE` | `FACILITIES_BMS_ENG` | `FINOPS_LEAD` | `CAB_APPROVER` | `EXECUTIVE_AUDITOR` | Protected Mutating Operations |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **01. `overview`** (`CommandOverviewPage`) | `ADMIN` | `R` | `R` | `R` | `R` | `R` | Read-only KPI & cluster health aggregation |
| **02. `cfd-studio`** (`CFDStudioPage`) | `ADMIN` | `ACT` | `ACT` | `R` | `R` | `R` | `paintCell`, `updatePhysics`, `updateVelocityCell`, `POST /api/v1/cfd/solve-batch`, CDU params |
| **03. `analytics`** (`ClusterAnalyticsPage`) | `ADMIN` | `ACT` | `R` | `R` | `R` | `R` | DCGM throttle inspection, Redfish OOB power cap dispatch |
| **04. `finops`** (`FinOpsAtelierPage`) | `ADMIN` | `R` | `R` | `ACT` | `R` | `R` | `toggleFinOpsRule` (CFD-coupled), `setMonthlyBudgetCap`, `addMoneyToGoal` |
| **05. `moderation`** (`ChangeModerationPage`) | `ADMIN` | `RW` | `RW` | `R` | `APPROVE` | `R` | `decideChangeRequest`, `approveAllSafeCRs`, `POST /api/v1/sre/canary-gate` |
| **06. `tasks`** (`IncidentTasksPage`) | `ADMIN` | `RW` | `RW` | `RW` | `R` | `R` | `addTask`, `moveTaskBucket` (Kanban P0–P3 remediation) |
| **07. `messages`** (`WarRoomMessagesPage`) | `ADMIN` | `ACT` | `ACT` | `RW` | `RW` | `R` | `sendWarRoomMessage`, `@AetherBot` slash commands (`/simulate-rack`, `/snapshot`) |
| **08. `saved`** (`SavedSnapshotsPage`) | `ADMIN` | `RW` | `RW` | `RW` | `R` | `R` | `saveCurrentCfdSnapshot`, artifact diff & audio playback |
| **09. `activity`** (`ActivityLedgerPage`) | `ADMIN` | `R` | `R` | `R` | `R` | `R` | Immutable SHA-256 hash-chained `audit_immutable_log` (append-only) |
| **10. `announcements`** (`AnnouncementsConnectorsPage`) | `ADMIN` | `RW` | `ACT` | `R` | `R` | `R` | `addAnnouncement`, `acknowledgeAnnouncement`, `toggleConnector` (DCGM/Redfish/Modbus/BACnet) |

> **Separation of Duties (SoD) Rule:** A user submitting a Change Request (`authorName` in `ChangeModerationRequest`) cannot exercise `APPROVE` on their own `cr_code` even if they hold both `THERMAL_SRE` and `CAB_APPROVER` roles; additionally, any CR with `canaryGateStatus === 'BLOCK_ROLLBACK'` (`riskScore >= 70` or `dewPointMarginC < 2.5°C`) requires dual-signature (`CAB_APPROVER` + `FACILITIES_BMS_ENG`) or remains hard-blocked by `/api/v1/sre/canary-gate`.

---

## 3. OIDC / JWT RS256 Authentication & Authorization Flow

In Enterprise mode, Nginx terminates TLS and forwards bearer tokens to FastAPI (`apps/api`), which verifies **asymmetric RS256 JWTs** against the enterprise Identity Provider (IdP) JWKS endpoint without storing symmetric shared secrets on application nodes.

```mermaid
sequenceDiagram
    autonumber
    participant Browser as "SPA (apps/web)"
    participant IdP as "Enterprise OIDC IdP"
    participant Nginx as "Nginx Reverse Proxy"
    participant API as "FastAPI (apps/api)"
    participant Audit as "TimescaleDB audit_immutable_log"

    Browser->>IdP: "Authorization Code + PKCE (S256)"
    IdP-->>Browser: "ID Token + RS256 Access Token (roles, dc_scope)"
    Browser->>Nginx: "POST /api/v1/sre/canary-gate + Bearer JWT"
    Nginx->>API: "Proxy with X-Real-IP + Host"
    API->>IdP: "Fetch / Cache JWKS Public Keys (kid lookup)"
    API->>API: "Verify RS256 Signature, exp, nbf, iss, aud & RBAC Role"
    alt "Valid JWT & Role Permitted"
        API->>Audit: "Append SHA-256 Chained Audit Record"
        API-->>Browser: "200 OK (Canary Result)"
    else "Invalid Signature / Expired / Missing Role"
        API-->>Browser: "401 Unauthorized or 403 Forbidden"
    end
```

### JWT Claim Contract & Verification Rules
- **Algorithm Enforcement:** Strictly `alg: "RS256"` (reject `alg: "none"`, `HS256` key-confusion attacks, and unpinned `jku`/`x5u` headers).
- **Mandatory Claims:** `iss` (exact IdP issuer URI), `aud` (`"aetherflow-api"`), `sub` (immutable operator UUID), `exp` (short-lived $\le 15\,\text{min}$ access token), `iat`, `jti` (checked against Redis 7 revocation list for critical actuator sessions), `roles: string[]` (mapped to the 6 RBAC roles), and `datacenter_scopes: string[]` (e.g., `["dc-east-hall-b"]`).
- **WebSocket (`/ws/live`) Auth:** Authenticate during HTTP Upgrade (short-lived ticket exchanged via authenticated `POST` or `Sec-WebSocket-Protocol` bearer token) rather than query-string JWTs to prevent token leakage in access logs.
- **CORS Hardening:** Replace `allow_origins=["*"]` in `apps/api/app/main.py` with an explicit origin allowlist loaded from environment configuration (`AETHER_CORS_ORIGINS`).

---

## 4. Cross-Origin Isolation (`COOP` / `COEP`)

High-throughput client-side CFD kernels (`cfd-solver-wasm` multithreaded SIMD128 and WebGPU buffer mapping) require `SharedArrayBuffer` and high-resolution `performance.now()` timers, which browsers gate behind **`crossOriginIsolated === true`**.

Both the development server (`apps/web/vite.config.ts`, lines 18–27) and production Nginx container (`apps/web/nginx.conf`, lines 8–10) enforce:

```http
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
X-Content-Type-Options: nosniff
```

### Operational Implications
1. **External Subresources:** Under `COEP: require-corp`, external fonts or assets (such as Google Fonts in `apps/web/index.html`) must either return `Cross-Origin-Resource-Policy: cross-origin` / CORS headers or be self-hosted under `/assets/` in air-gapped Data Center deployments.
2. **Same-Origin Window Isolation:** `COOP: same-origin` isolates the AETHERFLOW browsing context group from cross-origin popups, mitigating Spectre-class side-channel leaks against shared CFD memory buffers (`Float64Array` / `SharedArrayBuffer`).
3. **Production Header Propagation:** Using `always` in Nginx (`add_header ... always;`) ensures isolation headers persist even on `4xx`/`5xx` API gateway responses.

---

## 5. War-Room Anti-XSS Sanitization & Formula Sandbox (`WarRoomMessagesPage` & `ReactiveSpreadsheetEngine`)

### 5.1 Current Rendering & Expression Safety
- **React JSX Text Interpolation (`WarRoomMessagesPage.tsx`):** All operator messages (`msg.content`), `@AetherBot` replies, attachment metadata (`msg.attachment.label`, `msg.attachment.meta`), and OpenTelemetry `gen_ai.*` span attributes (`Object.entries(sp.attributes)`) are rendered strictly as React text nodes without `dangerouslySetInnerHTML`, neutralizing raw `<script>`, `<img onerror=...>`, and SVG event-handler XSS vectors.
- **No `eval()` / `Function()` in Formula Bar (`ReactiveSpreadsheetEngine.ts`):** Custom spreadsheet expressions entered in `FormulaBarXRay` are tokenized with a strict regex and parsed by a pure recursive-descent AST (`parseExcelExpression`) supporting only arithmetic operators, cell references, and an explicit 6-function allowlist (`MAX`, `MIN`, `AVERAGE`, `SUM`, `ABS`, `EXP`).

### 5.2 Enterprise Hardening Pipeline for Rich War-Room Content & `@AetherBot`
When extending the War-Room to render rich Markdown, user-uploaded runbooks, or live LLM/telemetry outputs from external connectors (`DCGM`, `Redfish`, `Modbus`):

```mermaid
flowchart LR
    Input["Untrusted Input\nOperator Chat / @AetherBot / OTel Span"] --> Norm["1. Normalize & Bound\nUTF-8 NFC + Max Length 4096"]
    Norm --> Parse["2. Safe AST / Markdown Parse\nRaw HTML Disabled (html: false)"]
    Parse --> Sanitize["3. DOMPurify Strict Allowlist\nNo script/iframe/svg/style/on*"]
    Sanitize --> UriCheck["4. URI & Attachment Policy\nOnly https: or validated presetId"]
    UriCheck --> SlashGuard["5. @AetherBot Slash RBAC Gate\n/simulate-rack & /snapshot require ACT/RW"]
    SlashGuard --> Render["Safe React Render + CSP Nonce"]
```

1. **Markdown & HTML Sanitization:** Parse Markdown with raw HTML disabled (`html: false`) and pass any generated markup through `DOMPurify.sanitize(html, { ALLOWED_TAGS: ['p','code','pre','strong','em','ul','li','a'], ALLOWED_ATTR: ['href'], ALLOW_DATA_ATTR: false })`.
2. **Protocol & Attachment Validation:** Reject `javascript:`, `data:`, and `vbscript:` URIs in links or `RUNBOOK_PDF` attachments; validate `attachment.presetId` against the closed `CFDPresetId` union (`l-shape-conduction`, `cavity-double-slip`, `bluff-square-body`, `dc-hall-b-live`).
3. **Slash Command Authorization & Prompt-Injection Guard:** Before `@AetherBot` executes state-mutating commands (`/simulate-rack`, `/inspect`, `/snapshot` in `useOpsStore.ts`), verify caller RBAC role (`THERMAL_SRE` or `FACILITIES_BMS_ENG`) and treat external telemetry strings (e.g., Kubernetes pod labels, BMS alert bodies, Redfish strings) strictly as data—never as executable slash commands or unescaped HTML.
4. **OTel GenAI Trace Redaction:** Strip bearer tokens, BMC credentials, and PII from `gen_ai.*` span attributes before persistence or UI inspection in `WarRoomMessagesPage`.
