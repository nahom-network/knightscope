import * as React from 'react';
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { SAMPLE_EVAL_POINTS, type SamplePoint } from './sample-data';
import { formatEvalShort } from '@/features/game-analysis/evaluation';
import { cn } from '@/lib/utils';

const GRAPH_TICKS = [-6, -4, -2, 0, 2, 4, 6];

function dotColor(point: SamplePoint): string {
  if (point.kind === 'checkmate' || point.kind === 'mate') return '#b8893c';
  if (point.graphValue >= 3) return '#1b7a59';
  if (point.graphValue <= -1) return '#b6463b';
  return '#6d8a7a';
}

function SampleDot(props: {
  cx?: number;
  cy?: number;
  payload?: SamplePoint;
  selectedPly?: number;
  onSelect?: (ply: number) => void;
}) {
  const { cx, cy, payload, selectedPly, onSelect } = props;
  if (!payload || cx === undefined || cy === undefined) return <g />;
  const selected = payload.ply === selectedPly;
  return (
    <g>
      <circle cx={cx} cy={cy} r={selected ? 7 : payload.critical ? 5.2 : 3.2} fill={dotColor(payload)} stroke="#fbf8f2" strokeWidth={2} />
      {payload.critical && !selected && <circle cx={cx} cy={cy} r={8.5} fill="none" stroke={dotColor(payload)} strokeOpacity={0.35} strokeWidth={1.3} />}
      <circle
        cx={cx}
        cy={cy}
        r={12}
        fill="transparent"
        className="cursor-pointer"
        onClick={() => onSelect?.(payload.ply)}
        aria-label={`${payload.label}: ${formatEvalShort(payload.evalWhite)}`}
      />
    </g>
  );
}

function GraphTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: SamplePoint }>;
}) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return (
    <div className="rounded-xl border border-border bg-popover/95 px-3.5 py-2.5 text-xs shadow-lift backdrop-blur">
      <div className="font-mono text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{point.label}</div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className="font-mono text-base font-bold text-foreground">{formatEvalShort(point.evalWhite)}</span>
        <span className="text-muted-foreground">
          {point.kind === 'checkmate'
            ? 'Checkmate'
            : point.kind === 'mate'
              ? point.graphValue >= 0
                ? 'White has a forced mate'
                : 'Black has a forced mate'
              : point.graphValue > 0.15
                ? 'White is ahead'
                : point.graphValue < -0.15
                  ? 'Black is ahead'
                  : 'Roughly balanced'}
        </span>
      </div>
    </div>
  );
}

