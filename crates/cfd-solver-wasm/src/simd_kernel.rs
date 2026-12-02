/// Métricas retornadas pelo kernel Red-Black SOR por lote de iterações.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct SimdStepMetrics {
    pub max_delta: f64,
    pub l2_residual: f64,
}

#[inline]
fn compute_a_nb(d_eff: f64, f_in: f64, scheme: u8) -> f64 {
    match scheme {
        0 => d_eff,
        1 => d_eff + f_in.max(0.0),
        _ => f_in.max(d_eff + 0.5 * f_in).max(0.0),
    }
}

#[inline]
#[allow(clippy::too_many_arguments)]
fn step_single_cell(
    r: usize,
    c: usize,
    rows: usize,
    cols: usize,
    kind_grid: &[u8],
    fixed_vals: &[f64],
    q_source: &[f64],
    u_vel: &[f64],
    v_vel: &[f64],
    phi: &mut [f64],
    d_ew: f64,
    d_ns: f64,
    area: f64,
    rho_dy: f64,
    rho_dx: f64,
    omega: f64,
    scheme: u8,
    half_cell_wall: bool,
    max_delta: &mut f64,
    sq_sum: &mut f64,
    active_cnt: &mut f64,
) {
    let idx = r * cols + c;
    let k = kind_grid[idx];
    if k == 2 || k == 3 {
        phi[idx] = fixed_vals[idx];
        return;
    }
    if k == 1 {
        return;
    }

    let u_p = u_vel[idx];
    let v_p = v_vel[idx];

    let dirs: [(isize, isize, f64, f64); 4] = [
        (0, -1, d_ew, rho_dy * u_p),
        (0, 1, d_ew, -rho_dy * u_p),
        (-1, 0, d_ns, -rho_dx * v_p),
        (1, 0, d_ns, rho_dx * v_p),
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
        let a_nb = compute_a_nb(d_eff, f_in, scheme);
        let nb_val = if is_wall { fixed_vals[n_idx] } else { phi[n_idx] };
        sum_a += a_nb;
        sum_rhs += a_nb * nb_val;
    }

    let a_p = sum_a.max(1e-12);
    let phi_gs = (sum_rhs + q_source[idx] * area) / a_p;
    let old_v = phi[idx];
    let new_v = old_v + omega * (phi_gs - old_v);
    let diff = (new_v - old_v).abs();

    phi[idx] = new_v;
    if diff > *max_delta {
        *max_delta = diff;
    }
    *sq_sum += diff * diff;
    *active_cnt += 1.0;
}

/// Kernel escalar portátil equivalente ao `sor_step_batch` para targets sem SIMD128.
#[allow(clippy::too_many_arguments)]
pub fn sor_step_batch_scalar(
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
) -> SimdStepMetrics {
    let d_ew = gamma * dy / dx;
    let d_ns = gamma * dx / dy;
    let area = dx * dy;
    let rho_dy = rho * dy;
    let rho_dx = rho * dx;

    let mut max_delta = 0.0_f64;
    let mut sq_sum = 0.0_f64;
    let mut active_cnt = 0.0_f64;

    for _ in 0..iterations {
        max_delta = 0.0;
        sq_sum = 0.0;
        active_cnt = 0.0;

        for parity in 0..=1 {
            for r in 0..rows {
                let c_start = (parity ^ (r & 1)) & 1;
                let mut c = c_start;
                while c < cols {
                    step_single_cell(
                        r,
                        c,
                        rows,
                        cols,
                        kind_grid,
                        fixed_vals,
                        q_source,
                        u_vel,
                        v_vel,
                        phi,
                        d_ew,
                        d_ns,
                        area,
                        rho_dy,
                        rho_dx,
                        omega,
                        scheme,
                        half_cell_wall,
                        &mut max_delta,
                        &mut sq_sum,
                        &mut active_cnt,
                    );
                    c += 2;
                }
            }
        }
    }

    let l2_residual = if active_cnt > 0.0 {
        (sq_sum / active_cnt).sqrt()
    } else {
        0.0
    };
    SimdStepMetrics {
        max_delta,
        l2_residual,
    }
}

