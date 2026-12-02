use wasm_bindgen::prelude::*;

/// Executa K iterações Red-Black SOR FVM/FDM (Laplace, Upwind MAX, Hybrid Spalding)
/// com suporte a fator 2*D de meia-célula nas fronteiras Dirichlet (Refs: 1FB67001, 1CE1F232, 7758CAD6).
#[wasm_bindgen]
pub fn sor_step_batch(
    rows: usize,
    cols: usize,
    kind_grid: &[u8],
    fixed_vals: &[f64],
    q_source: &[f64],
    u_vel: &[f64],
    v_vel: &[f64],
    phi: &mut [f64],
    dx: f64,
    dy: f64,
    gamma: f64,
    rho: f64,
    omega: f64,
    scheme: u8,
    half_cell_wall: bool,
    iterations: usize,
) -> Vec<f64> {
    let d_ew = gamma * dy / dx;
    let d_ns = gamma * dx / dy;
    let mut max_delta = 0.0_f64;
    let mut sq_sum = 0.0_f64;
    let mut active_cnt = 0.0_f64;

    for _ in 0..iterations {
        max_delta = 0.0;
        sq_sum = 0.0;
        active_cnt = 0.0;

        for parity in 0..=1 {
            for r in 0..rows {
                for c in 0..cols {
                    if ((r + c) & 1) != parity {
                        continue;
                    }
                    let idx = r * cols + c;
                    let k = kind_grid[idx];
                    if k == 2 || k == 3 {
                        phi[idx] = fixed_vals[idx];
                        continue;
                    }
                    if k == 1 {
                        continue;
                    }

                    let u_p = u_vel[idx];
                    let v_p = v_vel[idx];

                    let dirs: [(isize, isize, f64, f64); 4] = [
                        (0, -1, d_ew, rho * u_p * dy),
                        (0, 1, d_ew, -rho * u_p * dy),
                        (-1, 0, d_ns, -rho * v_p * dx),
                        (1, 0, d_ns, rho * v_p * dx),
                    ];

                    let mut sum_a = 0.0;
                    let mut sum_rhs = 0.0;

                    for (dr, dc, d_base, f_in) in dirs {
                        let nr = r as isize + dr;
                        let nc = c as isize + dc;
                        if nr < 0 || nr >= rows as isize || nc < 0 || nc >= cols as isize {
                            continue;
                        }
                        let n_idx = (nr as usize) * cols + (nc as usize);
                        let nk = kind_grid[n_idx];
                        if nk == 1 || nk == 4 || nk == 5 {
                            continue;
                        }

                        let is_wall = nk == 2 || nk == 3;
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
                        let nb_val = if is_wall { fixed_vals[n_idx] } else { phi[n_idx] };
                        sum_a += a_nb;
                        sum_rhs += a_nb * nb_val;
                    }

                    let a_p = sum_a.max(1e-12);
                    let phi_gs = (sum_rhs + q_source[idx] * dx * dy) / a_p;
                    let old_v = phi[idx];
                    let new_v = old_v + omega * (phi_gs - old_v);
                    let diff = (new_v - old_v).abs();

                    phi[idx] = new_v;
                    if diff > max_delta {
                        max_delta = diff;
                    }
                    sq_sum += diff * diff;
                    active_cnt += 1.0;
                }
            }
        }
    }

    let l2 = if active_cnt > 0.0 {
        (sq_sum / active_cnt).sqrt()
    } else {
        0.0
    };
    vec![max_delta, l2]
}
