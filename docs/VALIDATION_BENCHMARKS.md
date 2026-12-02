# AETHERFLOW — Scientific CFD Validation & Physical Benchmarks

> **Status:** Verified against repository test suites (`apps/web/src/engines/cfd/physicsValidation.spec.ts`, `apps/api/tests/test_api_and_solver.py`)  
> **Primary Kernels:** TypeScript Float64 Reference (`cfdTsFallback.ts`), Rust/WASM (`crates/cfd-solver-wasm/src/lib.rs`), WebGPU Compute (`fvm_lbm_compute.wgsl`), SciPy CSR Direct Solver (`apps/api/app/cfd/sparse_solver.py`)

---

## 1. Mathematical Foundation: Patankar (1980) Finite Volume Method & Flux Conservation

AETHERFLOW solves the steady two-dimensional advection-diffusion conservation equation for a general scalar $\phi$ (temperature $T$ in °C or normalized tracer $\phi \in [0, 1]$) on a collocated Cartesian control-volume mesh of dimensions $N_r \times N_c$ with uniform spacings $\Delta x, \Delta y$:

$$\nabla \cdot (\rho \mathbf{u} \phi) = \nabla \cdot (\Gamma \nabla \phi) + S_u$$

Integrating over control volume $P$ (row $r$, column $c$) and applying Gauss's divergence theorem across the four cardinal faces $f \in \{W, E, N, S\}$ yields the discrete algebraic stencil:

$$a_P \phi_P = \sum_{nb \in \{W, E, N, S\}} a_{nb} \phi_{nb} + S_u, \qquad a_P = \max\!\left(\sum_{nb} a_{nb},\; 10^{-12}\right)$$

### 1.1 Diffusive Conductances ($D$) & Inward Convective Fluxes ($F_{\text{in}}$)

In `evaluateCellStencil` (`apps/web/src/engines/cfd/cfdTsFallback.ts`), `sor_step_batch` (`crates/cfd-solver-wasm/src/lib.rs`), `solve_fvm_sparse_2d` (`apps/api/app/cfd/sparse_solver.py`), and `fvm_red_black_step` (`apps/web/src/engines/cfd/shaders/fvm_lbm_compute.wgsl`), the base face conductances and inward convective mass fluxes follow a unified coordinate convention where $+u$ points East ($c+1$) and $+v$ points North ($r-1$):

| Face | Neighbor Index | Diffusive Conductance $D_{\text{base}}$ | Inward Convective Flux $F_{\text{in}}$ |
| :--- | :--- | :--- | :--- |
| **West (W)** | $(r, c - 1)$ | $D_w = \dfrac{\Gamma \Delta y}{\Delta x}$ | $F_W = +\rho u_P \Delta y$ |
| **East (E)** | $(r, c + 1)$ | $D_e = \dfrac{\Gamma \Delta y}{\Delta x}$ | $F_E = -\rho u_P \Delta y$ |
| **North (N)** | $(r - 1, c)$ | $D_n = \dfrac{\Gamma \Delta x}{\Delta y}$ | $F_N = -\rho v_P \Delta x$ |
| **South (S)** | $(r + 1, c)$ | $D_s = \dfrac{\Gamma \Delta x}{\Delta y}$ | $F_S = +\rho v_P \Delta x$ |

### 1.2 Half-Cell Dirichlet Wall Factor ($2 D$)

When `wallDistanceMode === 'half-cell-2d'`, a Dirichlet boundary cell (`CellKind.BOUNDARY_DIRICHLET = 3` or `CellKind.SOLID_DIRICHLET = 2`) resides at the face of the adjacent fluid control volume—a distance $\Delta x / 2$ (or $\Delta y / 2$) from cell center $P$. Consequently, `computeFaceCoeff` doubles the diffusive conductance across wall-adjacent faces:

$$D_{\text{eff}} = \begin{cases} 2 D_{\text{base}}, & \text{if } \text{isDirichletWall} \land \text{wallDistanceMode} = \text{'half-cell-2d'} \\ D_{\text{base}}, & \text{otherwise (\text{'boundary-node-1d'} or interior face)} \end{cases}$$

