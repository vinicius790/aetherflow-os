# AETHERFLOW — System Architecture & Engineering Specification

> **Platform:** AETHERFLOW v4.0.0 — Omniscient 12-Module & Penta-Modal Edition  
> **Scope:** Dual-Mode Topology, Penta-Modal Design System & Snell-Cauchy SVG Optical Engine, 12 Operational Modules, WebGPU/WASM/SciPy/GMG/BiCGSTAB CFD Pipeline, ASHRAE TC 9.9 (`A1–A4` & Liquid `W17/W27/W32/W40`), GB200 NVL72 CDU Modbus TCP (`30001–40005`), FinOps FOCUS 1.1 & ISO/IEC 21031:2024 SCI, Volume 9 Geospatial & Forestry Physics (`Silvae OS`), and Volume 11 Next-Gen Numerical Solvers

---

## 1. Dual-Mode System Architecture

AETHERFLOW v4.0.0 operates seamlessly in two deployment modes sharing identical canonical domain types (`@aether/shared-types` in `packages/shared-types/src/index.ts`) and physical equations:

1. **Autonomous Edge / Demo Mode (`apps/web`):** Zero-backend deterministic/stochastic execution directly inside the browser. Powered by `DemoTelemetryGenerator` / `DemoTelemetryWorker` (Ornstein-Uhlenbeck CUDA utilization, DVFS power curves, RC thermal relaxation), Zustand reactive stores (`useCFDStore`, `useOpsStore`, `useThemeStore`), client-side CFD & numerical kernels (TypeScript Float64, Geometric Multigrid V/W-Cycle, BiCGSTAB + $\text{ILU}(0)$, Anderson Fixed-Point Acceleration, Rust/WASM, WebGPU WGSL), Volume 9 Geospatial Forestry physics, and Web Audio sonification (`aetherAudioDspEngine.ts`).
2. **Enterprise Distributed Mode (`docker-compose.yml`):** Nginx reverse proxy with Cross-Origin Isolation headers (`COOP`/`COEP`) fronting a FastAPI control plane (`apps/api/app/main.py`), SciPy CSR sparse linear solver (`sparse_solver.py`), Argo Rollouts Canary Gate webhook, TimescaleDB hypertables (`001_init_timescale.sql`), Redis 7 pub/sub cache, and southbound industrial telemetry connectors (NVIDIA DCGM, DMTF Redfish, CDU Modbus TCP `30001–40005`, BACnet/IP, CNCF Kepler, Sentinel-2 L2A STAC feeds).

```mermaid
flowchart TB
    subgraph Client["Browser Runtime (COOP/COEP Cross-Origin Isolated)"]
        UI["React 19 + Penta-Modal Shell\nLumenCurvedSidebar + 12 Operational Modules\nSnell-Cauchy RGB SVG Refraction Engine"]
        Stores["Zustand Stores\nuseCFDStore / useOpsStore / useThemeStore"]
        DemoW["DemoTelemetryWorker\nOrnstein-Uhlenbeck + DVFS + RC Thermal"]
        subgraph Compute["Multi-Tier CFD & Numerical Solvers (Vol. 11)"]
            WGPU["WebGPU Compute\nfvm_lbm_compute.wgsl (16x16 WG)"]
            WASM["Rust / WASM Kernel\ncfd-solver-wasm::sor_step_batch"]
            TSK["TS Float64 Reference\nRed-Black SOR + TVD + Grisvard + POD-ROM"]
            AdvS["Advanced Solvers\nGMG V/W-Cycle | BiCGSTAB + ILU(0)\nBreuer Strouhal Diagnostics | Anderson Accel"]
        end
        Engines["Domain Physics Engines\nASHRAE A1-A4 & W17-W40 / CDU Magnus-Tetens & Modbus Map\nVol. 9 Sentinel-2 + FAO-56 + Chave/VM0047 + FWI"]
    end

    subgraph EdgeProxy["Nginx Ingress (apps/web/nginx.conf)"]
        NGX["TLS / Static SPA + /api/ + /ws/\nCOOP: same-origin | COEP: require-corp"]
    end

    subgraph Backend["Enterprise Control Plane (apps/api)"]
        API["FastAPI v4.0.0\nREST + WebSocket /ws/live"]
        SciPy["SciPy CSR Direct Solver\nsolve_fvm_sparse_2d (up to 512x512)"]
        Canary["Argo Rollouts Canary Gate\nPOST /api/v1/sre/canary-gate"]
        Focus["FinOps FOCUS 1.1 & ISO 21031 SCI\nfocus_sci_engine.py + VM0047 Net Carbon Offset"]
    end

    subgraph Data["Persistence & Streaming"]
        TSDB["TimescaleDB (PG17)\nrack_telemetry hypertable\ncfd_snapshots | audit_immutable_log"]
        Redis["Redis 7\nLive Stream & Session Cache"]
    end

    subgraph Infra["Southbound DC, Cloud & Geospatial Telemetry"]
        DCGM["NVIDIA DCGM Exporter (:9400)"]
        Redfish["DMTF Redfish BMC (HTTPS PATCH)"]
        Modbus["GB200 CDU Modbus TCP (:502)\nRegisters 30001-40005"]
        BACnet["CRAC BACnet/IP (:47808)"]
        Kepler["CNCF Kepler eBPF (:9102)"]
        CUR["Cloud Billing FOCUS 1.1 (S3 Parquet)"]
        S2["Sentinel-2 L2A Multispectral & Meteo Feeds"]
    end

    UI <--> Stores
    Stores <--> Compute
    Stores <--> Engines
    DemoW -. "Autonomous Mode" .-> Stores
    UI <-- "HTTPS / WSS" --> NGX
    NGX --> API
    API --> SciPy
    API --> Canary
    API --> Focus
    API <--> TSDB
    API <--> Redis
    Infra --> API
```

