import * as React from 'react';
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { MOVE_CLASS_META } from '@/features/game-analysis/classify';
import { formatEvalShort } from '@/features/game-analysis/evaluation';
import { describeGraphPoint, type GraphPoint } from '@/features/game-analysis/graph-data';
import { cn } from '@/lib/utils';

const Y_TICKS = [-6, -4, -2, 0, 2, 4, 6];

function dotColor(point: GraphPoint): string {
  if (point.kind === 'mate' || point.kind === 'checkmate') return '#b8893c';
  if (point.classification) {
    const cls = point.classification;
    if (cls === 'brilliant' || cls === 'great' || cls === 'missed_win' || cls === 'missed_opportunity' || cls === 'inaccuracy' || cls === 'mistake' || cls === 'blunder') {
      return MOVE_CLASS_META[cls].color;
    }
  }
  return point.graphValue >= 0 ? '#2b7f61' : '#7d9085';
}

function GraphDot(props: {
  cx?: number;
  cy?: number;
  payload?: GraphPoint;
  selectedPly?: number | null;
  onSelectPly?: (ply: number) => void;
}) {
  const { cx, cy, payload, selectedPly, onSelectPly } = props;
  if (!payload || cx === undefined || cy === undefined) return <g />;
  const selected = payload.ply === selectedPly;
  const color = dotColor(payload);
  const r = selected ? 6.8 : payload.critical ? 4.8 : 2.9;
  return (
    <g>
      {selected && <circle cx={cx} cy={cy} r={12} fill={color} fillOpacity={0.16} />}
      {payload.critical && !selected && <circle cx={cx} cy={cy} r={8} fill="none" stroke={color} strokeOpacity={0.32} strokeWidth={1.2} />}
      <circle cx={cx} cy={cy} r={r} fill={color} stroke="#fbf8f2" strokeWidth={selected ? 2.6 : 1.8} />
      <circle
        cx={cx}
        cy={cy}
        r={12}
        fill="transparent"
        className="cursor-pointer"
        onClick={(event) => {
          event.stopPropagation();
          onSelectPly?.(payload.ply);
        }}
      >
        <title>{`${payload.label}: ${formatEvalShort(payload.evalWhite)}`}</title>
      </circle>
    </g>
  );
}

function EvalTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: GraphPoint }>;
}) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return (
    <div className="max-w-[250px] rounded-xl border border-border bg-popover/96 px-3.5 py-2.5 text-xs shadow-lift backdrop-blur">
      <div className="flex items-center gap-2">
        <span className="font-mono text-[0.7rem] font-bold text-foreground">{point.label}</span>
        <span className="ml-auto rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[0.7rem] font-bold text-foreground">
          {formatEvalShort(point.evalWhite)}
        </span>
      </div>
      {point.classification && (
        <p className={cn('mt-1.5 inline-flex rounded-md border px-1.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-[0.08em]', MOVE_CLASS_META[point.classification].chipClass)}>
          {MOVE_CLASS_META[point.classification].label}
        </p>
      )}
      <p className="mt-1.5 line-clamp-3 text-[0.7rem] leading-relaxed text-muted-foreground">{describeGraphPoint(point)}</p>
    </div>
  );
}

function buildTicks(totalMoves: number): number[] {
  if (totalMoves <= 0) return [0];
  const target = Math.min(9, Math.max(4, Math.ceil(totalMoves / 5)));
  const step = Math.max(1, Math.ceil(totalMoves / target));
  const ticks: number[] = [0];
  for (let ply = step; ply < totalMoves; ply += step) ticks.push(ply);
  if (ticks[ticks.length - 1] !== totalMoves) ticks.push(totalMoves);
  return ticks;
}

