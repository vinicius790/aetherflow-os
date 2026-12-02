from __future__ import annotations
import numpy as np
from scipy.sparse import lil_matrix
from scipy.sparse.linalg import spsolve

CELL_FLUID = 0
CELL_VOID = 1
CELL_SOLID_DIRICHLET = 2
CELL_BOUNDARY_DIRICHLET = 3
CELL_SYMMETRY = 4
CELL_OUTLET = 5


def solve_fvm_sparse_2d(
    rows: int,
    cols: int,
    kind_grid: list[int],
    fixed_values: list[float],
    heat_source_q: list[float],
    u_vel: list[float],
    v_vel: list[float],
    dx: float,
    dy: float,
    gamma: float,
    rho: float,
    scheme: str = "FVM_UPWIND",
    half_cell_wall: bool = True,
) -> dict:
    """
    Monta e resolve o sistema linear esparso A * phi = b via SciPy CSR spsolve
    para malhas de alta resolução (até 512x512) garantindo exatidão de máquina.
    """
    n = rows * cols
    A = lil_matrix((n, n), dtype=np.float64)
    b = np.zeros(n, dtype=np.float64)

    d_ew = gamma * dy / dx
    d_ns = gamma * dx / dy

    for r in range(rows):
        for c in range(cols):
            idx = r * cols + c
            k = kind_grid[idx]

            if k in (CELL_SOLID_DIRICHLET, CELL_BOUNDARY_DIRICHLET):
                A[idx, idx] = 1.0
                b[idx] = fixed_values[idx]
                continue
            if k == CELL_VOID:
                A[idx, idx] = 1.0
                b[idx] = 0.0
                continue

            u_p = u_vel[idx]
            v_p = v_vel[idx]
            dirs = [
                (r, c - 1, d_ew, rho * u_p * dy),
                (r, c + 1, d_ew, -rho * u_p * dy),
                (r - 1, c, d_ns, -rho * v_p * dx),
                (r + 1, c, d_ns, rho * v_p * dx),
            ]

            sum_a = 0.0
            rhs = heat_source_q[idx] * dx * dy

            for nr, nc, d_base, f_in in dirs:
                if nr < 0 or nr >= rows or nc < 0 or nc >= cols:
                    continue
                n_idx = nr * cols + nc
                nk = kind_grid[n_idx]
                if nk in (CELL_VOID, CELL_SYMMETRY, CELL_OUTLET):
                    continue

                is_wall = nk in (CELL_SOLID_DIRICHLET, CELL_BOUNDARY_DIRICHLET)
                d_eff = 2.0 * d_base if (is_wall and half_cell_wall) else d_base

                if scheme == "LAPLACE_DIFFUSION":
                    a_nb = d_eff
                elif scheme == "FVM_HYBRID":
                    a_nb = max(f_in, d_eff + 0.5 * f_in, 0.0)
                else:
                    a_nb = d_eff + max(f_in, 0.0)

                sum_a += a_nb
                if is_wall:
                    rhs += a_nb * fixed_values[n_idx]
                else:
                    A[idx, n_idx] = -a_nb

            A[idx, idx] = max(sum_a, 1e-12)
            b[idx] = rhs

    phi = spsolve(A.tocsr(), b)
    active_vals = [
        float(phi[i])
        for i in range(n)
        if kind_grid[i] in (CELL_FLUID, CELL_SYMMETRY, CELL_OUTLET)
    ]

    return {
        "rows": rows,
        "cols": cols,
        "scalar_field": [round(float(x), 6) for x in phi],
        "active_count": len(active_vals),
        "min": min(active_vals) if active_vals else 0.0,
        "max": max(active_vals) if active_vals else 0.0,
        "mean": float(np.mean(active_vals)) if active_vals else 0.0,
    }