This exact $2D$ factor is surfaced symbolically in the Excel-style **Formula Bar X-Ray** (`buildCellInspection` in `apps/web/src/engines/cfd/formulaInspector.ts`) as `2*$D$` alongside `MAX(...)` upwind terms.

### 1.3 Discretization Schemes & Scarborough Boundedness

AETHERFLOW implements seven `SolverScheme` formulations (`packages/shared-types/src/index.ts`), plus five TVD flux limiters (`apps/web/src/engines/cfd/tvdLimiters.ts`):

| Scheme (`SolverScheme`) | Face Coefficient $a_{nb}$ | Characteristics & Stability |
| :--- | :--- | :--- |
| `LAPLACE_DIFFUSION` | $D_{\text{eff}}$ | Pure elliptic conduction ($\text{Pe} = 0$); unconditional M-matrix. |
| `FVM_UPWIND` | $D_{\text{eff}} + \max(F_{\text{in}}, 0)$ | 1st-order upwind; strictly positive coefficients, satisfies Scarborough criterion $\forall \text{Pe}$. |
| `FVM_HYBRID` | $\max\!\left(F_{\text{in}},\; D_{\text{eff}} + 0.5 F_{\text{in}},\; 0\right)$ | Spalding (1972) piecewise switch between central differencing ($|\text{Pe}| \le 2$) and upwind ($|\text{Pe}| > 2$). |
| `FVM_POWER_LAW` | $D_{\text{eff}} \max\!\left(0,\; (1 - 0.1|\text{Pe}|)^5\right) + \max(F_{\text{in}}, 0)$ | Patankar (1980) 5th-order polynomial fit to exact 1D exponential advection-diffusion solution. |
| `TVD_QUICK`, `TVD_SUPERBEE`, `TVD_VAN_LEER` | Upwind $a_{nb}$ + deferred source $S_{\text{TVD}}$ | Deferred correction preserves unconditionally positive $a_{nb}$ matrix while achieving 2nd/3rd-order accuracy without Gibbs oscillations. |

For TVD schemes, `computeTvdDeferredCorrection` evaluates the smoothness monitor $r = \frac{\phi_U - \phi_{UU}}{\phi_D - \phi_U}$ on inflow faces ($F_{\text{in}} > 0$) and injects the anti-diffusive deferred source into $S_u$:

$$S_{\text{TVD}} = F_{\text{in}} \cdot \frac{1}{2}\,\psi(r)\,(\phi_D - \phi_U)$$

Implemented TVD limiters in `evalTvdLimiter` (`tvdLimiters.ts`):
- **Minmod:** $\psi(r) = \max(0, \min(1, r))$
- **Van Leer:** $\psi(r) = \dfrac{r + |r|}{1 + |r|}$
- **Superbee:** $\psi(r) = \max(0, \min(2r, 1), \min(r, 2))$
- **TVD QUICK:** $\psi(r) = \max\!\left(0, \min\!\left(2r, \dfrac{3+r}{4}, 2\right)\right)$
- **UMIST:** $\psi(r) = \max\!\left(0, \min\!\left(2r, \dfrac{1+3r}{4}, \dfrac{3+r}{4}, 2\right)\right)$

#### Scarborough Criterion & Oblique False Diffusion
Because every scheme maintains $a_{nb} \ge 0$ and $a_P = \sum a_{nb}$ (with zero Neumann/outlet face coefficients), the discrete system satisfies the **Scarborough criterion**:

$$\frac{\sum |a_{nb}|}{|a_P|} \le 1 \quad (\text{strictly } < 1 \text{ for at least one Dirichlet-coupled control volume})$$

This guarantees boundedness ($[\phi_{\min,\text{BC}}, \phi_{\max,\text{BC}}]$ when $q_P = 0$) and convergence of Red-Black Gauss-Seidel / SOR. When `FVM_UPWIND` is active under oblique velocity ($\theta = \operatorname{atan2}(|v_P|, |u_P|)$), `evaluateCellStencil` computes the **de Vahl Davis & Mallinson (1976)** false diffusion ratio $\Gamma_{\text{false}} / \Gamma$:

