use cfd_solver_wasm::sor_step_batch;

#[path = "../src/mesh.rs"]
pub mod mesh;
#[path = "../src/velocity_projection.rs"]
pub mod velocity_projection;
#[path = "../src/diagnostics.rs"]
pub mod diagnostics;
#[path = "../src/simd_kernel.rs"]
pub mod simd_kernel;

use diagnostics::{compute_field_diagnostics, compute_step_residuals};
use mesh::{
    create_bluff_square_body, create_cavity_double_slip, create_l_shape_conduction, CellKind,
};
use simd_kernel::{l2_linf_diff, sor_step_batch_dispatch};
use velocity_projection::{
    apply_potential_velocity_to_mesh, compute_max_divergence, project_velocity_chorin,
    solve_divergence_free_velocity_field,
};

#[test]
fn l_shape_laplace_convergence_and_flux_conservation() {
    let m = create_l_shape_conduction(1);
    let mut phi = m.initialize_scalar_field(0.0);

    let res = sor_step_batch(
        m.rows,
        m.cols,
        &m.kind_grid,
        &m.fixed_values,
        &m.q_source,
        &m.u_vel,
        &m.v_vel,
        &mut phi,
        m.dx,
        m.dy,
        m.gamma,
        m.rho,
        m.omega,
        m.scheme,
        m.half_cell_wall,
        800,
    );

    let max_delta = res[0];
    let l2 = res[1];
    assert!(max_delta < 1e-7, "L-shape max_delta too high: {max_delta}");
    assert!(l2 < 1e-7, "L-shape L2 residual too high: {l2}");

    let diag = compute_field_diagnostics(&m, &phi);
    assert!(diag.min >= 0.0 - 1e-9, "min below 0: {}", diag.min);
    assert!(diag.max <= 200.0 + 1e-9, "max above 200: {}", diag.max);
    assert!(
        diag.global_flux_imbalance_pct < 0.5,
        "global flux imbalance too high: {}%",
        diag.global_flux_imbalance_pct
    );
    assert!(
        diag.residual_linf < 1e-6,
        "equation residual Linf too high: {}",
        diag.residual_linf
    );

    // Gradiente esperado próximo à parede quente (200°C) e ao canto frio (0°C)
    let near_warm_wall = phi[6 * m.cols + 1];
    let near_cold_corner = phi[10 * m.cols + 10];
    assert!(
        near_warm_wall > 155.0,
        "expected > 155 near warm wall, got {near_warm_wall}"
    );
    assert!(
        near_cold_corner < 15.0,
        "expected < 15 near cold corner, got {near_cold_corner}"
    );
}

#[test]
fn l_shape_laplace_monotonic_decay_and_refined_grid() {
    let m = create_l_shape_conduction(2);
    let mut phi = m.initialize_scalar_field(0.0);

    let r1 = sor_step_batch(
        m.rows,
        m.cols,
        &m.kind_grid,
        &m.fixed_values,
        &m.q_source,
        &m.u_vel,
        &m.v_vel,
        &mut phi,
        m.dx,
        m.dy,
        m.gamma,
        m.rho,
        m.omega,
        m.scheme,
        m.half_cell_wall,
        80,
    );
    let phi_prev = phi.clone();
    let r2 = sor_step_batch(
        m.rows,
        m.cols,
        &m.kind_grid,
        &m.fixed_values,
        &m.q_source,
        &m.u_vel,
        &m.v_vel,
        &mut phi,
        m.dx,
        m.dy,
        m.gamma,
        m.rho,
        m.omega,
        m.scheme,
        m.half_cell_wall,
        1200,
    );

    assert!(r2[0] < r1[0], "expected monotonic L_inf reduction: {} vs {}", r2[0], r1[0]);
    assert!(r2[1] < r1[1], "expected monotonic L2 reduction: {} vs {}", r2[1], r1[1]);
    assert!(r2[0] < 1e-6, "refined L-shape did not converge: {}", r2[0]);

    let step_res = compute_step_residuals(&phi_prev, &phi, &m.kind_grid);
    assert!(step_res.active_count > 0);
    assert!(step_res.l2 > 0.0);

    let diag = compute_field_diagnostics(&m, &phi);
    assert!(diag.min >= -1e-9 && diag.max <= 200.0 + 1e-9);
}

#[test]
fn cavity_double_slip_upwind_boundedness_0_1() {
    let m = create_cavity_double_slip();
    let mut phi = m.initialize_scalar_field(0.0);

    let res = sor_step_batch(
        m.rows,
        m.cols,
        &m.kind_grid,
        &m.fixed_values,
        &m.q_source,
        &m.u_vel,
        &m.v_vel,
        &mut phi,
        m.dx,
        m.dy,
        m.gamma,
        m.rho,
        m.omega,
        m.scheme,
        m.half_cell_wall,
        600,
    );

    assert!(res[0] < 1e-5, "cavity max_delta too high: {}", res[0]);

    let diag = compute_field_diagnostics(&m, &phi);
    assert_eq!(diag.active_count, 256, "expected 16x16 interior fluid cells");
    assert!(diag.max_peclet > 0.0, "expected positive Peclet number");

    for (i, &k) in m.kind_grid.iter().enumerate() {
        if CellKind::from_u8(k) == CellKind::FluidInterior {
            assert!(
                phi[i] >= -1e-9 && phi[i] <= 1.0 + 1e-9,
                "Scarborough boundedness [0, 1] violated at cell {i}: {}",
                phi[i]
            );
        }
    }
}