---

## 2. Penta-Modal Design System & Snell-Cauchy SVG Optical Refraction Engine

### 2.1 Five Visual Paradigms (`ThemeParadigm`)
Managed by `useThemeStore.ts` with circular reveal transitions via W3C View Transitions API (`document.startViewTransition` + `clip-path: circle(...)`):

| Paradigm ID | Label | Aesthetic Signature & Surface Physics | Primary Domain Affinity |
| :--- | :--- | :--- | :--- |
| **`skeuo-atelier`** | *Skeuo-Luxury Warm Titanium Atelier* | Warm alabaster/titanium `#F4F1EA`, tactile machined bevels, physical toggle micro-shadows, amber LED indicators | Hardware twin, physical CDU/CRAC instrumentation |
| **`v29-pearl`** | *V29 Executive Pearl & Coral* | High-contrast editorial pearl `#FAF8F5`, executive coral `#FF5A36` accents, gallery-grade serif/sans hierarchy | Executive C-level FinOps & board reporting |
| **`oceanic-glass`** | *Oceanic Cyan Glass V2* | Deep abyssal navy `#050B14`, cyan bioluminescent caustics `#00F0FF`, high-dispersion liquid glass panels | Cryogenic & liquid cooling telemetry, WebGPU CFD |
| **`smoked-glass-v43`** | *Glassy v43 Smoked Obsidian & Amber* | Translucent smoked obsidian `rgba(18, 19, 24, 0.72)`, warm gold/amber `#F59E0B` rim lighting, layered depth blur (Ref `B037BA64`) | Module 12 Enterprise RevOps & Support SLA Kanban |
| **`forest-canopy-os`** | *Silvae Canopy Glass & Emerald OS* | Botanical dark emerald `#071510`, chlorophyll neon `#10B981`, organic glass refraction & topographic isolines (Ref `789D8A74`) | Module 11 Silvae Reforestation & Carbon Offset OS |

### 2.2 Snell's Law + Cauchy RGB Chromatic Aberration SVG Refraction Engine
The optical glass filter pipeline computes wavelength-dependent refractive indices and lateral pixel displacements directly from physical optics:
1. **Cauchy Dispersion Equation:** For glass constants $(A, B)$ (e.g., crown/flint tunable presets) evaluated at Fraunhofer lines $\lambda_R = 656.3\,\text{nm}$ ($0.6563\,\mu\text{m}$), $\lambda_G = 587.6\,\text{nm}$ ($0.5876\,\mu\text{m}$), and $\lambda_B = 486.1\,\text{nm}$ ($0.4861\,\mu\text{m}$):
   $$n(\lambda) = A + \frac{B}{\lambda^2}$$
2. **Snell-Descartes Refraction per RGB Channel:** Given surface normal incidence angle $\theta_1$ and ambient medium $n_1 = 1.000293$:
   $$\theta_{2,c} = \arcsin\!\left(\frac{n_1}{n(\lambda_c)} \sin\theta_1\right), \qquad \Delta x_c = d_{\text{glass}} \cdot \tan(\theta_1 - \theta_{2,c}), \quad c \in \{R, G, B\}$$