export function SampleEvaluationGraph({ className }: { className?: string }) {
  const [selectedPly, setSelectedPly] = React.useState(31);
  const selected = SAMPLE_EVAL_POINTS.find((point) => point.ply === selectedPly) ?? SAMPLE_EVAL_POINTS[31]!;
  const chartRef = React.useRef<HTMLDivElement>(null);

  const handleChartClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const rect = chartRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    // Recharts plot area: left margin (-18) + YAxis width (52) = 34px; right margin = 8px.
    const plotLeft = 34;
    const plotRight = rect.width - 8;
    const x = event.clientX - rect.left;
    if (x < plotLeft - 8 || x > plotRight + 8) return;
    const fraction = Math.max(0, Math.min(1, (x - plotLeft) / Math.max(1, plotRight - plotLeft)));
    const targetPly = fraction * 33;
    let nearest = SAMPLE_EVAL_POINTS[0]!;
    for (const point of SAMPLE_EVAL_POINTS) {
      if (Math.abs(point.ply - targetPly) < Math.abs(nearest.ply - targetPly)) nearest = point;
    }
    setSelectedPly(nearest.ply);
  };

  return (
    <div className={cn('relative', className)}>
      <div className="rounded-[1.6rem] border border-border/80 bg-card p-4 shadow-lift sm:p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[0.68rem] font-bold uppercase tracking-[0.16em] text-muted-foreground">Evaluation graph</p>
            <h3 className="mt-1 font-display text-xl font-semibold tracking-tight">Morphy — Duke &amp; Count, 1858</h3>
          </div>
          <div className="flex items-center gap-3 text-[0.68rem] font-semibold text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-[#1b7a59]" />
              White ahead
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-[#b6463b]" />
              Black ahead
            </span>
          </div>
        </div>

        <div
          ref={chartRef}
          onClick={handleChartClick}
          className="h-[300px] w-full cursor-crosshair sm:h-[330px]"
          role="img"
          aria-label="Interactive sample evaluation graph for the Opera Game"
        >
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={SAMPLE_EVAL_POINTS} margin={{ top: 12, right: 8, left: -18, bottom: 4 }}>
              <defs>
                <linearGradient id="sample-eval-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#1f8663" stopOpacity={0.42} />
                  <stop offset="45%" stopColor="#5aa98a" stopOpacity={0.17} />
                  <stop offset="55%" stopColor="#c9856e" stopOpacity={0.13} />
                  <stop offset="100%" stopColor="#b6463b" stopOpacity={0.32} />
                </linearGradient>
                <linearGradient id="sample-eval-stroke" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#267d60" />
                  <stop offset="70%" stopColor="#1d8a64" />
                  <stop offset="100%" stopColor="#b8893c" />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 6" strokeOpacity={0.75} />
              <XAxis
                dataKey="ply"
                type="number"
                domain={[0, 33]}
                ticks={[0, 4, 8, 12, 16, 20, 24, 28, 32]}
                tickFormatter={(value: number) => (value === 0 ? 'Start' : String(Math.ceil(value / 2)))}
                tickLine={false}
                axisLine={{ stroke: 'var(--border)' }}
                tick={{ fill: 'var(--muted-foreground)', fontSize: 11, fontWeight: 600 }}
                tickMargin={10}
                height={34}
              />
              <YAxis
                domain={[-8.3, 8.3]}
                ticks={GRAPH_TICKS}
                tickFormatter={(value: number) => `${value > 0 ? '+' : ''}${value}`}
                tickLine={false}
                axisLine={false}
                tick={{ fill: 'var(--muted-foreground)', fontSize: 11, fontWeight: 600 }}
                width={52}
              />
              <ReferenceLine y={0} stroke="var(--foreground)" strokeOpacity={0.38} strokeDasharray="2 4" />
              <Tooltip
                content={(props) => (
                  <GraphTooltip
                    active={Boolean((props as { active?: boolean }).active)}
                    payload={(props as { payload?: ReadonlyArray<{ payload?: SamplePoint }> }).payload}
                  />
                )}
                cursor={{ stroke: 'var(--foreground)', strokeOpacity: 0.2, strokeDasharray: '3 3' }}
              />
              <Area
                type="monotone"
                dataKey="graphValue"
                stroke="url(#sample-eval-stroke)"
                strokeWidth={2.6}
                fill="url(#sample-eval-fill)"
                fillOpacity={1}
                dot={(props) => {
                  const dotProps = props as { cx?: number; cy?: number; payload?: SamplePoint };
                  return (
                    <SampleDot
                      cx={dotProps.cx}
                      cy={dotProps.cy}
                      payload={dotProps.payload}
                      selectedPly={selectedPly}
                      onSelect={setSelectedPly}
                    />
                  );
                }}
                activeDot={{ r: 6, fill: '#b8893c', stroke: '#fbf8f2', strokeWidth: 2.5 }}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div data-testid="sample-graph-caption" className="mt-4 flex flex-col gap-3 rounded-2xl border border-border/80 bg-elevated/70 p-4 sm:flex-row sm:items-start">
          <div className="flex shrink-0 items-center gap-2.5">
            <span className="rounded-lg bg-primary/12 px-2.5 py-1 font-mono text-xs font-bold text-primary">
              {selected.label}
            </span>
            <span className="rounded-lg bg-secondary px-2.5 py-1 font-mono text-xs font-bold text-foreground">
              {formatEvalShort(selected.evalWhite)}
            </span>
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {selected.note ?? 'Hover any point to inspect the evaluation, or click a point to pin its story here.'}
          </p>
        </div>
      </div>
      <p className="mt-3 px-1 text-xs leading-relaxed text-muted-foreground">
        Sample data is genuine Stockfish 19 Lite WASM output for the Opera Game (depth 12, 220 ms per position). Your games are analyzed
        by the same local engine with the settings you choose.
      </p>
    </div>
  );
}
