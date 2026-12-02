use crate::mesh::{CellKind, CfdMesh};

/// Campo de velocidade 2D cartesiano (`+u` para Leste / `col + 1`, `+v` para Norte / `row - 1`).
#[derive(Debug, Clone)]
pub struct VelocityField {
    pub u_vel: Vec<f64>,
    pub v_vel: Vec<f64>,
}

#[inline]
fn is_open_cell(kind: u8) -> bool {
    let k = CellKind::from_u8(kind);
    !k.is_blocked()
}

/// Resolve um campo de velocidade potencial divergência-livre (`∇·u = 0`, `u = ∇ψ`, `∇²ψ = 0`)
/// contornando obstáculos sólidos (`SolidDirichlet`) e máscaras vazias (`VoidMask`) via SOR.
pub fn solve_divergence_free_velocity_field(
    mesh: &CfdMesh,
    inlet_u: f64,
    iterations: usize,
) -> VelocityField {
    let rows = mesh.rows;
    let cols = mesh.cols;
    let total = rows * cols;
    let mut psi = vec![0.0_f64; total];
    let mut u_vel = vec![0.0_f64; total];
    let mut v_vel = vec![0.0_f64; total];

    if rows == 0 || cols == 0 {
        return VelocityField { u_vel, v_vel };
    }

    // Potencial linear inicial ψ = U * x
    for r in 0..rows {
        for c in 0..cols {
            psi[r * cols + c] = inlet_u * (c as f64) * mesh.dx;
        }
    }

    // Resolve Laplace(ψ) = 0 com gradiente normal nulo nas paredes/obstáculos (Neumann homogêneo)
    let omega = 1.55_f64;
    let inv_dx2 = 1.0 / (mesh.dx * mesh.dx).max(1e-24);
    let inv_dy2 = 1.0 / (mesh.dy * mesh.dy).max(1e-24);

    for _ in 0..iterations {
        for parity in 0..=1 {
            for r in 1..rows.saturating_sub(1) {
                for c in 1..cols.saturating_sub(1) {
                    if ((r + c) & 1) != parity {
                        continue;
                    }
                    let idx = r * cols + c;
                    if !is_open_cell(mesh.kind_grid[idx]) {
                        continue;
                    }

                    let mut weighted_sum = 0.0_f64;
                    let mut weight_total = 0.0_f64;

                    let nbs = [
                        (idx - 1, inv_dx2),
                        (idx + 1, inv_dx2),
                        (idx - cols, inv_dy2),
                        (idx + cols, inv_dy2),
                    ];
                    for (n_idx, w) in nbs {
                        if is_open_cell(mesh.kind_grid[n_idx]) {
                            weighted_sum += w * psi[n_idx];
                            weight_total += w;
                        }
                    }

                    if weight_total > 0.0 {
                        let target = weighted_sum / weight_total;
                        psi[idx] += omega * (target - psi[idx]);
                    }
                }
            }
        }
    }

    // Diferenciação do potencial: u = ∂ψ/∂x, v = ∂ψ/∂y (Norte = row - 1 positivo)
    for r in 0..rows {
        for c in 0..cols {
            let idx = r * cols + c;
            if !is_open_cell(mesh.kind_grid[idx]) {
                u_vel[idx] = 0.0;
                v_vel[idx] = 0.0;
                continue;
            }
            if c == 0 {
                u_vel[idx] = inlet_u;
                v_vel[idx] = 0.0;
                continue;
            }

            let left_open = c > 0 && is_open_cell(mesh.kind_grid[idx - 1]);
            let right_open = c + 1 < cols && is_open_cell(mesh.kind_grid[idx + 1]);
            let north_open = r > 0 && is_open_cell(mesh.kind_grid[idx - cols]);
            let south_open = r + 1 < rows && is_open_cell(mesh.kind_grid[idx + cols]);

            let p_l = if left_open { psi[idx - 1] } else { psi[idx] };
            let p_r = if right_open { psi[idx + 1] } else { psi[idx] };
            let p_n = if north_open { psi[idx - cols] } else { psi[idx] };
            let p_s = if south_open { psi[idx + cols] } else { psi[idx] };

            let dx_span = ((left_open as usize + right_open as usize) as f64) * mesh.dx;
            let dy_span = ((north_open as usize + south_open as usize) as f64) * mesh.dy;

            u_vel[idx] = if dx_span > 0.0 { (p_r - p_l) / dx_span } else { 0.0 };
            v_vel[idx] = if dy_span > 0.0 { (p_n - p_s) / dy_span } else { 0.0 };
        }
    }

    VelocityField { u_vel, v_vel }
}