$$\Gamma_{\text{false}} = \frac{\rho |\mathbf{u}| \Delta x \Delta y \sin(2\theta)}{4\left(\Delta y \sin^3\theta + \Delta x \cos^3\theta\right)}$$

### 1.4 Global Flux Conservation Balance

At the end of every batch in `stepRedBlackSOR` (`cfdTsFallback.ts`), global integral conservation is audited over all active cells ($\text{FLUID\_INTERIOR}$, $\text{BOUNDARY\_NEUMANN\_SYMMETRY}$, $\text{BOUNDARY\_OUTLET}$) by summing boundary face fluxes $J_{nb} = a_{nb}(\phi_{nb} - \phi_P)$ across all `DIRICHLET_2D` and `DIRICHLET_1D` boundaries alongside volumetric heat generation $\sum S_u$:

$$\varepsilon_{\text{flux}}(\%) = \frac{\left|\Phi_{\text{in}} + \sum S_u - \Phi_{\text{out}}\right|}{\max\!\left(\Phi_{\text{in}} + \max\!\left(\sum S_u, 0\right),\; \Phi_{\text{out}} + \max\!\left(-\sum S_u, 0\right),\; 10^{-9}\right)} \times 100$$

---

## 2. Benchmark 1 (`Ref 1FB67001`): L-Shape 2D Steady Conduction & Grisvard $r^{2/3}$ Singularity

### 2.1 Domain & Boundary Specification
Defined by `createLShapeConductionPreset(subdivision = 1)` in `apps/web/src/engines/cfd/presets.ts`:
- **Geometry:** Square $2L \times 2L$ ($L = 0.5\,\text{m}$) with the upper-right $L \times L$ quadrant ($r < \text{mid} \land c > \text{mid}$, $\text{mid} = 1 + 5\cdot\text{subdivision}$) masked out as `CellKind.VOID_MASK`. Default grid (`subdivision = 1`): $12 \times 12$ nodes with $\Delta x = \Delta y = 0.1\,\text{m}$.
- **Boundary Conditions (`BOUNDARY_DIRICHLET`):**
  - Left vertical boundary ($c = 0$): $T = 200^\circ\text{C}$ ($100^\circ\text{C}$ at corner nodes $(0,0)$ and $(11,0)$).
  - Re-entrant L-notch faces ($r = \text{mid}, c \ge \text{mid}$ and $c = \text{mid}, r \le \text{mid}$): $T = 50^\circ\text{C}$.
  - Remaining outer edges ($r = 0$, $r = \text{rows}-1$, $c = \text{cols}-1$): $T = 0^\circ\text{C}$.
- **Physics & Solver Settings:** $k = 10\,\text{W/(m}\cdot\text{K)}$, $\rho = 1$, `scheme: 'LAPLACE_DIFFUSION'`, `wallDistanceMode: 'boundary-node-1d'`, SOR relaxation $\omega = 1.65$, convergence tolerance $10^{-7}$.

### 2.2 Grisvard (1985) Re-Entrant Corner Asymptotic Theory
On a polygonal domain with a re-entrant corner of interior fluid angle $\omega = \frac{3\pi}{2}$ ($270^\circ$), elliptic regularity breaks down at the vertex $(r=0)$. By **Grisvard's corner expansion** for the 2D Laplacian with constant Dirichlet faces meeting at angle $\omega$, the singular leading term has exponent $\lambda_1 = \frac{\pi}{\omega} = \frac{2}{3}$:

$$T(r, \theta) = T_{\text{corner}} + c_1\, r^{2/3} \sin\!\left(\frac{2}{3}\theta\right) + \mathcal{O}\!\left(r^{4/3}\right)$$

Differentiating radially gives an unbounded heat flux singularity at the corner:

$$q_r(r) = -k \frac{\partial T}{\partial r} \sim -\frac{2}{3} k c_1 r^{-1/3} \xrightarrow{r \to 0^+} \infty$$

This singularity degrades uniform-mesh Finite Difference / Finite Volume convergence from $\mathcal{O}(h^2)$ globally to $\mathcal{O}(h^{2/3})$ in the $H^1$ energy norm near the notch.

