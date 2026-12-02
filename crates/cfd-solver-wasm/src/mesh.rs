use std::f64::consts::PI;

/// Tipo físico/numérico de cada célula da malha FVM/FDM 2D.
/// Os discriminantes correspondem exatamente aos códigos `u8` esperados por `sor_step_batch`.
#[repr(u8)]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CellKind {
    FluidInterior = 0,
    VoidMask = 1,
    SolidDirichlet = 2,
    BoundaryDirichlet = 3,
    BoundaryNeumannSymmetry = 4,
    BoundaryOutlet = 5,
}

impl CellKind {
    #[inline]
    pub const fn as_u8(self) -> u8 {
        self as u8
    }

    #[inline]
    pub const fn from_u8(value: u8) -> Self {
        match value {
            0 => Self::FluidInterior,
            1 => Self::VoidMask,
            2 => Self::SolidDirichlet,
            3 => Self::BoundaryDirichlet,
            4 => Self::BoundaryNeumannSymmetry,
            5 => Self::BoundaryOutlet,
            _ => Self::FluidInterior,
        }
    }

    #[inline]
    pub const fn is_dirichlet(self) -> bool {
        matches!(self, Self::SolidDirichlet | Self::BoundaryDirichlet)
    }

    #[inline]
    pub const fn is_blocked(self) -> bool {
        matches!(self, Self::VoidMask | Self::SolidDirichlet)
    }

    #[inline]
    pub const fn is_active(self) -> bool {
        matches!(
            self,
            Self::FluidInterior | Self::BoundaryNeumannSymmetry | Self::BoundaryOutlet
        )
    }

    #[inline]
    pub const fn is_zero_flux_boundary(self) -> bool {
        matches!(self, Self::BoundaryNeumannSymmetry | Self::BoundaryOutlet)
    }
}

impl From<CellKind> for u8 {
    #[inline]
    fn from(kind: CellKind) -> Self {
        kind as u8
    }
}

/// Esquemas de discretização convectivo-difusiva compatíveis com `sor_step_batch`.
#[repr(u8)]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SolverScheme {
    LaplaceDiffusion = 0,
    FvmUpwind = 1,
    FvmHybrid = 2,
}

impl SolverScheme {
    #[inline]
    pub const fn from_u8(value: u8) -> Self {
        match value {
            0 => Self::LaplaceDiffusion,
            1 => Self::FvmUpwind,
            _ => Self::FvmHybrid,
        }
    }
}

/// Configuração completa de malha cartesiana 2D e parâmetros físicos do solver.
#[derive(Debug, Clone)]
pub struct CfdMesh {
    pub preset_id: &'static str,
    pub rows: usize,
    pub cols: usize,
    pub kind_grid: Vec<u8>,
    pub fixed_values: Vec<f64>,
    pub q_source: Vec<f64>,
    pub u_vel: Vec<f64>,
    pub v_vel: Vec<f64>,
    pub dx: f64,
    pub dy: f64,
    pub gamma: f64,
    pub rho: f64,
    pub inlet_velocity_u: f64,
    pub omega: f64,
    pub scheme: u8,
    pub half_cell_wall: bool,
    pub convergence_tol: f64,
}

impl CfdMesh {
    #[inline]
    pub fn cell_count(&self) -> usize {
        self.rows * self.cols
    }

    #[inline]
    pub fn index(&self, row: usize, col: usize) -> usize {
        row * self.cols + col
    }

    #[inline]
    pub fn kind_at(&self, row: usize, col: usize) -> CellKind {
        CellKind::from_u8(self.kind_grid[self.index(row, col)])
    }

    /// Inicializa o campo escalar `phi` respeitando valores Dirichlet fixos e um valor inicial para células ativas.
    pub fn initialize_scalar_field(&self, default_interior: f64) -> Vec<f64> {
        let mut phi = vec![0.0; self.cell_count()];
        for i in 0..phi.len() {
            let kind = CellKind::from_u8(self.kind_grid[i]);
            if kind.is_dirichlet() {
                phi[i] = self.fixed_values[i];
            } else if kind == CellKind::VoidMask {
                phi[i] = 0.0;
            } else {
                phi[i] = default_interior;
            }
        }
        phi
    }
}

/// PRESET 1 — Placa em L (2D Steady-State Heat Conduction, Ref: 1FB67001).
/// Domínio 2L x 2L (L = 0.5 m), parede esquerda = 200 °C (cantos = 100 °C),
/// faces internas do recorte reentrante = 50 °C, demais bordas externas = 0 °C, k = 10 W/(m·K).
pub fn create_l_shape_conduction(subdivision: usize) -> CfdMesh {
    let sub = subdivision.max(1);
    let l_cells = 5 * sub;
    let rows = 2 * l_cells + 2;
    let cols = 2 * l_cells + 2;
    let total = rows * cols;

    let mut kind_grid = vec![CellKind::FluidInterior.as_u8(); total];
    let mut fixed_values = vec![0.0; total];
    let q_source = vec![0.0; total];
    let u_vel = vec![0.0; total];
    let v_vel = vec![0.0; total];

    let mid = 1 + l_cells;

    for r in 0..rows {
        for c in 0..cols {
            let i = r * cols + c;
            if r < mid && c > mid {
                kind_grid[i] = CellKind::VoidMask.as_u8();
                continue;
            }
            if (r == mid && c >= mid) || (c == mid && r <= mid) {
                kind_grid[i] = CellKind::BoundaryDirichlet.as_u8();
                fixed_values[i] = 50.0;
                continue;
            }
            if c == 0 {
                kind_grid[i] = CellKind::BoundaryDirichlet.as_u8();
                fixed_values[i] = if r == 0 || r == rows - 1 { 100.0 } else { 200.0 };
                continue;
            }
            if r == 0 || r == rows - 1 || c == cols - 1 {
                kind_grid[i] = CellKind::BoundaryDirichlet.as_u8();
                fixed_values[i] = 0.0;
            }
        }
    }

    CfdMesh {
        preset_id: "l-shape-conduction",
        rows,
        cols,
        kind_grid,
        fixed_values,
        q_source,
        u_vel,
        v_vel,
        dx: 0.1 / (sub as f64),
        dy: 0.1 / (sub as f64),
        gamma: 10.0,
        rho: 1.0,
        inlet_velocity_u: 0.0,
        omega: 1.65,
        scheme: SolverScheme::LaplaceDiffusion as u8,
        half_cell_wall: false,
        convergence_tol: 1e-7,
    }
}