/// Kernel vetorizado WebAssembly SIMD128 (`f64x2`) para Red-Black SOR.
/// Processa pares independentes de células internas da mesma paridade `(r, c)` e `(r, c + 2)`
/// em paralelo usando registradores `v128` (`f64x2`).
#[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
#[allow(clippy::too_many_arguments)]
pub fn sor_step_batch_simd128(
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
) -> SimdStepMetrics {
    use core::arch::wasm32::*;

    let d_ew = gamma * dy / dx;
    let d_ns = gamma * dx / dy;
    let area = dx * dy;
    let rho_dy = rho * dy;
    let rho_dx = rho * dx;

    let d_ew_v = f64x2_splat(d_ew);
    let d_ns_v = f64x2_splat(d_ns);
    let area_v = f64x2_splat(area);
    let rho_dy_v = f64x2_splat(rho_dy);
    let rho_dx_v = f64x2_splat(rho_dx);
    let omega_v = f64x2_splat(omega);
    let zero_v = f64x2_splat(0.0);
    let half_v = f64x2_splat(0.5);
    let eps_v = f64x2_splat(1e-12);

    let mut max_delta = 0.0_f64;
    let mut sq_sum = 0.0_f64;
    let mut active_cnt = 0.0_f64;

    #[inline(always)]
    fn all_fluid_stencil(kind_grid: &[u8], idx: usize, cols: usize) -> bool {
        kind_grid[idx] == 0
            && kind_grid[idx - 1] == 0
            && kind_grid[idx + 1] == 0
            && kind_grid[idx - cols] == 0
            && kind_grid[idx + cols] == 0
    }

    for _ in 0..iterations {
        max_delta = 0.0;
        sq_sum = 0.0;
        active_cnt = 0.0;

        for parity in 0..=1 {
            for r in 0..rows {
                let c_start = (parity ^ (r & 1)) & 1;

                // Bordas superior/inferior ou malhas pequenas usam caminho escalar exato
                if r == 0 || r + 1 >= rows || cols < 3 {
                    let mut c = c_start;
                    while c < cols {
                        step_single_cell(
                            r,
                            c,
                            rows,
                            cols,
                            kind_grid,
                            fixed_vals,
                            q_source,
                            u_vel,
                            v_vel,
                            phi,
                            d_ew,
                            d_ns,
                            area,
                            rho_dy,
                            rho_dx,
                            omega,
                            scheme,
                            half_cell_wall,
                            &mut max_delta,
                            &mut sq_sum,
                            &mut active_cnt,
                        );
                        c += 2;
                    }
                    continue;
                }

                let mut c = c_start;
                if c == 0 {
                    step_single_cell(
                        r,
                        0,
                        rows,
                        cols,
                        kind_grid,
                        fixed_vals,
                        q_source,
                        u_vel,
                        v_vel,
                        phi,
                        d_ew,
                        d_ns,
                        area,
                        rho_dy,
                        rho_dx,
                        omega,
                        scheme,
                        half_cell_wall,
                        &mut max_delta,
                        &mut sq_sum,
                        &mut active_cnt,
                    );
                    c += 2;
                }

                while c + 2 < cols - 1 {
                    let idx0 = r * cols + c;
                    let idx1 = idx0 + 2;

                    if all_fluid_stencil(kind_grid, idx0, cols)
                        && all_fluid_stencil(kind_grid, idx1, cols)
                    {
                        let u_v = f64x2(u_vel[idx0], u_vel[idx1]);
                        let v_v = f64x2(v_vel[idx0], v_vel[idx1]);

                        let f_w = f64x2_mul(rho_dy_v, u_v);
                        let f_e = f64x2_sub(zero_v, f_w);
                        let f_n = f64x2_sub(zero_v, f64x2_mul(rho_dx_v, v_v));
                        let f_s = f64x2_mul(rho_dx_v, v_v);

                        let (a_w, a_e, a_n, a_s) = match scheme {
                            0 => (d_ew_v, d_ew_v, d_ns_v, d_ns_v),
                            1 => (
                                f64x2_add(d_ew_v, f64x2_max(f_w, zero_v)),
                                f64x2_add(d_ew_v, f64x2_max(f_e, zero_v)),
                                f64x2_add(d_ns_v, f64x2_max(f_n, zero_v)),
                                f64x2_add(d_ns_v, f64x2_max(f_s, zero_v)),
                            ),
                            _ => (
                                f64x2_max(
                                    f64x2_max(f_w, f64x2_add(d_ew_v, f64x2_mul(half_v, f_w))),
                                    zero_v,
                                ),
                                f64x2_max(
                                    f64x2_max(f_e, f64x2_add(d_ew_v, f64x2_mul(half_v, f_e))),
                                    zero_v,
                                ),
                                f64x2_max(
                                    f64x2_max(f_n, f64x2_add(d_ns_v, f64x2_mul(half_v, f_n))),
                                    zero_v,
                                ),
                                f64x2_max(
                                    f64x2_max(f_s, f64x2_add(d_ns_v, f64x2_mul(half_v, f_s))),
                                    zero_v,
                                ),
                            ),
                        };

                        let phi_w = f64x2(phi[idx0 - 1], phi[idx1 - 1]);
                        let phi_e = f64x2(phi[idx0 + 1], phi[idx1 + 1]);
                        let phi_n = f64x2(phi[idx0 - cols], phi[idx1 - cols]);
                        let phi_s = f64x2(phi[idx0 + cols], phi[idx1 + cols]);
                        let q_v = f64x2(q_source[idx0], q_source[idx1]);

                        let sum_a = f64x2_add(f64x2_add(f64x2_add(a_w, a_e), a_n), a_s);
                        let a_p = f64x2_max(sum_a, eps_v);

                        let rhs_we =
                            f64x2_add(f64x2_mul(a_w, phi_w), f64x2_mul(a_e, phi_e));
                        let rhs_ns =
                            f64x2_add(f64x2_mul(a_n, phi_n), f64x2_mul(a_s, phi_s));
                        let sum_rhs = f64x2_add(
                            f64x2_add(rhs_we, rhs_ns),
                            f64x2_mul(q_v, area_v),
                        );

                        let phi_gs = f64x2_div(sum_rhs, a_p);
                        let old_v = f64x2(phi[idx0], phi[idx1]);
                        let new_v = f64x2_add(
                            old_v,
                            f64x2_mul(omega_v, f64x2_sub(phi_gs, old_v)),
                        );
                        let diff_v = f64x2_abs(f64x2_sub(new_v, old_v));

                        let n0 = f64x2_extract_lane::<0>(new_v);
                        let n1 = f64x2_extract_lane::<1>(new_v);
                        let d0 = f64x2_extract_lane::<0>(diff_v);
                        let d1 = f64x2_extract_lane::<1>(diff_v);

                        phi[idx0] = n0;
                        phi[idx1] = n1;
                        if d0 > max_delta {
                            max_delta = d0;
                        }
                        if d1 > max_delta {
                            max_delta = d1;
                        }
                        sq_sum += d0 * d0 + d1 * d1;
                        active_cnt += 2.0;
                    } else {
                        step_single_cell(
                            r,
                            c,
                            rows,
                            cols,
                            kind_grid,
                            fixed_vals,
                            q_source,
                            u_vel,
                            v_vel,
                            phi,
                            d_ew,
                            d_ns,
                            area,
                            rho_dy,
                            rho_dx,
                            omega,
                            scheme,
                            half_cell_wall,
                            &mut max_delta,
                            &mut sq_sum,
                            &mut active_cnt,
                        );
                        step_single_cell(
                            r,
                            c + 2,
                            rows,
                            cols,
                            kind_grid,
                            fixed_vals,
                            q_source,
                            u_vel,
                            v_vel,
                            phi,
                            d_ew,
                            d_ns,
                            area,
                            rho_dy,
                            rho_dx,
                            omega,
                            scheme,
                            half_cell_wall,
                            &mut max_delta,
                            &mut sq_sum,
                            &mut active_cnt,
                        );
                    }
                    c += 4;
                }

                while c < cols {
                    step_single_cell(
                        r,
                        c,
                        rows,
                        cols,
                        kind_grid,
                        fixed_vals,
                        q_source,
                        u_vel,
                        v_vel,
                        phi,
                        d_ew,
                        d_ns,
                        area,
                        rho_dy,
                        rho_dx,
                        omega,
                        scheme,
                        half_cell_wall,
                        &mut max_delta,
                        &mut sq_sum,
                        &mut active_cnt,
                    );
                    c += 2;
                }
            }
        }
    }

    let l2_residual = if active_cnt > 0.0 {
        (sq_sum / active_cnt).sqrt()
    } else {
        0.0
    };
    SimdStepMetrics {
        max_delta,
        l2_residual,
    }
}