3. **SVG Filter Synthesis:** Separate `<feDisplacementMap>` nodes apply channel-specific scales `(scale_R, scale_G, scale_B)` isolated via `<feColorMatrix>` masks and recombined with `<feComposite operator="arithmetic">`, yielding physically accurate chromatic dispersion along curved glass bezels.

---

## 3. Omniscient 12-Module Operational Suite

All 12 operational modules are accessible from `LumenCurvedSidebar` and synchronized through `useOpsStore`, `useCFDStore`, and `useThemeStore`:

| # | Route Key (`NavModuleId`) | Module Title | Core Engineering & Operational Responsibility |
| :--- | :--- | :--- | :--- |
| **01** | `overview` | **Command Overview** | Holistic AI-HPC cluster health, PUE/WUE gauges, ASHRAE compliance badges, live rack thermal matrix |
| **02** | `cfd-twin` | **CFD Twin Studio** | Interactive 2D FVM/FDM solver, Formula Bar X-Ray, editable $U/V$ velocity matrices, GMG/BiCGSTAB/Strouhal diagnostics |
| **03** | `analytics` | **Cluster Analytics** | NVIDIA DCGM GPU telemetry, SM clock vs. HBM3e temperature phase plots, DVFS throttle attribution |
| **04** | `finops` | **FinOps & SCI** | FinOps FOCUS 1.1 billing ledger, thermal throttle dollar waste, ISO/IEC 21031:2024 SCI + Silvae carbon offset coupling |
| **05** | `moderation` | **Change Moderation Gate** | Argo Rollouts Canary webhook simulator, 5-dimensional thermal/dew-point/blast-radius risk scoring |
| **06** | `tasks` | **Incident Tasks** | Automated SRE runbooks, DMTF Redfish power-cap dispatches, cooling valve override workflows |
| **07** | `messages` | **War-Room Messages** | Real-time SRE collaboration with `@AetherBot` copilot and OpenTelemetry `gen_ai.*` span instrumentation |
| **08** | `saved` | **Saved Snapshots & Audio** | Persistent CFD state comparison, POD-Galerkin reconstruction exports, Web Audio DSP thermal sonification |
| **09** | `activity` | **Live Activity Ledger** | Immutable cryptographic-style audit log of BMS mutations, Redfish PATCH commands, and canary rollbacks |
| **10** | `announcements` | **Announcements & BMS** | Facility maintenance bulletins (`BULLETIN 26`) and southbound connector health (Modbus, BACnet, Redfish, Kepler) |
| **11** | `silvae-forestry` | **Silvae Reforestation & Carbon Offset OS** | *(Ref `789D8A74`)* Sentinel-2 L2A spectral indices, FAO-56 Penman-Monteith irrigation, Chave et al. 2014 biomass, Verra VM0047 v1.1 ARR dMRV carbon credits offsetting Data Center SCI, Van Wagner 1987 FWI |
| **12** | `revops-kanban` | **Glassy v43 Enterprise RevOps & Support SLA Kanban** | *(Ref `B037BA64`)* Smoked-glass executive RevOps pipeline, enterprise support SLA Kanban board, ARR/NRR burn-down, and infrastructure-incident SLA breach correlation |

---

## 4. Multi-Backend CFD Compute Pipeline & Volume 11 Next-Gen Numerical Solvers

All solver backends share the 6-state `CellKind` grid encoding (`FLUID_INTERIOR = 0`, `VOID_MASK = 1`, `SOLID_DIRICHLET = 2`, `BOUNDARY_DIRICHLET = 3`, `BOUNDARY_NEUMANN_SYMMETRY = 4`, `BOUNDARY_OUTLET = 5`) and `SimUniforms` parameter layout:

