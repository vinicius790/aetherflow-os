import { CellInspectionPayload, CFDMeshConfig } from '@aether/shared-types';
import { evaluateCellStencil } from './cfdTsFallback';

export function colToExcelLabel(colIndex: number): string {
  let n = colIndex + 1;
  let label = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    label = String.fromCharCode(65 + rem) + label;
    n = Math.floor((n - 1) / 26);
  }
  return label;
}

export function buildCellInspection(
  mesh: CFDMeshConfig,
  phi: Float64Array,
  row: number,
  col: number
): CellInspectionPayload {
  const { aP, sourceSu, neighbors, isConcaveCornerAdjacent } = evaluateCellStencil(
    mesh,
    phi,
    row,
    col
  );
  const activeTerms = neighbors.filter((n) => n.totalCoeffA > 0);
  const cellRef = (r: number, c: number) => `${colToExcelLabel(c)}${r + 1}`;

  const numParts = activeTerms.map((n) => {
    const Dstr = n.boundaryType === 'DIRICHLET_2D' ? '2*$D$' : '$D$';
    const fTerm =
      mesh.physics.scheme === 'LAPLACE_DIFFUSION'
        ? Dstr
        : `(${Dstr}+MAX(${n.convectiveFluxF >= 0 ? 'F' : '-F'}_${n.direction},0))`;
    return `${cellRef(n.row, n.col)}*${fTerm}`;
  });

  if (Math.abs(sourceSu) > 1e-9) {
    numParts.push(`(${sourceSu.toFixed(3)})`);
  }

  const denParts = activeTerms.map((n) => {
    const Dstr = n.boundaryType === 'DIRICHLET_2D' ? '2*$D$' : '$D$';
    return mesh.physics.scheme === 'LAPLACE_DIFFUSION'
      ? Dstr
      : `(${Dstr}+MAX(${n.convectiveFluxF >= 0 ? 'F' : '-F'}_${n.direction},0))`;
  });

  const excelFormulaColored =
    activeTerms.length > 0
      ? `=(${numParts.join(' + ')}) / (${denParts.join(' + ')})`
      : `=${(phi[row * mesh.cols + col] ?? 0).toFixed(4)}`;

  const latexTerms = activeTerms
    .map((n) => `${n.totalCoeffA.toFixed(3)}\\,\\phi_{${n.direction}}`)
    .join(' + ');

  const currentValue = phi[row * mesh.cols + col] ?? 0;
  const latexEquation =
    activeTerms.length > 0
      ? `\\phi_{${row},${col}} = \\frac{${latexTerms}${
          Math.abs(sourceSu) > 1e-9 ? ` + ${sourceSu.toFixed(3)}` : ''
        }}{${aP.toFixed(3)}} = ${currentValue.toFixed(4)}`
      : `\\phi_{${row},${col}} = ${currentValue.toFixed(4)}`;

  return {
    row,
    col,
    cellKind: mesh.kindGrid[row * mesh.cols + col],
    currentValue,
    centralCoeffAP: aP,
    sourceTermSu: sourceSu,
    neighbors,
    excelFormulaColored,
    latexEquation,
    isConcaveCornerAdjacent,
  };
}