/// Despacha automaticamente para `sor_step_batch_simd128` em `wasm32 + simd128`
/// ou para o fallback escalar nos demais targets.
#[allow(clippy::too_many_arguments)]
pub fn sor_step_batch_dispatch(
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
) -> SimdStepMetrics {
    #[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
    {
        sor_step_batch_simd128(
            rows,
            cols,
            kind_grid,
            fixed_vals,
            q_source,
            u_vel,
            v_vel,
            phi,
            dx,
            dy,
            gamma,
            rho,
            omega,
            scheme,
            half_cell_wall,
            iterations,
        )
    }
    #[cfg(not(all(target_arch = "wasm32", target_feature = "simd128")))]
    {
        sor_step_batch_scalar(
            rows,
            cols,
            kind_grid,
            fixed_vals,
            q_source,
            u_vel,
            v_vel,
            phi,
            dx,
            dy,
            gamma,
            rho,
            omega,
            scheme,
            half_cell_wall,
            iterations,
        )
    }
}

/// Calcula normas `(L2, L_inf)` da diferença `a - b` com vetorização `f64x2` em `wasm32 + simd128`.
pub fn l2_linf_diff(a: &[f64], b: &[f64]) -> (f64, f64) {
    let n = a.len().min(b.len());
    if n == 0 {
        return (0.0, 0.0);
    }

    #[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
    {
        use core::arch::wasm32::*;
        let mut i = 0_usize;
        let mut sq_acc = f64x2_splat(0.0);
        let mut max_acc = f64x2_splat(0.0);

        while i + 2 <= n {
            // SAFETY: `i + 2 <= n` garante leitura válida de 2 `f64` (16 bytes) em `a` e `b`;
            // `v128_load` suporta ponteiros desalinhados na especificação WebAssembly SIMD128.
            let va = unsafe { v128_load(a.as_ptr().add(i) as *const v128) };
            let vb = unsafe { v128_load(b.as_ptr().add(i) as *const v128) };
            let diff = f64x2_abs(f64x2_sub(va, vb));
            sq_acc = f64x2_add(sq_acc, f64x2_mul(diff, diff));
            max_acc = f64x2_max(max_acc, diff);
            i += 2;
        }

        let mut sq_sum = f64x2_extract_lane::<0>(sq_acc) + f64x2_extract_lane::<1>(sq_acc);
        let mut l_inf = f64x2_extract_lane::<0>(max_acc).max(f64x2_extract_lane::<1>(max_acc));

        while i < n {
            let d = (a[i] - b[i]).abs();
            sq_sum += d * d;
            if d > l_inf {
                l_inf = d;
            }
            i += 1;
        }
        ((sq_sum / (n as f64)).sqrt(), l_inf)
    }

    #[cfg(not(all(target_arch = "wasm32", target_feature = "simd128")))]
    {
        let mut sq_sum = 0.0_f64;
        let mut l_inf = 0.0_f64;
        for i in 0..n {
            let d = (a[i] - b[i]).abs();
            sq_sum += d * d;
            if d > l_inf {
                l_inf = d;
            }
        }
        ((sq_sum / (n as f64)).sqrt(), l_inf)
    }
}