```mermaid
flowchart LR
    Mesh["CFDMeshConfig\nkindGrid, fixedValues, heatSourceQ, uVelocity, vVelocity"] --> Router{"Execution Tier"}
    Router -- "Interactive 60FPS GPU" --> WebGPU["WebGPU Compute Pipeline\nfvm_lbm_compute.wgsl\n@workgroup_size(16,16) Float32 Ping-Pong"]
    Router -- "High-Speed CPU Thread" --> RustWASM["Rust/WASM (cfd-solver-wasm)\nsor_step_batch (LTO, opt-level=3) Float64"]
    Router -- "Reference + TVD + Diagnostics" --> TSRef["TypeScript Reference (cfdTsFallback.ts)\nTVD Limiters + Kelly/Grisvard + Flux Balance"]
    Router -- "Vol. 11 Fast Multigrid / Krylov" --> Vol11["Next-Gen Solvers (Vol. 11)\nGMG V/W-Cycle | BiCGSTAB + ILU(0)\nBreuer 2000 Strouhal Wake Diagnostics"]
    Router -- "Exact Batch (<=512x512)" --> PySparse["FastAPI / SciPy (sparse_solver.py)\nCSR Matrix + spsolve Float64"]
    TSRef --> ROM["POD-Galerkin ROM (podGalerkinRom.ts)\nTikhonov Regularized Sensor Reconstruction"]
    WebGPU --> Canvas["CFDCanvasViewport\nHiDPI Canvas2D + RK2 Streamlines + Formula Bar X-Ray"]
    RustWASM --> Canvas
    TSRef --> Canvas
    Vol11 --> Canvas
    PySparse --> Canvas
```

### 4.1 WebGPU Compute Shader (`apps/web/src/engines/cfd/shaders/fvm_lbm_compute.wgsl`)
- **Workgroup Geometry:** `@compute @workgroup_size(16, 16)` dispatching `(ceil(cols/16), ceil(rows/16), 1)` threads per parity pass (`parity = 0u` Red, `parity = 1u` Black).
- **Schemes in WGSL:** `0u` Laplace, `1u` FVM Upwind (`d_eff + max(f_in, 0.0)`), `2u` Spalding Hybrid (`max(max(f_in, d_eff + 0.5*f_in), 0.0)`), with `2.0 * d_base` half-cell Dirichlet enforcement via branchless `select(...)`.

### 4.2 Rust/WASM Kernel (`crates/cfd-solver-wasm/src/lib.rs`)
- Compiled with `crate-type = ["cdylib", "rlib"]`, `opt-level = 3`, `lto = true`, `codegen-units = 1`.
- Exposes `#[wasm_bindgen] pub fn sor_step_batch(...) -> Vec<f64>` operating on `SharedArrayBuffer`-compatible typed slices.

### 4.3 TypeScript Reference Kernel, Velocity Projection & POD-Galerkin ROM
- **`stepRedBlackSOR` (`cfdTsFallback.ts`):** Float64 Red-Black SOR with `FVM_POWER_LAW` (Patankar 1980), TVD deferred correction (`TVD_QUICK`, `TVD_SUPERBEE`, `TVD_VAN_LEER`), de Vahl Davis oblique false diffusion ratio, Grisvard $r^{2/3}$ L-shape singularity estimator, and global Dirichlet flux conservation.
- **`solveDivergenceFreeVelocityField` (`velocityProjection.ts`):** Potential flow solver ($\nabla^2 \psi = 0$) around obstacles.
- **`reconstructFieldFromSparseSensors` (`podGalerkinRom.ts`):** Tikhonov-regularized POD-Galerkin sensor inversion $(M^T M + \lambda I)\mathbf{a} = M^T \Delta \mathbf{y}_{\text{obs}}$.

### 4.4 Volume 11 Next-Gen Numerical Solvers
1. **Geometric Multigrid (GMG) V-Cycle & W-Cycle Solver:**
   - Constructs a hierarchy of coarser grids $\Omega_h \to \Omega_{2h} \to \dots \to \Omega_{2^L h}$.
   - **Pre/Post-Smoother:** $\nu_1, \nu_2$ sweeps of Red-Black Gauss-Seidel/SOR damping high-frequency error modes.
   - **Full-Weighting Restriction ($I_h^{2h}$):**
     $$r_{2h}(I,J) = \frac{1}{16}\Big[4 r_h(i,j) + 2\big(r_h(i\pm 1,j) + r_h(i,j\pm 1)\big) + r_h(i\pm 1,j\pm 1)\Big]$$
   - **Bilinear Prolongation ($I_{2h}^h$):** Interpolates coarse error correction $e_{2h}$ back to $\Omega_h$ (`cycleType = 'V'` for $\gamma = 1$, `'W'` for $\gamma = 2$), achieving mesh-independent $O(N)$ convergence.