export function EvaluationGraph({
  points,
  selectedPly,
  onSelectPly,
  totalMoves,
  className,
  height = 280,
  emptyMessage = 'The evaluation graph appears as positions are analyzed.',
}: {
  points: GraphPoint[];
  selectedPly?: number | null;
  onSelectPly?: (ply: number) => void;
  totalMoves: number;
  className?: string;
  height?: number;
  emptyMessage?: string;
}) {
  const gradientId = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const strokeId = `${gradientId}-stroke`;
  const wrapperRef = React.useRef<HTMLDivElement>(null);

  if (points.length < 2) {
    return (
      <div
        className={cn('flex items-center justify-center rounded-2xl border border-dashed border-border bg-elevated/40 px-6 text-center text-sm text-muted-foreground', className)}
        style={{ height }}
      >
        {emptyMessage}
      </div>
    );
  }

  const domainMax = Math.max(totalMoves, points[points.length - 1]?.ply ?? 0);
  const ticks = buildTicks(domainMax);

  const handleChartClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!onSelectPly) return;
    const rect = wrapperRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    // Recharts plot area: left margin (-16) + YAxis width (48) = 32px; right margin = 10px.
    const plotLeft = 32;
    const plotRight = rect.width - 10;
    const x = event.clientX - rect.left;
    if (x < plotLeft - 8 || x > plotRight + 8) return;
    const fraction = Math.max(0, Math.min(1, (x - plotLeft) / Math.max(1, plotRight - plotLeft)));
    const targetPly = fraction * domainMax;
    let nearest = points[0]!;
    for (const point of points) {
      if (Math.abs(point.ply - targetPly) < Math.abs(nearest.ply - targetPly)) nearest = point;
    }
    onSelectPly(nearest.ply);
  };

  return (
    <div ref={wrapperRef} onClick={handleChartClick} className={cn('w-full cursor-crosshair', className)} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={points} margin={{ top: 14, right: 10, left: -16, bottom: 2 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1f8663" stopOpacity={0.42} />
              <stop offset="46%" stopColor="#66ad90" stopOpacity={0.16} />
              <stop offset="54%" stopColor="#c9856e" stopOpacity={0.14} />
              <stop offset="100%" stopColor="#b6463b" stopOpacity={0.32} />
            </linearGradient>
            <linearGradient id={strokeId} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#267d60" />
              <stop offset="82%" stopColor="#1f8663" />
              <stop offset="100%" stopColor="#b8893c" />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 6" strokeOpacity={0.75} />
          <XAxis
            dataKey="ply"
            type="number"
            domain={[0, domainMax]}
            ticks={ticks}
            tickFormatter={(value: number) => (value === 0 ? 'Start' : String(Math.ceil(value / 2)))}
            tickLine={false}
            axisLine={{ stroke: 'var(--border)' }}
            tick={{ fill: 'var(--muted-foreground)', fontSize: 11, fontWeight: 600 }}
            tickMargin={9}
            height={30}
          />
          <YAxis
            domain={[-8.35, 8.35]}
            ticks={Y_TICKS}
            tickFormatter={(value: number) => `${value > 0 ? '+' : ''}${value}`}
            tickLine={false}
            axisLine={false}
            tick={{ fill: 'var(--muted-foreground)', fontSize: 11, fontWeight: 600 }}
            width={48}
          />
          <ReferenceLine y={0} stroke="var(--foreground)" strokeOpacity={0.35} strokeDasharray="2 4" />
          <Tooltip
            content={(props) => (
              <EvalTooltip
                active={Boolean((props as { active?: boolean }).active)}
                payload={(props as { payload?: ReadonlyArray<{ payload?: GraphPoint }> }).payload}
              />
            )}
            cursor={{ stroke: 'var(--foreground)', strokeOpacity: 0.22, strokeDasharray: '3 3' }}
          />
          <Area
            type="monotone"
            dataKey="graphValue"
            stroke={`url(#${strokeId})`}
            strokeWidth={2.4}
            fill={`url(#${gradientId})`}
            fillOpacity={1}
            dot={(props) => {
              const dotProps = props as { cx?: number; cy?: number; payload?: GraphPoint };
              return <GraphDot cx={dotProps.cx} cy={dotProps.cy} payload={dotProps.payload} selectedPly={selectedPly} onSelectPly={onSelectPly} />;
            }}
            activeDot={{ r: 5.5, fill: '#b8893c', stroke: '#fbf8f2', strokeWidth: 2.4 }}
            isAnimationActive={false}
            connectNulls
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