### 2.3 Implemented Diagnostics (`lCornerSingularityEnrichment.ts`)
`analyzeReentrantCornerAndError(mesh, field)` automatically detects and quantifies the singularity:
1. **Kelly-Type Curvature Error Field ($\eta_K$):** For every interior fluid cell, computes discrete second derivatives $d_{2x}, d_{2y}$ and cell error indicator $\eta_K = \sqrt{d_{2x}^2 + d_{2y}^2}\,\Delta x \Delta y$.
2. **Re-Entrant Corner Detection:** Scans `BOUNDARY_DIRICHLET` and `SOLID_DIRICHLET` nodes that touch exactly `fluidCount === 2` orthogonal `FLUID_INTERIOR` neighbors.
3. **Least-Squares Extraction of $c_1$:** Over a $5 \times 5$ local stencil ($dr, dc \in [-2, 2]$), projects $(T_{nb} - T_{\text{corner}})$ onto the $r^{2/3}$ radial basis:
   $$c_1 = \frac{\sum_{nb} (T_{nb} - T_{\text{corner}})\, r_{nb}^{2/3}}{\sum_{nb} \left(r_{nb}^{2/3}\right)^2}$$
4. **Peak Singular Flux & Order Degradation:** Evaluates peak heat flux at $r_{\text{eval}} = 0.5 \min(\Delta x, \Delta y)$ via $q_{\text{peak}} = k \cdot \frac{2}{3} |c_1| r_{\text{eval}}^{-1/3}$ (`peakFluxEstimateWm2`) and reports `localOrderDegradation` as the ratio of local mean $\eta_K$ to domain-wide mean $\eta_K$.

### 2.4 Validation Criteria (`physicsValidation.spec.ts` & `test_api_and_solver.py`)
- After 800 Red-Black SOR iterations (`omega = 1.65`), `maxDelta < 1e-7`.
- Maximum principle holds strictly: $0^\circ\text{C} \le \phi \le 200^\circ\text{C}$.
- Spatial thermal profile verified: warm left-wall neighbor `phi[6, 1] > 155°C`, cold bottom-right interior `phi[10, 10] < 15°C`.
- Global integral flux conservation: `globalFluxImbalancePct < 0.5%`.
- Grisvard detector locates $\ge 1$ re-entrant corner with `peakFluxEstimateWm2 > 0`.
- Cross-validated against exact direct CSR solver `solve_fvm_sparse_2d` via `POST /api/v1/cfd/solve-batch`.

---

## 3. Benchmark 2 (`Ref 1CE1F232`): Double Slip Cavity Flow & Ghia et al. (1982) Reference

### 3.1 Domain & Boundary Specification
Defined by `createCavityDoubleSlipPreset()` in `apps/web/src/engines/cfd/presets.ts`:
- **Mesh:** $18 \times 18$ total grid yielding $16 \times 16 = 256$ interior fluid control volumes ($\Delta x = \Delta y = 0.063\,\text{m}$).
- **Boundary Conditions (`BOUNDARY_DIRICHLET`):**
  - Top moving lid ($r = 0$): $\phi = 1.0$, $u = +1.0\,\text{m/s}$, $v = 0$.
  - Bottom counter-slip wall ($r = 17$): $\phi = 0.0$, $u = -1.0\,\text{m/s}$, $v = 0$.
  - Left & right stationary walls ($c = 0, c = 17$): $\phi = 0.5$, $u = 0, v = 0$.
- **Coupled Velocity Field ($U, V$):** Prescribes a continuous recirculating vortex field in the interior ($x_{\text{norm}} = c/(N-1)$, $y_{\text{norm}} = 1 - r/(N-1)$):
  $$u(x,y) = \cos\!\left(\pi(1 - y_{\text{norm}})\right)\sin(\pi x_{\text{norm}}), \qquad v(x,y) = -0.65\sin(\pi x_{\text{norm}})\sin(2\pi y_{\text{norm}})$$
  Interactive cell-by-cell editing of both velocity matrices is exposed in `VelocityMatricesDrawer.tsx`.
- **Physics & Solver Settings:** $\Gamma = 0.1$, $\rho = 1.0$, $U = 1.0$, `scheme: 'FVM_UPWIND'`, `wallDistanceMode: 'half-cell-2d'`, $\omega = 0.9$, tolerance $10^{-6}$.

