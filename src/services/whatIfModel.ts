// What-if scenario model.
//
// Two honest modes:
// - Financial: when the variables include a price, a volume and a cost, it
//   works out revenue, cost, profit, margin and return exactly.
// - General: otherwise it reports each variable's change and a weighted
//   overall change, using the weights the person set.
// Confidence never changes the expected result. It only widens or narrows the
// range: at 70% confidence, each change could land 30% smaller or larger.
// No growth is assumed over time.

export interface WhatIfVariable {
  name: string;
  current: number;
  scenario: number;
  unit?: string;
  weight?: number;
}

export interface FinancialState {
  revenue: number;
  cost: number;
  profit: number;
  margin: number;
  roi: number;
}

export interface WhatIfResult {
  mode: 'financial' | 'general';
  /** Weighted average % change across variables (general mode headline). */
  weightedChangePct: number;
  variables: Array<{ name: string; unit: string; current: number; scenario: number; changePct: number | null; weight: number }>;
  financial: null | {
    current: FinancialState;
    scenario: FinancialState;
    low: FinancialState;
    high: FinancialState;
    /** % change for revenue, cost, profit and roi; percentage points for margin. */
    changes: FinancialState;
  };
  /** Cumulative profit difference vs today, per period, assuming the change holds. */
  projection: Array<{ period: string; expected: number; low: number; high: number }>;
  risk: 'low' | 'medium' | 'high';
  riskReason: string;
}

const pct = (from: number, to: number) => (from === 0 ? null : ((to - from) / Math.abs(from)) * 100);

function find(vars: WhatIfVariable[], word: string) {
  return vars.find((v) => v.name.toLowerCase().includes(word));
}

function financialState(price: number, volume: number, unitCost: number): FinancialState {
  const revenue = price * volume;
  const cost = unitCost * volume;
  const profit = revenue - cost;
  return {
    revenue,
    cost,
    profit,
    margin: revenue !== 0 ? (profit / revenue) * 100 : 0,
    roi: cost !== 0 ? (profit / cost) * 100 : 0,
  };
}

export function computeWhatIf(variables: WhatIfVariable[], periods: number, confidence: number): WhatIfResult {
  const conf = Math.min(Math.max(confidence > 1 ? confidence / 100 : confidence, 0), 1);
  const spread = 1 - conf;

  const rows = variables.map((v) => ({
    name: v.name,
    unit: v.unit ?? '',
    current: Number(v.current) || 0,
    scenario: Number(v.scenario) || 0,
    changePct: pct(Number(v.current) || 0, Number(v.scenario) || 0),
    weight: v.weight ?? 1,
  }));
  const weighted = rows.filter((r) => r.changePct !== null && r.weight > 0);
  const totalWeight = weighted.reduce((s, r) => s + r.weight, 0);
  const weightedChangePct = totalWeight > 0 ? weighted.reduce((s, r) => s + r.weight * (r.changePct as number), 0) / totalWeight : 0;

  const price = find(variables, 'price');
  const volume = find(variables, 'volume');
  const cost = find(variables, 'cost');

  let financial: WhatIfResult['financial'] = null;
  let projection: WhatIfResult['projection'] = [];

  if (price && volume && cost) {
    const at = (k: number) => {
      const move = (v: WhatIfVariable) => v.current + (v.scenario - v.current) * k;
      return financialState(move(price), move(volume), move(cost));
    };
    const current = at(0);
    const scenario = at(1);
    const a = at(1 - spread);
    const b = at(1 + spread);
    const low = a.profit <= b.profit ? a : b;
    const high = a.profit <= b.profit ? b : a;
    const changes: FinancialState = {
      revenue: pct(current.revenue, scenario.revenue) ?? 0,
      cost: pct(current.cost, scenario.cost) ?? 0,
      profit: pct(current.profit, scenario.profit) ?? 0,
      margin: scenario.margin - current.margin,
      roi: scenario.roi - current.roi,
    };
    financial = { current, scenario, low, high, changes };

    const n = Math.max(1, Math.min(Math.round(periods) || 12, 60));
    projection = Array.from({ length: n + 1 }, (_, p) => ({
      period: p === 0 ? 'Now' : `P${p}`,
      expected: Math.round((scenario.profit - current.profit) * p),
      low: Math.round((low.profit - current.profit) * p),
      high: Math.round((high.profit - current.profit) * p),
    }));
  }

  const headline = financial ? Math.abs(financial.changes.profit) : Math.abs(weightedChangePct);
  const biggest = rows.reduce((m, r) => Math.max(m, Math.abs(r.changePct ?? 0)), 0);
  const risk: WhatIfResult['risk'] = headline > 50 || biggest > 50 ? 'high' : headline > 20 || biggest > 20 || conf < 0.6 ? 'medium' : 'low';
  const riskReason = risk === 'high'
    ? `The scenario assumes a large change (${Math.round(Math.max(headline, biggest))}%), so small errors in the assumptions move the result a lot.`
    : risk === 'medium'
      ? conf < 0.6
        ? 'Confidence in the assumptions is low, so the range of outcomes is wide.'
        : `The scenario assumes a moderate change (${Math.round(Math.max(headline, biggest))}%).`
      : 'The changes assumed are small and confidence is reasonable.';

  return { mode: financial ? 'financial' : 'general', weightedChangePct, variables: rows, financial, projection, risk, riskReason };
}
