import React, { useCallback, useMemo, useState } from 'react';
import { CellKind } from '@aether/shared-types';
import { useCFDStore } from '@/app/store/useCFDStore';
import { colToExcelLabel } from '@/engines/cfd/formulaInspector';

export interface CFDGridCellCoords {
  row: number;
  col: number;
}

export interface UseCFDGridKeyboardNavOptions {
  /** Quantidade de linhas da grade (padrão: `mesh.rows` do `useCFDStore`). */
  rows?: number;
  /** Quantidade de colunas da grade (padrão: `mesh.cols` do `useCFDStore`). */
  cols?: number;
  /** Célula selecionada controlada externamente (padrão: `useCFDStore.selectedCell`). */
  selectedCell?: CFDGridCellCoords;
  /** Callback ao mover a seleção para `(row, col)` (padrão: `useCFDStore.selectCell`). */
  onSelectCell?: (row: number, col: number) => void;
  /** Callback acionado via `Space` na célula atual (padrão: inspeciona no modo `INSPECT` ou aplica ferramenta de pintura). */
  onActivateCell?: (row: number, col: number) => void;
  /** Habilita/desabilita a navegação por teclado (padrão: `true`). */
  enabled?: boolean;
  /** Faz wrap nas bordas da grade ao navegar com setas (padrão: `false`). */
  wrap?: boolean;
  /** Pula células com máscara `VOID_MASK` ao mover pelas setas (padrão: `false`). */
  skipVoidCells?: boolean;
}

export interface UseCFDGridKeyboardNavResult {
  selectedCell: CFDGridCellCoords;
  /** Referência estilo Excel + coordenadas matriciais, ex: `B6 (R5, C1)`. */
  cellRefLabel: string;
  /** Texto acessível para `aria-live="polite"` descrevendo célula e valor atual. */
  announcement: string;
  /** Move explicitamente a seleção para `(row, col)` respeitando os limites da grade. */
  moveToCell: (row: number, col: number) => void;
  /** Handler reutilizável para eventos de teclado React ou DOM nativos. */
  handleKeyDown: (e: React.KeyboardEvent<HTMLElement> | KeyboardEvent) => void;
  /** Atributos ARIA e `onKeyDown` prontos para aplicar no `<canvas>` ou container `role="grid"`. */
  gridProps: {
    role: 'grid';
    tabIndex: number;
    'aria-rowcount': number;
    'aria-colcount': number;
    'aria-label': string;
    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => void;
  };
}

function clampCoord(value: number, maxExclusive: number): number {
  if (maxExclusive <= 0) return 0;
  return Math.max(0, Math.min(maxExclusive - 1, value));
}

function describeCellKind(kind: CellKind | undefined): string {
  switch (kind) {
    case CellKind.VOID_MASK:
      return 'VOID';
    case CellKind.SOLID_DIRICHLET:
      return 'Sólido Dirichlet';
    case CellKind.BOUNDARY_DIRICHLET:
      return 'Contorno Dirichlet';
    case CellKind.BOUNDARY_NEUMANN_SYMMETRY:
      return 'Simetria Neumann';
    case CellKind.BOUNDARY_OUTLET:
      return 'Outlet';
    case CellKind.FLUID_INTERIOR:
    default:
      return 'Fluido Interior';
  }
}