### 3.2 Relation to Ghia, Ghia & Shin (1982) Driven-Cavity Benchmark
The classical lid-driven square cavity benchmark of **Ghia, Ghia & Shin (1982)** (*J. Comput. Phys.* 48, 387–411) provides high-resolution multigrid reference velocity profiles ($Re = 100, 400, 1000, \dots, 10000$) along the vertical ($x=0.5$) and horizontal ($y=0.5$) geometric centerlines, characterizing primary vortex core migration and secondary corner eddies.

AETHERFLOW's `cavity-double-slip` preset (`Ref 1CE1F232`) adapts the driven-cavity topology to a **counter-shearing double-slip configuration** ($\pm U$ opposing lids) for validating:
1. **Convection-Dominated Boundedness:** With $D = 0.1$ and $|F| = \rho U \Delta y = 0.063$ (plus $2D$ wall conductances), local cell Péclet numbers and upwind coefficients must prevent non-physical over/undershoots outside $\phi \in [0, 1]$.
2. **Half-Cell Wall Stencil Exactness:** Corner interior cell `(1, 1)` (spreadsheet coordinate `B2`) sits adjacent to both the West wall (`A2`, $\phi=0.5$) and North lid (`B1`, $\phi=1.0$). `buildCellInspection(mesh, phi, 1, 1)` must emit both `2*$D$` wall conductance multipliers and `MAX(...)` upwind flux terms.

### 3.3 Validation Criteria (`physicsValidation.spec.ts`)
- Active fluid count strictly equals `256` ($16 \times 16$).
- After 600 iterations, `maxDelta < 1e-5`.
- Every `FLUID_INTERIOR` cell satisfies Scarborough boundedness: $-10^{-9} \le \phi_i \le 1 + 10^{-9}$.
- Formula Bar X-Ray inspection on `(1, 1)` confirms presence of `2*$D$` and `MAX(`.

---

## 4. Benchmark 3 (`Ref 7758CAD6`): Flow Over a Square Bluff Body & Breuer et al. (2000) Reference

### 4.1 Domain & Boundary Specification
Defined by `createBluffSquareBodyPreset()` in `apps/web/src/engines/cfd/presets.ts`:
- **Mesh:** $24 \times 34$ channel ($\Delta x = \Delta y = 0.05\,\text{m}$), length $1.70\,\text{m}$, height $1.20\,\text{m}$.
- **Boundary Conditions:**
  - Inlet ($c = 0$): `BOUNDARY_DIRICHLET`, $\phi = 1.0$, $u = 1.0\,\text{m/s}$.
  - Outlet ($c = 33$): `BOUNDARY_OUTLET` ($\partial\phi/\partial n = 0$, zero-gradient convective outflow).
  - Top & Bottom channel walls ($r = 0, r = 23$): `BOUNDARY_NEUMANN_SYMMETRY` ($\partial\phi/\partial n = 0$, zero normal flux).
  - Centered Square Bluff Obstacle ($9 \le r \le 14$, $8 \le c \le 13$, $6 \times 6$ cells): `SOLID_DIRICHLET` ($\phi = 0.0$, $u = 0$, $v = 0$).
- **Physics & Solver Settings:** $\Gamma = 0.1$, $\rho = 1.0$, $U_{\text{inlet}} = 1.0$, `scheme: 'FVM_UPWIND'`, `wallDistanceMode: 'half-cell-2d'`, $\omega = 0.95$, tolerance $10^{-6}$.
- **Dynamic Obstacle Re-Projection:** When users paint or resize solid obstacles interactively in `CFDStudioPage`, `solveDivergenceFreeVelocityField` (`velocityProjection.ts`) solves $\nabla^2 \psi = 0$ with zero-normal-gradient obstacle masks ($\omega = 1.55$) and differentiates $\mathbf{u} = \nabla \psi$ to maintain $\nabla \cdot \mathbf{u} \approx 0$ around bluff bodies.