/// Projeção de Chorin (correção de pressão para impor `∇·u = 0` em um campo provisório `u*, v*`).
/// Resolve `∇²p = (ρ/Δt) ∇·u*` via Red-Black SOR e projeta `u = u* - (Δt/ρ)∇p`.
/// Retorna a divergência L∞ máxima após a projeção.
pub fn project_velocity_chorin(
    mesh: &CfdMesh,
    u_vel: &mut [f64],
    v_vel: &mut [f64],
    dt: f64,
    iterations: usize,
) -> f64 {
    let rows = mesh.rows;
    let cols = mesh.cols;
    let total = rows * cols;
    assert_eq!(u_vel.len(), total);
    assert_eq!(v_vel.len(), total);

    if rows < 3 || cols < 3 {
        return 0.0;
    }

    let dt_eff = dt.max(1e-9);
    let rho_eff = mesh.rho.max(1e-9);
    let inv_dx2 = 1.0 / (mesh.dx * mesh.dx).max(1e-24);
    let inv_dy2 = 1.0 / (mesh.dy * mesh.dy).max(1e-24);

    // Zera velocidade em células bloqueadas
    for i in 0..total {
        if !is_open_cell(mesh.kind_grid[i]) {
            u_vel[i] = 0.0;
            v_vel[i] = 0.0;
        }
    }

    // Calcula divergência discreta do campo provisório u*
    let mut rhs = vec![0.0_f64; total];
    for r in 0..rows {
        for c in 0..cols {
            let idx = r * cols + c;
            if !is_open_cell(mesh.kind_grid[idx]) {
                continue;
            }
            let div = cell_divergence(mesh, u_vel, v_vel, r, c);
            rhs[idx] = (rho_eff / dt_eff) * div;
        }
    }

    // Resolve Poisson de pressão ∇²p = rhs (p = 0 em BoundaryOutlet; Neumann zero nas demais paredes)
    let mut pressure = vec![0.0_f64; total];
    let has_outlet = mesh
        .kind_grid
        .iter()
        .any(|&k| CellKind::from_u8(k) == CellKind::BoundaryOutlet);
    let omega = 1.5_f64;

    for _ in 0..iterations {
        for parity in 0..=1 {
            for r in 0..rows {
                for c in 0..cols {
                    if ((r + c) & 1) != parity {
                        continue;
                    }
                    let idx = r * cols + c;
                    let kind = CellKind::from_u8(mesh.kind_grid[idx]);
                    if kind.is_blocked() {
                        continue;
                    }
                    if kind == CellKind::BoundaryOutlet || (!has_outlet && r == 0 && c == 0) {
                        pressure[idx] = 0.0;
                        continue;
                    }

                    let mut sum_nb = 0.0_f64;
                    let mut sum_w = 0.0_f64;

                    if c > 0 && is_open_cell(mesh.kind_grid[idx - 1]) {
                        sum_nb += inv_dx2 * pressure[idx - 1];
                        sum_w += inv_dx2;
                    }
                    if c + 1 < cols && is_open_cell(mesh.kind_grid[idx + 1]) {
                        sum_nb += inv_dx2 * pressure[idx + 1];
                        sum_w += inv_dx2;
                    }
                    if r > 0 && is_open_cell(mesh.kind_grid[idx - cols]) {
                        sum_nb += inv_dy2 * pressure[idx - cols];
                        sum_w += inv_dy2;
                    }
                    if r + 1 < rows && is_open_cell(mesh.kind_grid[idx + cols]) {
                        sum_nb += inv_dy2 * pressure[idx + cols];
                        sum_w += inv_dy2;
                    }

                    if sum_w > 0.0 {
                        let p_gs = (sum_nb - rhs[idx]) / sum_w;
                        pressure[idx] += omega * (p_gs - pressure[idx]);
                    }
                }
            }
        }
    }

    // Corrige u e v pelo gradiente de pressão: u = u* - (dt/rho) * ∇p
    let scale = dt_eff / rho_eff;
    let mut u_corr = u_vel.to_vec();
    let mut v_corr = v_vel.to_vec();

    for r in 0..rows {
        for c in 0..cols {
            let idx = r * cols + c;
            let kind = CellKind::from_u8(mesh.kind_grid[idx]);
            if kind.is_blocked() {
                u_corr[idx] = 0.0;
                v_corr[idx] = 0.0;
                continue;
            }
            // Preserva condição de entrada prescrita na fronteira Dirichlet de entrada
            if c == 0 && kind == CellKind::BoundaryDirichlet {
                continue;
            }

            let left_open = c > 0 && is_open_cell(mesh.kind_grid[idx - 1]);
            let right_open = c + 1 < cols && is_open_cell(mesh.kind_grid[idx + 1]);
            let north_open = r > 0 && is_open_cell(mesh.kind_grid[idx - cols]);
            let south_open = r + 1 < rows && is_open_cell(mesh.kind_grid[idx + cols]);

            let p_l = if left_open { pressure[idx - 1] } else { pressure[idx] };
            let p_r = if right_open { pressure[idx + 1] } else { pressure[idx] };
            let p_n = if north_open { pressure[idx - cols] } else { pressure[idx] };
            let p_s = if south_open { pressure[idx + cols] } else { pressure[idx] };

            let dx_span = ((left_open as usize + right_open as usize) as f64) * mesh.dx;
            let dy_span = ((north_open as usize + south_open as usize) as f64) * mesh.dy;

            if dx_span > 0.0 {
                u_corr[idx] -= scale * (p_r - p_l) / dx_span;
            }
            if dy_span > 0.0 {
                v_corr[idx] -= scale * (p_n - p_s) / dy_span;
            }
        }
    }

    u_vel.copy_from_slice(&u_corr);
    v_vel.copy_from_slice(&v_corr);

    compute_max_divergence(mesh, u_vel, v_vel)
}