function isEditableEventTarget(target: EventTarget | null): boolean {
  if (typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

/**
 * Hook acessível de navegação célula-a-célula `(r, c)` para o modo Formula X-Ray
 * do CFD Digital Twin Studio.
 *
 * Atalhos suportados:
 * - `ArrowUp` / `ArrowDown` / `ArrowLeft` / `ArrowRight`: navega `(r, c)` célula a célula
 * - `Home` / `End`: vai para primeira/última coluna da linha atual (`Ctrl/Meta+Home|End` vai para `(0,0)` / `(rows-1, cols-1)`)
 * - `Space`: inspeciona/ativa a célula focada no Formula X-Ray (ou aplica a ferramenta ativa)
 */
export function useCFDGridKeyboardNav(
  options: UseCFDGridKeyboardNavOptions = {}
): UseCFDGridKeyboardNavResult {
  const {
    rows: rowsProp,
    cols: colsProp,
    selectedCell: selectedCellProp,
    onSelectCell,
    onActivateCell,
    enabled = true,
    wrap = false,
    skipVoidCells = false,
  } = options;

  const mesh = useCFDStore((s) => s.mesh);
  const scalarField = useCFDStore((s) => s.scalarField);
  const storeSelectedCell = useCFDStore((s) => s.selectedCell);
  const paintTool = useCFDStore((s) => s.paintTool);
  const storeSelectCell = useCFDStore((s) => s.selectCell);
  const storePaintCell = useCFDStore((s) => s.paintCell);

  const rows = Math.max(1, rowsProp ?? mesh.rows);
  const cols = Math.max(1, colsProp ?? mesh.cols);
  const activeCell = selectedCellProp ?? storeSelectedCell;
  const currentRow = clampCoord(activeCell.row, rows);
  const currentCol = clampCoord(activeCell.col, cols);

  const [activationNonce, setActivationNonce] = useState(0);

  const cellCode = `${colToExcelLabel(currentCol)}${currentRow + 1}`;
  const cellRefLabel = `${cellCode} (R${currentRow}, C${currentCol})`;

  const buildAnnouncement = useCallback(
    (r: number, c: number, activated = false): string => {
      const code = `${colToExcelLabel(c)}${r + 1}`;
      const idx = r * mesh.cols + c;
      const hasMeshCell = r >= 0 && r < mesh.rows && c >= 0 && c < mesh.cols;
      const kind = hasMeshCell ? (mesh.kindGrid[idx] as CellKind) : undefined;
      const val = hasMeshCell ? scalarField[idx] : NaN;
      const valueText =
        kind === CellKind.VOID_MASK || !Number.isFinite(val)
          ? 'VOID'
          : val.toFixed(4);
      const prefix = activated ? 'Formula X-Ray inspecionada: ' : 'Célula ';
      return `${prefix}${code} (R${r}, C${c}), ${describeCellKind(kind)}, φ = ${valueText}`;
    },
    [mesh.cols, mesh.kindGrid, mesh.rows, scalarField]
  );

  const announcement = useMemo(
    () => buildAnnouncement(currentRow, currentCol, activationNonce > 0),
    [activationNonce, buildAnnouncement, currentCol, currentRow]
  );

  const commitSelection = useCallback(
    (row: number, col: number) => {
      const nextRow = clampCoord(row, rows);
      const nextCol = clampCoord(col, cols);
      if (onSelectCell) {
        onSelectCell(nextRow, nextCol);
      } else {
        storeSelectCell(nextRow, nextCol);
      }
    },
    [cols, onSelectCell, rows, storeSelectCell]
  );

  const stepDirection = useCallback(
    (dRow: number, dCol: number): CFDGridCellCoords => {
      const maxSteps = skipVoidCells ? rows * cols : 1;
      let r = currentRow;
      let c = currentCol;

      for (let step = 0; step < maxSteps; step++) {
        let nextR = r + dRow;
        let nextC = c + dCol;

        if (wrap) {
          nextR = (nextR + rows) % rows;
          nextC = (nextC + cols) % cols;
        } else {
          nextR = clampCoord(nextR, rows);
          nextC = clampCoord(nextC, cols);
          if (nextR === r && nextC === c) {
            return { row: r, col: c };
          }
        }

        r = nextR;
        c = nextC;

        if (!skipVoidCells) {
          return { row: r, col: c };
        }

        const inStoreBounds = r < mesh.rows && c < mesh.cols;
        if (!inStoreBounds || mesh.kindGrid[r * mesh.cols + c] !== CellKind.VOID_MASK) {
          return { row: r, col: c };
        }
      }

      return { row: currentRow, col: currentCol };
    },
    [cols, currentCol, currentRow, mesh.cols, mesh.kindGrid, mesh.rows, rows, skipVoidCells, wrap]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLElement> | KeyboardEvent) => {
      if (!enabled) return;
      if (e.altKey) return;
      if (isEditableEventTarget(e.target)) return;

      const key = e.key;

      switch (key) {
        case 'ArrowUp': {
          e.preventDefault();
          const next = stepDirection(-1, 0);
          commitSelection(next.row, next.col);
          return;
        }
        case 'ArrowDown': {
          e.preventDefault();
          const next = stepDirection(1, 0);
          commitSelection(next.row, next.col);
          return;
        }
        case 'ArrowLeft': {
          e.preventDefault();
          const next = stepDirection(0, -1);
          commitSelection(next.row, next.col);
          return;
        }
        case 'ArrowRight': {
          e.preventDefault();
          const next = stepDirection(0, 1);
          commitSelection(next.row, next.col);
          return;
        }
        case 'Home': {
          e.preventDefault();
          if (e.ctrlKey || e.metaKey) {
            commitSelection(0, 0);
          } else {
            commitSelection(currentRow, 0);
          }
          return;
        }
        case 'End': {
          e.preventDefault();
          if (e.ctrlKey || e.metaKey) {
            commitSelection(rows - 1, cols - 1);
          } else {
            commitSelection(currentRow, cols - 1);
          }
          return;
        }
        case ' ':
        case 'Spacebar': {
          e.preventDefault();
          setActivationNonce((n) => n + 1);
          if (onActivateCell) {
            onActivateCell(currentRow, currentCol);
          } else if (paintTool !== 'INSPECT') {
            storePaintCell(currentRow, currentCol);
          } else {
            commitSelection(currentRow, currentCol);
          }
          return;
        }
      }
    },
    [
      cols,
      commitSelection,
      currentCol,
      currentRow,
      enabled,
      onActivateCell,
      paintTool,
      rows,
      stepDirection,
      storePaintCell,
    ]
  );

  const gridProps = useMemo(
    () => ({
      role: 'grid' as const,
      tabIndex: enabled ? 0 : -1,
      'aria-rowcount': rows,
      'aria-colcount': cols,
      'aria-label': `Grade Interativa 2D CFD Digital Twin — Célula selecionada ${cellRefLabel}`,
      onKeyDown: handleKeyDown as (e: React.KeyboardEvent<HTMLElement>) => void,
    }),
    [cellRefLabel, cols, enabled, handleKeyDown, rows]
  );

  return {
    selectedCell: { row: currentRow, col: currentCol },
    cellRefLabel,
    announcement,
    moveToCell: commitSelection,
    handleKeyDown,
    gridProps,
  };
}