### 4.2 Relation to Breuer, Bernsdorf, Zeiser & Durst (2000) Square-Cylinder Benchmark
**Breuer et al. (2000)** (*Int. J. Heat Fluid Flow* 21, 186–196) established reference FVM and Lattice-Boltzmann (LBM) benchmarks for confined laminar flow around a square cylinder in a planar channel (blockage ratio $B = D/H = 1/8$, $Re = 0.5$–$300$), quantifying upstream stagnation, shear-layer separation at the sharp leading corners, recirculation wake length, and Strouhal shedding.

In AETHERFLOW (`Ref 7758CAD6`), the obstacle spans $6/24 = 25\%$ channel height and serves two validation purposes:
1. **Wake Shadow Formation & Boundary Symmetry:** Validates that zero-flux Neumann walls (`BOUNDARY_NEUMANN_SYMMETRY`) and outflow (`BOUNDARY_OUTLET`) cleanly convect the upstream scalar ($\phi = 1.0$) around the cold obstacle ($\phi = 0.0$) to form a sharp, bounded downstream thermal/concentration shadow wake.
2. **False Diffusion & TVD Benchmarking:** Enables direct comparison of `FVM_UPWIND` against `TVD_SUPERBEE`, `TVD_VAN_LEER`, and `TVD_QUICK` to measure wake-smearing reduction across oblique streamlines deflecting around the square corners.

### 4.3 Validation Criteria (`physicsValidation.spec.ts`)
- After 900 iterations, `maxDelta < 1e-5`.
- Strict boundedness across all active cells: $-10^{-9} \le \phi \le 1 + 10^{-9}$.
- Upstream stagnation probe `phi[11, 3] > 0.75`.
- Immediate downstream wake probe `phi[11, 15] < 0.35`.

---

## 5. Benchmark 4: Cyclic Spreadsheet Stencil (`ReactiveSpreadsheetEngine`) & Data Center Physics Verification

In addition to the three canonical CFD benchmarks, `physicsValidation.spec.ts` verifies:
1. **Tarjan SCC + Gauss-Seidel Analytical Parity:** A coupled 2-cell circular Laplacian system ($4 B_2 - C_2 = 200$, $4 C_2 - B_2 = 0$) solved via `ReactiveSpreadsheetEngine` (`Tarjan SCC` detection $\to$ topological DAG ordering $\to$ iterative relaxation with `tol = 1e-8`) matches the exact analytical values $B_2 = 800/15 = 53.3333\dots$ and $C_2 = 200/15 = 13.3333\dots$ (`totalCyclicSccs === 1`, `converged === true`).
2. **ASHRAE TC 9.9 & CDU Dew-Point Bounds:** Verifies $\text{SHI} + \text{RHI} = 1.0$, $\text{PUE} > 1.0$, $\text{RCI}_{\text{HI}} \in (80, 100)$ under Class A2 hotspot load, Magnus-Tetens dew point at $25^\circ\text{C} / 50\%\,\text{RH}$ within $(13.5, 14.5)^\circ\text{C}$ ($\approx 13.86^\circ\text{C}$), and GB200 CDU steady-state heat rejection (`condensationRisk === false`, $T_{\text{return}} > T_{\text{supply}}$).

---

## 6. Automated CI Verification Matrix

Both frontend physics tests and backend sparse solver tests execute automatically in `.github/workflows/ci.yml`:

| Suite | Command | Scope Covered |
| :--- | :--- | :--- |
| **Frontend Physics (Vitest)** | `cd apps/web && npm run typecheck && npm test` | `1FB67001` (L-Shape + Grisvard $r^{2/3}$ + flux conservation), `1CE1F232` (Double-Slip Cavity + $2D$ stencil), `7758CAD6` (Bluff Square Body wake), `ReactiveSpreadsheetEngine`, ASHRAE TC 9.9 & CDU Magnus-Tetens |
| **Backend Sparse & SRE (Pytest)** | `cd apps/api && uv run --with fastapi --with scipy --with numpy --with httpx --with pytest pytest` | `/healthz/ready`, `solve_fvm_sparse_2d` (SciPy CSR `spsolve`), `/api/v1/sre/canary-gate` rollback enforcement, `/api/v1/finops/focus-sci` |