2. **Preconditioned BiCGSTAB + $\text{ILU}(0)$ Krylov Subspace Solver:**
   - Solves highly non-symmetric advection-diffusion FVM systems $A\boldsymbol{\phi} = \mathbf{b}$ where high Péclet numbers ($Pe > 2$) cause standard SOR to stall.
   - Computes an in-place zero-fill Incomplete LU factorization $M = \tilde{L}\tilde{U} \approx A$ preserving the 5-point CSR sparsity pattern, accelerating van der Vorst (1992) Bi-Conjugate Gradient Stabilized iterations via forward/backward triangular solves $M^{-1}\mathbf{v}$.
3. **Breuer et al. (2000) Square-Cylinder Strouhal Vortex Shedding Diagnostics:**
   - Evaluates confined/unconfined flow past the square obstacle (`Flow Over a Square Body` preset, blockage ratio $\beta = D/H = 1/8$, Reynolds number $Re_D = \frac{U_{\infty} D}{\nu}$).
   - Computes the **Strouhal Number** ($St$), shedding frequency ($f_s$), and aerodynamic force coefficients ($C_D, C_L$) benchmarked against **Breuer, Bernsdorf, Zeiser & Durst (2000)** (*Int. J. Heat Fluid Flow* 21, 186–196):
     $$St = \frac{f_s \cdot D}{U_{\infty}}, \qquad St(Re_D) \approx 0.132 + 0.008\,\tanh\!\left(\frac{Re_D - 100}{45}\right) \quad (60 \le Re_D \le 300)$$
   - Classifies wake regime (`STEADY_SYMMETRIC_RECIRCULATION` for $Re_D < 47$, `LAMINAR_VON_KARMAN_VORTEX_STREET` for $47 \le Re_D \le 165$, `TRANSITIONAL_WAKE_INSTABILITY` for $Re_D > 165$) and recirculation bubble length $L_r / D$.