/// Calcula a divergência discreta `∂u/∂x + ∂v/∂y` em uma célula aberta `(row, col)`.
#[inline]
pub fn cell_divergence(mesh: &CfdMesh, u_vel: &[f64], v_vel: &[f64], row: usize, col: usize) -> f64 {
    let cols = mesh.cols;
    let idx = row * cols + col;
    if !is_open_cell(mesh.kind_grid[idx]) {
        return 0.0;
    }

    let left_open = col > 0 && is_open_cell(mesh.kind_grid[idx - 1]);
    let right_open = col + 1 < cols && is_open_cell(mesh.kind_grid[idx + 1]);
    let north_open = row > 0 && is_open_cell(mesh.kind_grid[idx - cols]);
    let south_open = row + 1 < mesh.rows && is_open_cell(mesh.kind_grid[idx + cols]);

    let u_l = if left_open { u_vel[idx - 1] } else { 0.0 };
    let u_r = if right_open { u_vel[idx + 1] } else { 0.0 };
    let v_n = if north_open { v_vel[idx - cols] } else { 0.0 };
    let v_s = if south_open { v_vel[idx + cols] } else { 0.0 };

    let dx_span = ((left_open as usize + right_open as usize) as f64) * mesh.dx;
    let dy_span = ((north_open as usize + south_open as usize) as f64) * mesh.dy;

    let du_dx = if dx_span > 0.0 { (u_r - u_l) / dx_span } else { 0.0 };
    let dv_dy = if dy_span > 0.0 { (v_n - v_s) / dy_span } else { 0.0 };
    du_dx + dv_dy
}

/// Retorna o máximo absoluto da divergência `max |∇·u|` sobre células fluidas internas.
pub fn compute_max_divergence(mesh: &CfdMesh, u_vel: &[f64], v_vel: &[f64]) -> f64 {
    let mut max_div = 0.0_f64;
    for r in 1..mesh.rows.saturating_sub(1) {
        for c in 1..mesh.cols.saturating_sub(1) {
            let idx = r * mesh.cols + c;
            if CellKind::from_u8(mesh.kind_grid[idx]) == CellKind::FluidInterior {
                let d = cell_divergence(mesh, u_vel, v_vel, r, c).abs();
                if d > max_div {
                    max_div = d;
                }
            }
        }
    }
    max_div
}

/// Aplica o campo potencial divergência-livre diretamente na malha informada.
pub fn apply_potential_velocity_to_mesh(mesh: &mut CfdMesh, inlet_u: f64, iterations: usize) {
    let field = solve_divergence_free_velocity_field(mesh, inlet_u, iterations);
    mesh.u_vel = field.u_vel;
    mesh.v_vel = field.v_vel;
}
