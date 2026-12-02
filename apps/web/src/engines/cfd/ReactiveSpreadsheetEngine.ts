export type CellAddress = string;

interface AstNode {
  evaluate(ctx: EvalContext): number;
  collectRefs(out: Set<CellAddress>): void;
}

interface EvalContext {
  getValue(addr: CellAddress): number;
}

/**
 * Motor reativo de planilhas estilo Excel com suporte a referências circulares
 * usando Algoritmo de Tarjan (SCC) + Ordenação Topológica + Gauss-Seidel/SOR.
 */
export class ReactiveSpreadsheetEngine {
  private values = new Map<CellAddress, number>();
  private formulas = new Map<CellAddress, { raw: string; ast: AstNode; deps: Set<CellAddress> }>();

  public setLiteral(addr: CellAddress, value: number): void {
    const norm = addr.toUpperCase().replace(/\$/g, '');
    this.formulas.delete(norm);
    this.values.set(norm, value);
  }

  public setFormula(addr: CellAddress, rawFormula: string): void {
    const norm = addr.toUpperCase().replace(/\$/g, '');
    const expr = rawFormula.trim().startsWith('=') ? rawFormula.trim().slice(1) : rawFormula.trim();
    const ast = parseExcelExpression(expr);
    const deps = new Set<CellAddress>();
    ast.collectRefs(deps);
    this.formulas.set(norm, { raw: rawFormula, ast, deps });
    if (!this.values.has(norm)) this.values.set(norm, 0);
  }

  public getValue(addr: CellAddress): number {
    return this.values.get(addr.toUpperCase().replace(/\$/g, '')) ?? 0;
  }

  public evaluateAdHocExpression(rawFormula: string): number {
    const expr = rawFormula.trim().startsWith('=') ? rawFormula.trim().slice(1) : rawFormula.trim();
    const ast = parseExcelExpression(expr);
    return ast.evaluate({ getValue: (a) => this.getValue(a) });
  }

  private computeTarjanSCCs(): CellAddress[][] {
    let index = 0;
    const indices = new Map<CellAddress, number>();
    const lowlink = new Map<CellAddress, number>();
    const onStack = new Set<CellAddress>();
    const stack: CellAddress[] = [];
    const sccs: CellAddress[][] = [];

    const strongConnect = (v: CellAddress) => {
      indices.set(v, index);
      lowlink.set(v, index);
      index++;
      stack.push(v);
      onStack.add(v);

      const entry = this.formulas.get(v);
      if (entry) {
        for (const dep of entry.deps) {
          if (!this.formulas.has(dep)) continue;
          if (!indices.has(dep)) {
            strongConnect(dep);
            lowlink.set(v, Math.min(lowlink.get(v)!, lowlink.get(dep)!));
          } else if (onStack.has(dep)) {
            lowlink.set(v, Math.min(lowlink.get(v)!, indices.get(dep)!));
          }
        }
      }

      if (lowlink.get(v) === indices.get(v)) {
        const comp: CellAddress[] = [];
        while (true) {
          const w = stack.pop()!;
          onStack.delete(w);
          comp.push(w);
          if (w === v) break;
        }
        sccs.push(comp);
      }
    };

    for (const node of this.formulas.keys()) {
      if (!indices.has(node)) strongConnect(node);
    }
    return sccs;
  }

  public recalculate(
    maxIterations = 2000,
    tolerance = 1e-6,
    omega = 1.0
  ): {
    totalCyclicSccs: number;
    iterationsExecuted: number;
    maxDelta: number;
    converged: boolean;
  } {
    const sccs = this.computeTarjanSCCs();
    const ctx: EvalContext = { getValue: (a) => this.getValue(a) };

    let totalCyclicSccs = 0;
    let totalIters = 0;
    let worstDelta = 0;

    for (const scc of sccs) {
      const isCyclic =
        scc.length > 1 || (scc.length === 1 && this.formulas.get(scc[0])!.deps.has(scc[0]));

      if (!isCyclic) {
        const cell = scc[0];
        const nextVal = this.formulas.get(cell)!.ast.evaluate(ctx);
        this.values.set(cell, Number.isFinite(nextVal) ? nextVal : 0);
        continue;
      }

      totalCyclicSccs++;
      let iter = 0;
      let delta = Infinity;

      while (iter < maxIterations && delta > tolerance) {
        delta = 0;
        for (const cell of scc) {
          const oldVal = this.values.get(cell) ?? 0;
          const computed = this.formulas.get(cell)!.ast.evaluate(ctx);
          const relaxed = oldVal + omega * (computed - oldVal);
          const d = Math.abs(relaxed - oldVal);
          if (d > delta) delta = d;
          this.values.set(cell, Number.isFinite(relaxed) ? relaxed : oldVal);
        }
        iter++;
      }
      totalIters += iter;
      if (delta > worstDelta) worstDelta = delta;
    }

    return {
      totalCyclicSccs,
      iterationsExecuted: totalIters,
      maxDelta: worstDelta,
      converged: worstDelta <= tolerance,
    };
  }