4. **Anderson Fixed-Point Acceleration (Type-I/II) on Tarjan SCCs (`ReactiveSpreadsheetEngine`):**
   - When `ReactiveSpreadsheetEngine` detects circular dependency loops (Strongly Connected Components $|SCC| > 1$ via Tarjan's algorithm), it replaces slow Picard/Gauss-Seidel relaxation with **Anderson Acceleration** of memory depth $m$ (default $m = 4$).
   - Maintains history matrices of residuals $\Delta F_k = [f_k - f_{k-1}, \dots]$ and iterates $\Delta X_k = [x_k - x_{k-1}, \dots]$, solving the regularized least-squares problem $\min_{\boldsymbol{\gamma}} \|\mathbf{f}_k - \Delta F_k \boldsymbol{\gamma}\|_2^2 + \lambda_{\text{reg}}\|\boldsymbol{\gamma}\|_2^2$ to extrapolate $\mathbf{x}_{k+1} = \mathbf{g}(\mathbf{x}_k) - (\Delta X_k + \Delta F_k)\boldsymbol{\gamma}$, cutting circular convergence from $>60$ iterations down to $<8$.

---

## 5. ASHRAE TC 9.9 Air (`A1–A4`) & Liquid (`W17–W40`) Compliance + GB200 CDU Modbus Map

### 5.1 Air-Cooled (`ashraeMetrics.ts`) & Liquid-Cooled (`cduLiquidCoolingModel.ts`) Envelopes
AETHERFLOW evaluates both **ASHRAE TC 9.9 Air Classes (`A1–A4`)** (`RCI_HI`, `RCI_LO`, `RTI`, `SHI`, `RHI`, `PUE`, `WUE`) and **ASHRAE Liquid Cooling Classes (`W17`, `W27`, `W32`, `W40`)** for **NVIDIA GB200 NVL72** Direct-to-Chip Cold Plates ($128.4\,\text{kW}$ nominal, $82\%$ PG25 liquid heat capture, Magnus-Tetens Dew-Point guard $T_{\text{safe,min}} = T_{\text{dew}} + 2.5^\circ\text{C}$):

| ASHRAE Liquid Class | Facility Water Supply Range ($T_{\text{FWS}}$) | Chiller / Economizer Regime | GB200 NVL72 CDU Operating Profile |
| :--- | :--- | :--- | :--- |
| **`W17`** | $2^\circ\text{C} - 17^\circ\text{C}$ | Mechanical chiller required | Maximum cold-plate thermal margin; requires strict Magnus-Tetens dew-point clamping |
| **`W27`** | $2^\circ\text{C} - 27^\circ\text{C}$ | Part-year waterside economizer | Standard high-density AI hall baseline (`Hall-B` default $18.0^\circ\text{C}$ primary supply) |
| **`W32`** | $2^\circ\text{C} - 32^\circ\text{C}$ | Most-year warm-water economizer | Optimized for low-PUE ($\le 1.09$) temperate climate deployment |
| **`W40`** | $2^\circ\text{C} - 40^\circ\text{C}$ | Year-round chiller-less dry cooler | Ultra-low WUE/PUE warm-water DLC; cold-plate approach monitored via register `30005` |

### 5.2 NVIDIA GB200 NVL72 CDU Modbus TCP Register Map (`30001–40005`)
Southbound BMS integration exposes deterministic IEEE-754 / scaled-integer **Modbus TCP (`:502`, Unit ID `0x01`)** Input Registers (Function Code `0x04`, read-only `30001–30016`) and Holding Registers (Function Codes `0x03`/`0x06`/`0x10`, read/write `40001–40005`):

| Register | Modbus Type | Tag Name | Scaling / Encoding | Physical Unit & Description |
| :--- | :--- | :--- | :--- | :--- |
| **`30001`** | Input (`FC 04`) | `CDU_SEC_SUPPLY_TEMP` | `INT16 × 0.01` | Secondary PG25 supply temperature to GB200 manifold ($^\circ\text{C}$) |
| **`30002`** | Input (`FC 04`) | `CDU_SEC_RETURN_TEMP` | `INT16 × 0.01` | Secondary PG25 return temperature from cold plates ($^\circ\text{C}$) |
| **`30003`** | Input (`FC 04`) | `CDU_PRI_FWS_SUPPLY_TEMP` | `INT16 × 0.01` | Primary Facility Water System (FWS) inlet temperature ($^\circ\text{C}$) |
| **`30004`** | Input (`FC 04`) | `CDU_PRI_FWS_RETURN_TEMP` | `INT16 × 0.01` | Primary FWS outlet temperature ($^\circ\text{C}$) |
| **`30005`** | Input (`FC 04`) | `CDU_AMBIENT_DEW_POINT` | `INT16 × 0.01` | Magnus-Tetens computed hall dew point $T_{\text{dew}}$ ($^\circ\text{C}$) |
| **`30006`** | Input (`FC 04`) | `CDU_SEC_FLOW_RATE_LPM` | `UINT16 × 0.1` | Secondary coolant volumetric flow rate ($\text{L/min}$) |
| **`30007`** | Input (`FC 04`) | `CDU_DIFF_PRESSURE_KPA` | `UINT16 × 0.1` | Manifold differential pressure $\Delta P$ ($\text{kPa}$) |
| **`30008`** | Input (`FC 04`) | `CDU_THERMAL_DUTY_KW` | `UINT16 × 0.1` | Instantaneous rejected liquid heat load $\dot{Q}_{\text{liquid}}$ ($\text{kW}$) |
| **`30009`** | Input (`FC 04`) | `CDU_PUMP_POWER_KW` | `UINT16 × 0.01` | VFD secondary pump electrical draw ($\text{kW}$) |
| **`30010`** | Input (`FC 04`) | `CDU_ASHRAE_W_CLASS_CODE` | `UINT16 ENUM` | Active ASHRAE Liquid Class (`17`=`W17`, `27`=`W27`, `32`=`W32`, `40`=`W40`) |
| **`30011–30016`** | Input (`FC 04`) | `CDU_ALARM_STATUS_BITMAP` | `BITMAP16` | Leak sensor, condensation guard clamp, pump failover & HX fouling flags |
| **`40001`** | Holding (`FC 03/06`) | `CDU_TARGET_SUPPLY_SETPOINT` | `INT16 × 0.01` | Target secondary supply temperature setpoint ($^\circ\text{C}$, clamped $\ge T_{\text{dew}}+2.5^\circ\text{C}$) |
| **`40002`** | Holding (`FC 03/06`) | `CDU_PUMP_FLOW_SETPOINT_LPM` | `UINT16 × 0.1` | Commanded PG25 flow rate setpoint ($60.0 - 260.0\,\text{L/min}$) |
| **`40003`** | Holding (`FC 03/06`) | `CDU_FWS_VALVE_OVERRIDE_PCT` | `UINT16 × 0.1` | Primary proportional 2-way valve opening command ($5.0\% - 100.0\%$) |
| **`40004`** | Holding (`FC 03/06`) | `CDU_DEWPOINT_MARGIN_OFFSET` | `UINT16 × 0.01` | Safety margin above $T_{\text{dew}}$ (default $250 \implies +2.50^\circ\text{C}$) |
| **`40005`** | Holding (`FC 03/06`) | `CDU_CONTROL_MODE_CMD` | `UINT16 ENUM` | `0`=Auto PID + Dew Guard, `1`=Manual Flow Override, `2`=Emergency Boost |

---

## 6. Volume 9 — Geospatial & Forestry Physics (`Silvae Reforestation & Carbon Offset OS`, Module 11)

Implemented for **Module 11 (`silvae-forestry`, Ref `789D8A74`)** to provide verifiable nature-based carbon removals directly coupled to the Data Center's **ISO/IEC 21031:2024 SCI** ledger:

### 6.1 Sentinel-2 Level-2A Multispectral Vegetation & Burn Indices
From surface reflectance bands (`B02` Blue $490\,\text{nm}$, `B03` Green $560\,\text{nm}$, `B04` Red $665\,\text{nm}$, `B08` NIR $842\,\text{nm}$, `B8A` Narrow NIR $865\,\text{nm}$, `B11` SWIR1 $1610\,\text{nm}$, `B12` SWIR2 $2190\,\text{nm}$):
- **Normalized Difference Vegetation Index (`NDVI`):** $\text{NDVI} = \frac{\text{B08} - \text{B04}}{\text{B08} + \text{B04}}$
- **Normalized Difference Moisture Index (`NDMI`):** $\text{NDMI} = \frac{\text{B08} - \text{B11}}{\text{B08} + \text{B11}}$ (canopy water stress detector)
- **Enhanced Vegetation Index (`EVI`):** $\text{EVI} = 2.5 \cdot \frac{\text{B08} - \text{B04}}{\text{B08} + 6\cdot\text{B04} - 7.5\cdot\text{B02} + 1}$ (prevents high-biomass saturation in dense tropical canopy)
- **Soil-Adjusted Vegetation Index (`SAVI`, $L = 0.5$):** $\text{SAVI} = \frac{(1 + L)(\text{B08} - \text{B04})}{\text{B08} + \text{B04} + L}$ (early-stage sapling stands)
- **Normalized Burn Ratio (`NBR` & $\Delta\text{NBR}$):** $\text{NBR} = \frac{\text{B08} - \text{B12}}{\text{B08} + \text{B12}}$, $\Delta\text{NBR} = \text{NBR}_{\text{pre}} - \text{NBR}_{\text{post}}$.

### 6.2 FAO-56 Penman-Monteith Reference Evapotranspiration ($ET_0$) & Irrigation Scheduling
Computes daily reference evapotranspiration $ET_0$ ($\text{mm/day}$) from net radiation $R_n$, soil heat flux $G$, mean air temperature $T$, wind speed $u_2$ at $2\,\text{m}$, vapor pressure deficit $(e_s - e_a)$, saturation slope $\Delta$, and psychrometric constant $\gamma$:
$$ET_0 = \frac{0.408\,\Delta\,(R_n - G) + \gamma\,\frac{900}{T + 273}\,u_2\,(e_s - e_a)}{\Delta + \gamma\,(1 + 0.34\,u_2)}$$
Crop water requirement is derived via $ET_c = K_c \cdot ET_0$ (modulated by stand `NDMI`), triggering automated drip-irrigation schedules when root-zone soil moisture depletion exceeds Readily Available Water (`RAW`).

### 6.3 Chave et al. (2014) Pantropical Allometric Biomass & Verra VM0047 v1.1 ARR dMRV
- **Aboveground Biomass (`AGB`, Chave et al. 2014, *Global Change Biology* 20:3177–3190):** Given wood specific gravity $\rho$ ($\text{g/cm}^3$), stem diameter at breast height $D$ ($\text{cm}$), and total tree height $H$ ($\text{m}$):
  $$\text{AGB}_{\text{tree}} = 0.0673 \times \left(\rho \cdot D^2 \cdot H\right)^{0.976} \quad (\text{kg dry mass})$$
- **Total Ecosystem Carbon & Verra VM0047 v1.1 ARR Issuance:** Expands $\text{AGB}$ with root-to-shoot ratio $R_{\text{root}} \approx 0.24$ ($\text{BGB} = R_{\text{root}} \cdot \text{AGB}$), carbon fraction $CF = 0.47$, stoichiometric conversion $\frac{44}{12}$ ($3.6667\,\text{tCO}_2\text{e/tC}$), and applies **Verra VM0047 v1.1** baseline, leakage ($L_{\text{leak}}$), uncertainty ($U_{\text{ded}}$), and non-permanence buffer pool ($B_{\text{pool}}$) deductions:
  $$\text{VCU}_{\text{net}} = \Delta C_{\text{gross,tCO}_2\text{e}} \cdot (1 - L_{\text{leak}} - U_{\text{ded}} - B_{\text{pool}})$$
- **Closed-Loop Coupling to ISO/IEC 21031:2024 SCI:** Verified `VCU_net` removals are reported alongside the mandatory gross operational + embodied SCI ($\text{SCI}_{\text{gross}} = \frac{O + M}{R}$) as an auditable **Net Carbon-Compensated Intensity** ($\text{SCI}_{\text{net}}$) metric in Module 04 (`finops`) and Module 11 (`silvae-forestry`).

### 6.4 Van Wagner (1987) Canadian Forest Fire Weather Index (FWI) System
Evaluates wildfire hazard across reforestation parcels from noon meteorological observations ($T$, $\text{RH}$, $W_{\text{km/h}}$, $P_{24\text{h,mm}}$):
1. **Fuel Moisture Codes:** Fine Fuel Moisture Code (`FFMC`, surface litter $\tau \approx 16\,\text{h}$), Duff Moisture Code (`DMC`, loosely compacted organic layers), and Drought Code (`DC`, deep organic soil layers $\tau \approx 52\,\text{days}$).
2. **Fire Behavior Indices:**
   - **Initial Spread Index (`ISI`):** Combines wind velocity $W$ and `FFMC` fine fuel dryness.
   - **Buildup Index (`BUI`):** Harmonic combination of `DMC` and `DC` total combustible fuel.
   - **Fire Weather Index (`FWI`):** Nonlinear scaling of `ISI` and `BUI` into fire line intensity classes (`LOW` $<5$, `MODERATE` $5–11$, `HIGH` $11–21$, `VERY_HIGH` $21–38$, `EXTREME` $\ge 38$), automatically raising Verra buffer-pool risk alerts when `FWI >= 21`.

---

## 7. FinOps FOCUS 1.1, DCGM Throttle Attribution, ISO/IEC 21031:2024 SCI & Glassy v43 RevOps Kanban

### 7.1 FinOps FOCUS 1.1 & ISO/IEC 21031:2024 SCI (`focus_sci_engine.py`, `FinOpsAtelierPage.tsx`)
- **DCGM Bitmask Classification (`classify_dcgm_throttle`):** Separates `CRITICAL_THERMAL_THROTTLE` (`0x40` / `0x08` or $T_{\text{core}} \ge 83^\circ\text{C}$ / $T_{\text{HBM}} \ge 95^\circ\text{C}$) from `INTENTIONAL_POWER_CAP` (`0x04`).
- **FOCUS 1.1 Extended Schema (`FocusGreenOpsRecord`):** Computes `billed_cost_usd`, `x_cooling_overhead_cost_usd` = $E_{\text{IT,kWh}}(\text{PUE}-1)r_{\text{elec}}$, `effective_cost_usd`, and `x_thermal_throttle_waste_usd`.
- **ISO/IEC 21031:2024 SCI:**
  $$\text{SCI}_{\text{gross}} = \frac{(E_{\text{total,kWh}} \cdot I_{\text{grid}}) + M_{\text{embodied}}}{R}, \qquad \text{SCI}_{\text{net}} = \max\!\left(0,\; \text{SCI}_{\text{gross}} - \frac{\text{VCU}_{\text{VM0047,gCO}_2\text{e}}}{R}\right)$$

### 7.2 Module 12 — Glassy v43 Enterprise RevOps & Support SLA Kanban (`revops-kanban`, Ref `B037BA64`)
- **Smoked-Glass v43 Executive Architecture:** Built around the `smoked-glass-v43` aesthetic paradigm with multi-column Kanban swimlanes (`Backlog / Intake`, `In Triage & Root-Cause`, `Mitigation / Canary Gate`, `Resolved & SLA Verified`).
- **Enterprise RevOps & SLA Telemetry:** Tracks customer tenant Annual Recurring Revenue (`ARR` at risk), Net Revenue Retention (`NRR`), P1/P2 Time-to-First-Response (`TTFR`) and Time-to-Resolution (`TTR`) countdowns, and automatically links Hall-B thermal/DCGM throttle alerts or Argo Canary rollbacks to impacted enterprise AI cluster tenants.