/// PRESET 2 — Cavidade Double-Slip (Ref: 1CE1F232).
/// Malha 18x18 (16x16 = 256 células internas). Topo phi = 1 (u = +U),
/// base phi = 0 (u = -U), laterais phi = 0.5 com escoamento recirculante analítico.
pub fn create_cavity_double_slip() -> CfdMesh {
    let n = 18_usize;
    let total = n * n;
    let mut kind_grid = vec![CellKind::FluidInterior.as_u8(); total];
    let mut fixed_values = vec![0.0; total];
    let q_source = vec![0.0; total];
    let mut u_vel = vec![0.0; total];
    let mut v_vel = vec![0.0; total];

    let denom = (n - 1) as f64;
    for r in 0..n {
        let y_norm = 1.0 - (r as f64) / denom;
        for c in 0..n {
            let x_norm = (c as f64) / denom;
            let i = r * n + c;

            u_vel[i] = (PI * (1.0 - y_norm)).cos() * (PI * x_norm).sin();
            v_vel[i] = -(PI * x_norm).sin() * (2.0 * PI * y_norm).sin() * 0.65;

            if r == 0 {
                kind_grid[i] = CellKind::BoundaryDirichlet.as_u8();
                fixed_values[i] = 1.0;
                u_vel[i] = 1.0;
                v_vel[i] = 0.0;
            } else if r == n - 1 {
                kind_grid[i] = CellKind::BoundaryDirichlet.as_u8();
                fixed_values[i] = 0.0;
                u_vel[i] = -1.0;
                v_vel[i] = 0.0;
            } else if c == 0 || c == n - 1 {
                kind_grid[i] = CellKind::BoundaryDirichlet.as_u8();
                fixed_values[i] = 0.5;
                u_vel[i] = 0.0;
                v_vel[i] = 0.0;
            }
        }
    }

    CfdMesh {
        preset_id: "cavity-double-slip",
        rows: n,
        cols: n,
        kind_grid,
        fixed_values,
        q_source,
        u_vel,
        v_vel,
        dx: 0.063,
        dy: 0.063,
        gamma: 0.1,
        rho: 1.0,
        inlet_velocity_u: 1.0,
        omega: 0.9,
        scheme: SolverScheme::FvmUpwind as u8,
        half_cell_wall: true,
        convergence_tol: 1e-6,
    }
}

/// PRESET 3 — Escoamento sobre Corpo Rombudo Quadrado (Ref: 7758CAD6).
/// Canal 24x34 com Inlet (phi = 1), Outlet (dphi/dn = 0), Symmetry topo/base
/// e obstáculo sólido quadrado interno (phi = 0).
pub fn create_bluff_square_body() -> CfdMesh {
    let rows = 24_usize;
    let cols = 34_usize;
    let total = rows * cols;

    let mut kind_grid = vec![CellKind::FluidInterior.as_u8(); total];
    let mut fixed_values = vec![0.0; total];
    let q_source = vec![0.0; total];
    let mut u_vel = vec![1.0; total];
    let mut v_vel = vec![0.0; total];

    for r in 0..rows {
        for c in 0..cols {
            let i = r * cols + c;
            if c == 0 {
                kind_grid[i] = CellKind::BoundaryDirichlet.as_u8();
                fixed_values[i] = 1.0;
            } else if c == cols - 1 {
                kind_grid[i] = CellKind::BoundaryOutlet.as_u8();
            } else if r == 0 || r == rows - 1 {
                kind_grid[i] = CellKind::BoundaryNeumannSymmetry.as_u8();
            } else if (9..=14).contains(&r) && (8..=13).contains(&c) {
                kind_grid[i] = CellKind::SolidDirichlet.as_u8();
                fixed_values[i] = 0.0;
                u_vel[i] = 0.0;
                v_vel[i] = 0.0;
            }
        }
    }

    CfdMesh {
        preset_id: "bluff-square-body",
        rows,
        cols,
        kind_grid,
        fixed_values,
        q_source,
        u_vel,
        v_vel,
        dx: 0.05,
        dy: 0.05,
        gamma: 0.1,
        rho: 1.0,
        inlet_velocity_u: 1.0,
        omega: 0.95,
        scheme: SolverScheme::FvmUpwind as u8,
        half_cell_wall: true,
        convergence_tol: 1e-6,
    }
}
