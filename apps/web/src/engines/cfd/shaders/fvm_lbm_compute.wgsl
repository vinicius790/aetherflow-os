// WebGPU Compute Shaders: FVM Red-Black SOR + Lattice Boltzmann D2Q9 (BGK + Bounce-Back)
struct SimUniforms {
  rows: u32,
  cols: u32,
  dx: f32,
  dy: f32,
  gamma: f32,
  rho: f32,
  omega_sor: f32,
  tau_lbm: f32,
  u_inlet: f32,
  parity: u32,
  scheme: u32,
  half_cell_wall: u32,
};

@group(0) @binding(0) var<uniform> u: SimUniforms;
@group(0) @binding(1) var<storage, read> kind_grid: array<u32>;
@group(0) @binding(2) var<storage, read> fixed_vals: array<f32>;
@group(0) @binding(3) var<storage, read> q_source: array<f32>;
@group(0) @binding(4) var<storage, read> vel_uv: array<vec2<f32>>;
@group(0) @binding(5) var<storage, read> phi_in: array<f32>;
@group(0) @binding(6) var<storage, read_write> phi_out: array<f32>;

fn face_coeff(d_base: f32, f_in: f32, is_wall: bool) -> f32 {
  let d_eff = select(d_base, 2.0 * d_base, is_wall && u.half_cell_wall == 1u);
  if (u.scheme == 0u) {
    return d_eff;
  } else if (u.scheme == 1u) {
    return d_eff + max(f_in, 0.0);
  }
  return max(max(f_in, d_eff + 0.5 * f_in), 0.0);
}

@compute @workgroup_size(16, 16)
fn fvm_red_black_step(@builtin(global_invocation_id) gid: vec3<u32>) {
  let c = gid.x;
  let r = gid.y;
  if (r >= u.rows || c >= u.cols) { return; }

  let idx = r * u.cols + c;
  let k = kind_grid[idx];

  if (k == 2u || k == 3u) {
    phi_out[idx] = fixed_vals[idx];
    return;
  }
  if (k == 1u || ((r + c) & 1u) != u.parity) {
    phi_out[idx] = phi_in[idx];
    return;
  }

  let vel = vel_uv[idx];
  let d_ew = u.gamma * u.dy / u.dx;
  let d_ns = u.gamma * u.dx / u.dy;

  var sum_a: f32 = 0.0;
  var sum_rhs: f32 = 0.0;

  let offsets = array<vec2<i32>, 4>(
    vec2<i32>(0, -1),
    vec2<i32>(0,  1),
    vec2<i32>(-1, 0),
    vec2<i32>(1,  0)
  );
  let d_bases = array<f32, 4>(d_ew, d_ew, d_ns, d_ns);
  let f_ins = array<f32, 4>(
     u.rho * vel.x * u.dy,
    -u.rho * vel.x * u.dy,
    -u.rho * vel.y * u.dx,
     u.rho * vel.y * u.dx
  );

  for (var dir: u32 = 0u; dir < 4u; dir = dir + 1u) {
    let nr = i32(r) + offsets[dir].x;
    let nc = i32(c) + offsets[dir].y;
    if (nr < 0 || nr >= i32(u.rows) || nc < 0 || nc >= i32(u.cols)) { continue; }
    let n_idx = u32(nr) * u.cols + u32(nc);
    let nk = kind_grid[n_idx];
    if (nk == 1u || nk == 4u || nk == 5u) { continue; }

    let is_wall = (nk == 2u || nk == 3u);
    let a_nb = face_coeff(d_bases[dir], f_ins[dir], is_wall);
    let nb_val = select(phi_in[n_idx], fixed_vals[n_idx], is_wall);
    sum_a = sum_a + a_nb;
    sum_rhs = sum_rhs + a_nb * nb_val;
  }

  let phi_gs = (sum_rhs + q_source[idx] * u.dx * u.dy) / max(sum_a, 1e-7);
  let old_v = phi_in[idx];
  phi_out[idx] = old_v + u.omega_sor * (phi_gs - old_v);
}