#[test]
fn bluff_square_body_boundedness_0_1_and_wake() {
    let m = create_bluff_square_body();
    let mut phi = m.initialize_scalar_field(0.0);

    let res = sor_step_batch(
        m.rows,
        m.cols,
        &m.kind_grid,
        &m.fixed_values,
        &m.q_source,
        &m.u_vel,
        &m.v_vel,
        &mut phi,
        m.dx,
        m.dy,
        m.gamma,
        m.rho,
        m.omega,
        m.scheme,
        m.half_cell_wall,
        900,
    );

    assert!(res[0] < 1e-5, "bluff body max_delta too high: {}", res[0]);

    let diag = compute_field_diagnostics(&m, &phi);
    assert!(
        diag.min >= -1e-9 && diag.max <= 1.0 + 1e-9,
        "bluff body boundedness [0, 1] violated: min={}, max={}",
        diag.min,
        diag.max
    );

    let upstream = phi[11 * m.cols + 3];
    let wake_downstream = phi[11 * m.cols + 15];
    assert!(
        upstream > 0.75,
        "expected upstream phi > 0.75, got {upstream}"
    );
    assert!(
        wake_downstream < 0.35,
        "expected downstream wake phi < 0.35, got {wake_downstream}"
    );
}

#[test]
fn velocity_projection_potential_and_chorin_reduce_divergence() {
    let mut m = create_bluff_square_body();
    let vel = solve_divergence_free_velocity_field(&m, 1.0, 180);

    // Obstáculo sólido deve ter velocidade nula; entrada c=0 mantém u = inlet_u
    for r in 0..m.rows {
        assert!((vel.u_vel[r * m.cols] - 1.0).abs() < 1e-12);
        for c in 0..m.cols {
            let idx = r * m.cols + c;
            if CellKind::from_u8(m.kind_grid[idx]).is_blocked() {
                assert_eq!(vel.u_vel[idx], 0.0);
                assert_eq!(vel.v_vel[idx], 0.0);
            }
        }
    }

    let div_potential = compute_max_divergence(&m, &vel.u_vel, &vel.v_vel);
    assert!(
        div_potential < 0.5,
        "potential flow max divergence unexpectedly large: {div_potential}"
    );

    apply_potential_velocity_to_mesh(&mut m, 1.0, 180);

    // Perturba campo com fonte artificial de divergência e valida projeção de Chorin
    let mut u_star = m.u_vel.clone();
    let mut v_star = m.v_vel.clone();
    u_star[11 * m.cols + 20] += 1.5;
    v_star[10 * m.cols + 20] -= 1.2;

    let div_before = compute_max_divergence(&m, &u_star, &v_star);
    let div_after = project_velocity_chorin(&m, &mut u_star, &mut v_star, 0.05, 200);
    assert!(
        div_after < div_before * 0.1,
        "Chorin projection failed to damp divergence: before={div_before}, after={div_after}"
    );
}

#[test]
fn simd_dispatch_matches_lib_sor_step_batch() {
    let m = create_cavity_double_slip();
    let mut phi_ref = m.initialize_scalar_field(0.0);
    let mut phi_simd = phi_ref.clone();

    let ref_res = sor_step_batch(
        m.rows,
        m.cols,
        &m.kind_grid,
        &m.fixed_values,
        &m.q_source,
        &m.u_vel,
        &m.v_vel,
        &mut phi_ref,
        m.dx,
        m.dy,
        m.gamma,
        m.rho,
        m.omega,
        m.scheme,
        m.half_cell_wall,
        200,
    );

    let simd_res = sor_step_batch_dispatch(
        m.rows,
        m.cols,
        &m.kind_grid,
        &m.fixed_values,
        &m.q_source,
        &m.u_vel,
        &m.v_vel,
        &mut phi_simd,
        m.dx,
        m.dy,
        m.gamma,
        m.rho,
        m.omega,
        m.scheme,
        m.half_cell_wall,
        200,
    );

    let (l2_diff, linf_diff) = l2_linf_diff(&phi_ref, &phi_simd);
    assert!(l2_diff < 1e-12, "L2 mismatch: {l2_diff}");
    assert!(linf_diff < 1e-12, "Linf mismatch: {linf_diff}");
    assert!((ref_res[0] - simd_res.max_delta).abs() < 1e-12);
    assert!((ref_res[1] - simd_res.l2_residual).abs() < 1e-12);
}
