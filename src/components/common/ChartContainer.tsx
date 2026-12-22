import { Children, isValidElement, type ReactNode } from 'react';
import { ResponsiveContainer as RechartsResponsiveContainer } from 'recharts';

type Props = React.ComponentProps<typeof RechartsResponsiveContainer> & {
  /** Shown instead of an empty chart frame. */
  emptyMessage?: string;
};

/** Collect every `data` array passed to the chart or its series (Pie, Scatter…). */
function collectData(node: ReactNode, out: unknown[][] = []): unknown[][] {
  Children.forEach(node, (child) => {
    if (!isValidElement(child)) return;
    const props = child.props as { data?: unknown; children?: ReactNode };
    if (Array.isArray(props.data)) out.push(props.data);
    if (props.children) collectData(props.children, out);
  });
  return out;
}

/** True when there is at least one non-zero number to draw. */
function hasSignal(arrays: unknown[][]): boolean {
  if (arrays.length === 0) return true; // chart draws something else; leave it alone
  return arrays.some((rows) =>
    rows.some((row) => {
      if (typeof row === 'number') return row !== 0 && Number.isFinite(row);
      if (!row || typeof row !== 'object') return false;
      return Object.values(row as Record<string, unknown>).some(
        (v) => typeof v === 'number' && Number.isFinite(v) && v !== 0
      );
    })
  );
}

/**
 * Drop-in replacement for Recharts' ResponsiveContainer that shows a quiet
 * empty state instead of blank axes when there is nothing to plot.
 */
export default function ResponsiveContainer({ emptyMessage, children, ...props }: Props) {
  if (!hasSignal(collectData(children))) {
    const height = props.height ?? 240;
    return (
      <div
        role="img"
        aria-label={emptyMessage ?? 'No data to chart yet'}
        className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 text-center px-6"
        style={{ height: typeof height === 'number' ? height : height, minHeight: 160 }}
      >
        <i aria-hidden="true" className="ri-bar-chart-2-line text-2xl text-slate-300"></i>
        <p className="text-sm font-medium text-slate-600">{emptyMessage ?? 'No data to chart yet'}</p>
        <p className="text-xs text-slate-500">This chart fills in as records are added.</p>
      </div>
    );
  }
  return <RechartsResponsiveContainer {...props}>{children}</RechartsResponsiveContainer>;
}
