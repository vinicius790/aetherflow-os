from __future__ import annotations

from fastapi import APIRouter, HTTPException, status
from pydantic import Field, model_validator

from app.cfd.sparse_solver import solve_fvm_sparse_2d
from app.schemas.contracts import (
    CFDPhysicsParams,
    CFDPresetId,
    CfdSnapshotCreate,
    CfdSnapshotRecord,
    ContractModel,
    SolverScheme,
)

router = APIRouter(prefix="/api/v1/cfd", tags=["CFD Sparse Batch Solver"])


class SparseCfdRequest(ContractModel):
    rows: int = Field(ge=3, le=512)
    cols: int = Field(ge=3, le=512)
    kind_grid: list[int]
    fixed_values: list[float]
    heat_source_q: list[float]
    u_vel: list[float]
    v_vel: list[float]
    dx: float = Field(gt=0)
    dy: float = Field(gt=0)
    gamma: float = Field(gt=0)
    rho: float = Field(gt=0)
    scheme: SolverScheme = "FVM_UPWIND"
    half_cell_wall: bool = True

    @model_validator(mode="after")
    def validate_grid_lengths(self) -> SparseCfdRequest:
        expected = self.rows * self.cols
        arrays = {
            "kind_grid": self.kind_grid,
            "fixed_values": self.fixed_values,
            "heat_source_q": self.heat_source_q,
            "u_vel": self.u_vel,
            "v_vel": self.v_vel,
        }
        for name, values in arrays.items():
            if len(values) != expected:
                raise ValueError(
                    f"Field '{name}' length ({len(values)}) must equal rows*cols ({expected})"
                )
        return self


class SparseCfdResponse(ContractModel):
    rows: int
    cols: int
    scalar_field: list[float]
    active_count: int
    min: float
    max: float
    mean: float


class CfdPresetSummary(ContractModel):
    preset_id: CFDPresetId
    title: str
    description: str
    default_scheme: SolverScheme
    recommended_rows: int
    recommended_cols: int
    has_reentrant_singularity: bool = False


_PRESETS: list[CfdPresetSummary] = [
    CfdPresetSummary(
        preset_id="dc-hall-b-live",
        title="Hall-B Live AI Cluster (L-Wing)",
        description="Gêmeo térmico do corredor quente/frio com racks B200/H100 e recirculação em quina.",
        default_scheme="FVM_POWER_LAW",
        recommended_rows=28,
        recommended_cols=32,
        has_reentrant_singularity=True,
    ),
    CfdPresetSummary(
        preset_id="l-shape-conduction",
        title="L-Shape Plate Conduction (200°C/50°C)",
        description="Benchmark Laplace 2D em placa em L com singularidade de quina côncava Grisvard r^(2/3).",
        default_scheme="LAPLACE_DIFFUSION",
        recommended_rows=16,
        recommended_cols=16,
        has_reentrant_singularity=True,
    ),
    CfdPresetSummary(
        preset_id="cavity-double-slip",
        title="Cavity Flow Double Slip Wall (U,V + Upwind 2*D)",
        description="Escoamento em cavidade com paredes deslizantes e correção de meia-célula na parede.",
        default_scheme="FVM_UPWIND",
        recommended_rows=20,
        recommended_cols=20,
        has_reentrant_singularity=False,
    ),
    CfdPresetSummary(
        preset_id="bluff-square-body",
        title="Flow Over a Square Body (Inlet / Symmetry / Outlet / Wake)",
        description="Esteira térmica ao redor de pilar quadrado para comparação Upwind vs TVD Superbee.",
        default_scheme="TVD_SUPERBEE",
        recommended_rows=24,
        recommended_cols=36,
        has_reentrant_singularity=True,
    ),
]

_SNAPSHOTS: list[CfdSnapshotRecord] = [
    CfdSnapshotRecord(
        id="snap-hallb-001",
        datacenter_id="dc-east-01",
        preset_id="dc-hall-b-live",
        title="Hall-B Peak Thermal Baseline (Pre-CRAC Tuning)",
        author="CFD Worker",
        mesh_rows=28,
        mesh_cols=32,
        physics=CFDPhysicsParams(
            dx=0.25,
            dy=0.25,
            conductivity_or_gamma=0.085,
            density_rho=1.18,
            inlet_velocity_u=1.35,
            scheme="FVM_POWER_LAW",
        ),
        peak_scalar=84.7,
        mean_scalar=44.2,
        residual_l2=3.1e-7,
    ),
    CfdSnapshotRecord(
        id="snap-lshape-002",
        datacenter_id="dc-east-01",
        preset_id="l-shape-conduction",
        title="L-Shape Steel Plate Benchmark (1FB67001 Exact)",
        author="Elena Vance",
        mesh_rows=16,
        mesh_cols=16,
        physics=CFDPhysicsParams(
            dx=0.1,
            dy=0.1,
            conductivity_or_gamma=10.0,
            density_rho=1.0,
            inlet_velocity_u=0.0,
            scheme="LAPLACE_DIFFUSION",
        ),
        peak_scalar=200.0,
        mean_scalar=108.4,
        residual_l2=8.4e-10,
    ),
]


@router.post("/solve-batch", response_model=SparseCfdResponse)
async def solve_cfd_batch(req: SparseCfdRequest) -> SparseCfdResponse:
    """Resolve o sistema linear esparso A*phi=b via SciPy CSR spsolve em alta resolução."""
    result = solve_fvm_sparse_2d(
        rows=req.rows,
        cols=req.cols,
        kind_grid=req.kind_grid,
        fixed_values=req.fixed_values,
        heat_source_q=req.heat_source_q,
        u_vel=req.u_vel,
        v_vel=req.v_vel,
        dx=req.dx,
        dy=req.dy,
        gamma=req.gamma,
        rho=req.rho,
        scheme=req.scheme,
        half_cell_wall=req.half_cell_wall,
    )
    return SparseCfdResponse(**result)


@router.get("/presets", response_model=list[CfdPresetSummary])
async def list_cfd_presets() -> list[CfdPresetSummary]:
    """Lista os presets físicos canônicos suportados pelo CFD Digital Twin Studio."""
    return list(_PRESETS)


@router.get("/snapshots", response_model=list[CfdSnapshotRecord])
async def list_cfd_snapshots(preset_id: CFDPresetId | None = None) -> list[CfdSnapshotRecord]:
    """Lista snapshots convergidos do gêmeo digital CFD para auditoria e Diff Heatmap."""
    if preset_id is not None:
        return [snap for snap in _SNAPSHOTS if snap.preset_id == preset_id]
    return list(_SNAPSHOTS)


@router.post("/snapshots", response_model=CfdSnapshotRecord, status_code=status.HTTP_201_CREATED)
async def create_cfd_snapshot(req: CfdSnapshotCreate) -> CfdSnapshotRecord:
    """Registra um novo snapshot de simulação CFD."""
    snap = CfdSnapshotRecord(**req.model_dump())
    _SNAPSHOTS.insert(0, snap)
    return snap


@router.get("/snapshots/{snapshot_id}", response_model=CfdSnapshotRecord)
async def get_cfd_snapshot(snapshot_id: str) -> CfdSnapshotRecord:
    """Obtém detalhes de um snapshot CFD específico por ID."""
    for snap in _SNAPSHOTS:
        if str(snap.id) == snapshot_id:
            return snap
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Snapshot '{snapshot_id}' not found",
    )