  /**
   * Aceleração de Ponto Fixo de Anderson / Extrapolação Secante Aitken Delta^2 sobre SCCs de Tarjan (Vol. 11 Cap. 17.4).
   */
  public recalculateAndersonAccelerated(
    maxIterations = 500,
    tolerance = 1e-8
  ): {
    totalCyclicSccs: number;
    iterationsExecuted: number;
    maxDelta: number;
    converged: boolean;
  } {
    const sccs = this.computeTarjanSCCs();
    const ctx: EvalContext = { getValue: (a) => this.getValue(a) };

    let totalCyclicSccs = 0;
    let totalIters = 0;
    let worstDelta = 0;

    for (const scc of sccs) {
      const isCyclic =
        scc.length > 1 || (scc.length === 1 && this.formulas.get(scc[0])!.deps.has(scc[0]));

      if (!isCyclic) {
        const cell = scc[0];
        const nextVal = this.formulas.get(cell)!.ast.evaluate(ctx);
        this.values.set(cell, Number.isFinite(nextVal) ? nextVal : 0);
        continue;
      }

      totalCyclicSccs++;
      const m = scc.length;
      const xPrev = new Float64Array(m);
      const fPrev = new Float64Array(m);
      const xCurr = new Float64Array(m);
      const fCurr = new Float64Array(m);

      for (let i = 0; i < m; i++) {
        xPrev[i] = this.values.get(scc[i]) ?? 0;
      }

      let iter = 0;
      let delta = Infinity;

      while (iter < maxIterations && delta > tolerance) {
        delta = 0;
        for (let i = 0; i < m; i++) {
          const cell = scc[i];
          const gx = this.formulas.get(cell)!.ast.evaluate(ctx);
          const xi = this.values.get(cell) ?? 0;
          xCurr[i] = xi;
          fCurr[i] = gx - xi;
        }

        // Anderson m=1 secant step: gamma = (df . fCurr) / (df . df + eps)
        let gamma = 0;
        if (iter > 0) {
          let num = 0;
          let den = 0;
          for (let i = 0; i < m; i++) {
            const df = fCurr[i] - fPrev[i];
            num += df * fCurr[i];
            den += df * df;
          }
          if (den > 1e-20) {
            gamma = Math.max(-1.5, Math.min(0.95, num / den));
          }
        }

        for (let i = 0; i < m; i++) {
          const xNext =
            (1 - gamma) * (xCurr[i] + fCurr[i]) + gamma * (xPrev[i] + fPrev[i]);
          const d = Math.abs(xNext - xCurr[i]);
          if (d > delta) delta = d;
          xPrev[i] = xCurr[i];
          fPrev[i] = fCurr[i];
          this.values.set(scc[i], Number.isFinite(xNext) ? xNext : xCurr[i]);
        }
        iter++;
      }

      totalIters += iter;
      if (delta > worstDelta) worstDelta = delta;
    }

    return {
      totalCyclicSccs,
      iterationsExecuted: totalIters,
      maxDelta: worstDelta,
      converged: worstDelta <= tolerance,
    };
  }
}

function parseExcelExpression(src: string): AstNode {
  const tokens =
    src.match(
      /\$?[A-Za-z]+\$?\d+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[A-Za-z_][A-Za-z0-9_]*|[+\-*/(),]/g
    ) ?? [];
  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseAddSub = (): AstNode => {
    let left = parseMulDiv();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseMulDiv();
      const l = left;
      left = {
        evaluate: (c) =>
          op === '+' ? l.evaluate(c) + right.evaluate(c) : l.evaluate(c) - right.evaluate(c),
        collectRefs: (s) => {
          l.collectRefs(s);
          right.collectRefs(s);
        },
      };
    }
    return left;
  };

  const parseMulDiv = (): AstNode => {
    let left = parseUnary();
    while (peek() === '*' || peek() === '/') {
      const op = consume();
      const right = parseUnary();
      const l = left;
      left = {
        evaluate: (c) => {
          const rv = right.evaluate(c);
          return op === '*' ? l.evaluate(c) * rv : Math.abs(rv) > 1e-15 ? l.evaluate(c) / rv : 0;
        },
        collectRefs: (s) => {
          l.collectRefs(s);
          right.collectRefs(s);
        },
      };
    }
    return left;
  };

  const parseUnary = (): AstNode => {
    if (peek() === '-') {
      consume();
      const node = parseUnary();
      return { evaluate: (c) => -node.evaluate(c), collectRefs: (s) => node.collectRefs(s) };
    }
    if (peek() === '+') {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): AstNode => {
    const tok = peek();
    if (!tok) return { evaluate: () => 0, collectRefs: () => {} };

    if (tok === '(') {
      consume();
      const inner = parseAddSub();
      if (peek() === ')') consume();
      return inner;
    }

    if (/^\d/.test(tok)) {
      consume();
      const num = parseFloat(tok);
      return { evaluate: () => num, collectRefs: () => {} };
    }

    if (/^\$?[A-Za-z]+\$?\d+$/.test(tok)) {
      consume();
      const cleanRef = tok.toUpperCase().replace(/\$/g, '');
      return {
        evaluate: (c) => c.getValue(cleanRef),
        collectRefs: (s) => s.add(cleanRef),
      };
    }

    const fnName = consume().toUpperCase();
    const args: AstNode[] = [];
    if (peek() === '(') {
      consume();
      while (peek() && peek() !== ')') {
        args.push(parseAddSub());
        if (peek() === ',') consume();
      }
      if (peek() === ')') consume();
    }

    return {
      evaluate: (c) => {
        const vals = args.map((a) => a.evaluate(c));
        switch (fnName) {
          case 'MAX':
            return vals.length === 1 ? Math.max(vals[0], 0) : Math.max(...vals);
          case 'MIN':
            return Math.min(...vals);
          case 'AVERAGE':
            return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
          case 'SUM':
            return vals.reduce((a, b) => a + b, 0);
          case 'ABS':
            return Math.abs(vals[0] ?? 0);
          case 'EXP':
            return Math.exp(vals[0] ?? 0);
          default:
            return vals[0] ?? 0;
        }
      },
      collectRefs: (s) => args.forEach((a) => a.collectRefs(s)),
    };
  };

  return parseAddSub();
}
