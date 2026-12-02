use crate::mesh::{CellKind, CfdMesh};

/// Resíduos L2 e L∞ calculados a partir da diferença entre dois estados sucessivos de `phi`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct StepResiduals {
    pub l2: f64,
    pub l_inf: f64,
    pub active_count: usize,
}

/// Diagnóstico completo do campo escalar e conservação global FVM.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct SolverDiagnostics {
    pub active_count: usize,
    pub min: f64,
    pub max: f64,
    pub mean: f64,
    pub sum: f64,
    pub residual_l2: f64,
    pub residual_linf: f64,
    pub max_peclet: f64,
    pub flux_in: f64,
    pub flux_out: f64,
    pub total_source: f64,
    pub global_flux_imbalance_pct: f64,
}

/// Calcula os resíduos L2 e L∞ da variação `|curr_phi - prev_phi|` nas células ativas.
pub fn compute_step_residuals(
    prev_phi: &[f64],
    curr_phi: &[f64],
    kind_grid: &[u8],
) -> StepResiduals {
    let n = prev_phi.len().min(curr_phi.len()).min(kind_grid.len());
    let mut sq_sum = 0.0_f64;
    let mut l_inf = 0.0_f64;
    let mut active_count = 0_usize;

    for i in 0..n {
        let kind = CellKind::from_u8(kind_grid[i]);
        if !kind.is_active() {
            continue;
        }
        let diff = (curr_phi[i] - prev_phi[i]).abs();
        if diff > l_inf {
            l_inf = diff;
        }
        sq_sum += diff * diff;
        active_count += 1;
    }

    let l2 = if active_count > 0 {
        (sq_sum / (active_count as f64)).sqrt()
    } else {
        0.0
    };

    StepResiduals {
        l2,
        l_inf,
        active_count,
    }
}

/// Calcula o coeficiente da face `a_nb` idêntico ao kernel `sor_step_batch`.
#[inline]
fn face_coeff(d_base: f64, f_in: f64, scheme: u8, is_wall: bool, half_cell_wall: bool) -> (f64, f64) {
    let d_eff = if is_wall && half_cell_wall {
        2.0 * d_base
    } else {
        d_base
    };
    let a_nb = match scheme {
        0 => d_eff,
        1 => d_eff + f_in.max(0.0),
        _ => f_in.max(d_eff + 0.5 * f_in).max(0.0),
    };
    (a_nb, d_eff)
}

/// Avalia resíduo discreto L2/L∞ da equação `a_P * phi_P - (sum(a_nb * phi_nb) + S_u)`,
/// número de Péclet local máximo e balanço global de fluxo nas fronteiras Dirichlet.
pub fn compute_field_diagnostics(mesh: &CfdMesh, phi: &[f64]) -> SolverDiagnostics {
    let rows = mesh.rows;
    let cols = mesh.cols;
    let total = rows * cols;
    assert_eq!(phi.len(), total);

    let d_ew = mesh.gamma * mesh.dy / mesh.dx;
    let d_ns = mesh.gamma * mesh.dx / mesh.dy;

    let mut active_count = 0_usize;
    let mut min_val = f64::INFINITY;
    let mut max_val = f64::NEG_INFINITY;
    let mut sum_val = 0.0_f64;

    let mut res_sq_sum = 0.0_f64;
    let mut res_linf = 0.0_f64;
    let mut max_peclet = 0.0_f64;

    let mut flux_in = 0.0_f64;
    let mut flux_out = 0.0_f64;
    let mut total_source = 0.0_f64;

    for r in 0..rows {
        for c in 0..cols {
            let idx = r * cols + c;
            let kind = CellKind::from_u8(mesh.kind_grid[idx]);
            if !kind.is_active() {
                continue;
            }

            let val = phi[idx];
            if val < min_val {
                min_val = val;
            }
            if val > max_val {
                max_val = val;
            }
            sum_val += val;
            active_count += 1;

            let u_p = mesh.u_vel[idx];
            let v_p = mesh.v_vel[idx];

            let dirs: [(isize, isize, f64, f64); 4] = [
                (0, -1, d_ew, mesh.rho * u_p * mesh.dy),
                (0, 1, d_ew, -mesh.rho * u_p * mesh.dy),
                (-1, 0, d_ns, -mesh.rho * v_p * mesh.dx),
                (1, 0, d_ns, mesh.rho * v_p * mesh.dx),
            ];

            let mut sum_a = 0.0_f64;
            let mut sum_rhs = 0.0_f64;

            for (dr, dc, d_base, f_in) in dirs {
                let nr = r as isize + dr;
                let nc = c as isize + dc;
                if nr < 0 || nr >= rows as isize || nc < 0 || nc >= cols as isize {
                    continue;
                }
                let n_idx = (nr as usize) * cols + (nc as usize);
                let nk = CellKind::from_u8(mesh.kind_grid[n_idx]);
                if nk == CellKind::VoidMask || nk.is_zero_flux_boundary() {
                    continue;
                }

                let is_wall = nk.is_dirichlet();
                let (a_nb, d_eff) =
                    face_coeff(d_base, f_in, mesh.scheme, is_wall, mesh.half_cell_wall);
                let nb_val = if is_wall {
                    mesh.fixed_values[n_idx]
                } else {
                    phi[n_idx]
                };

                let pe_local = if d_eff > 1e-12 {
                    f_in.abs() / d_eff
                } else {
                    0.0
                };
                if pe_local > max_peclet {
                    max_peclet = pe_local;
                }

                if is_wall {
                    let net_flux = a_nb * (nb_val - val);
                    if net_flux >= 0.0 {
                        flux_in += net_flux;
                    } else {
                        flux_out += -net_flux;
                    }
                }

                sum_a += a_nb;
                sum_rhs += a_nb * nb_val;
            }

            let source_su = mesh.q_source[idx] * mesh.dx * mesh.dy;
            total_source += source_su;

            let a_p = sum_a.max(1e-12);
            let phi_gs = (sum_rhs + source_su) / a_p;
            let cell_res = (phi_gs - val).abs();
            if cell_res > res_linf {
                res_linf = cell_res;
            }
            res_sq_sum += cell_res * cell_res;
        }
    }

    let residual_l2 = if active_count > 0 {
        (res_sq_sum / (active_count as f64)).sqrt()
    } else {
        0.0
    };

    let flux_scale = (flux_in + total_source.max(0.0))
        .max(flux_out + (-total_source).max(0.0))
        .max(1e-9);
    let net_balance = (flux_in + total_source - flux_out).abs();
    let global_flux_imbalance_pct = if active_count > 0 {
        ((net_balance / flux_scale) * 100.0).min(100.0)
    } else {
        0.0
    };

    SolverDiagnostics {
        active_count,
        min: if min_val.is_finite() { min_val } else { 0.0 },
        max: if max_val.is_finite() { max_val } else { 0.0 },
        mean: if active_count > 0 {
            sum_val / (active_count as f64)
        } else {
            0.0
        },
        sum: sum_val,
        residual_l2,
        residual_linf: res_linf,
        max_peclet,
        flux_in,
        flux_out,
        total_source,
        global_flux_imbalance_pct,
    }
}
