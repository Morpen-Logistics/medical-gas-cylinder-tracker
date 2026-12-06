import { useState } from 'react';

export interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

interface SvgDonutChartProps {
  slices: DonutSlice[];
  total: number;
  centerLabel?: string;
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
): string {
  const x1 = cx + r * Math.cos(startAngle);
  const y1 = cy + r * Math.sin(startAngle);
  const x2 = cx + r * Math.cos(endAngle);
  const y2 = cy + r * Math.sin(endAngle);
  const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
  return `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;
}

export function SvgDonutChart({
  slices,
  total,
  centerLabel = 'Cylinders',
}: SvgDonutChartProps) {
  const cx = 80;
  const cy = 80;
  const outerR = 74;
  const innerR = 44;

  let currentAngle = -Math.PI / 2;
  const positiveSlices = slices.filter((s) => s.value > 0);
  const sum = positiveSlices.reduce((acc, s) => acc + s.value, 0);

  return (
    <div className="flex flex-col items-center gap-3 xl:flex-row print:flex-row">
      <div className="relative h-32 w-32 shrink-0 xl:h-36 xl:w-36 print:h-32 print:w-32">
        <svg viewBox="0 0 160 160" className="h-full w-full" role="img">
          {sum <= 0 ? (
            <circle cx={cx} cy={cy} r={outerR} fill="#e6edf0" />
          ) : positiveSlices.length === 1 ? (
            <circle cx={cx} cy={cy} r={outerR} fill={positiveSlices[0].color}>
              <title>
                {positiveSlices[0].label}: {positiveSlices[0].value}
              </title>
            </circle>
          ) : (
            positiveSlices.map((slice) => {
              const delta = (slice.value / sum) * Math.PI * 2;
              const path = describeArc(
                cx,
                cy,
                outerR,
                currentAngle,
                currentAngle + delta
              );
              currentAngle += delta;
              return (
                <path key={slice.label} d={path} fill={slice.color} stroke="#fff" strokeWidth={1.5}>
                  <title>
                    {slice.label}: {slice.value}
                  </title>
                </path>
              );
            })
          )}
          <circle cx={cx} cy={cy} r={innerR} fill="#ffffff" />
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-mono text-lg font-bold text-slate-900 tabular-nums">
            {total}
          </span>
          <span className="text-[11px] font-medium text-slate-500">
            {centerLabel}
          </span>
        </div>
      </div>

      <div className="w-full min-w-0 space-y-1.5">
        {slices.map((slice) => (
          <div
            key={slice.label}
            className="flex items-center justify-between gap-2 text-xs"
          >
            <div className="flex min-w-0 items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: slice.color }}
                aria-hidden="true"
              />
              <span className="truncate text-slate-700" title={slice.label}>
                {slice.label}
              </span>
            </div>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {slice.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export interface BarSeries {
  label: string;
  color: string;
  values: number[];
}

interface SvgGroupedBarChartProps {
  groups: readonly string[];
  series: BarSeries[];
  ariaLabel: string;
}

export function SvgGroupedBarChart({
  groups,
  series,
  ariaLabel,
}: SvgGroupedBarChartProps) {
  const [hovered, setHovered] = useState<{
    group: string;
    label: string;
    value: number;
  } | null>(null);

  const width = 540;
  const height = 200;
  const left = 30;
  const right = width - 8;
  const top = 14;
  const bottom = height - 22;
  const plotW = right - left;
  const plotH = bottom - top;

  const allValues = series.flatMap((s) => s.values);
  const maxVal = Math.max(0, ...allValues);
  const step = Math.max(1, Math.ceil(maxVal / 4));
  const axisMax = step * 4;

  const groupW = plotW / Math.max(1, groups.length);
  const slotPad = 18;
  const usableGroupW = Math.max(28, groupW - slotPad);
  const barW = Math.min(26, Math.max(8, usableGroupW / Math.max(1, series.length)));
  const clusterW = barW * series.length;

  return (
    <div className="flex flex-1 flex-col justify-between">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full"
        role="img"
        aria-label={ariaLabel}
      >
        {[0, 1, 2, 3, 4].map((tick) => {
          const y = bottom - (plotH * tick) / 4;
          const labelVal = (axisMax * tick) / 4;
          return (
            <g key={tick}>
              <line
                x1={left}
                y1={y}
                x2={right}
                y2={y}
                stroke="#e3eaee"
                strokeWidth={1}
              />
              <text
                x={left - 6}
                y={y}
                textAnchor="end"
                dominantBaseline="middle"
                fontSize={10}
                fill="#526673"
                className="font-mono tabular-nums"
              >
                {labelVal}
              </text>
            </g>
          );
        })}

        {groups.map((group, gIdx) => {
          const centerX = left + groupW * (gIdx + 0.5);
          const startX = centerX - clusterW / 2;

          return (
            <g key={group}>
              {series.map((s, sIdx) => {
                const val = s.values[gIdx] || 0;
                const barH = axisMax > 0 ? (val / axisMax) * plotH : 0;
                const x = startX + sIdx * barW + 1;
                const y = bottom - barH;
                const drawnW = Math.max(5, barW - 2);

                return (
                  <g
                    key={s.label}
                    onMouseEnter={() =>
                      setHovered({ group, label: s.label, value: val })
                    }
                    onMouseLeave={() => setHovered(null)}
                  >
                    <rect
                      x={x}
                      y={y}
                      width={drawnW}
                      height={barH}
                      rx={2}
                      fill={s.color}
                      className="transition-opacity hover:opacity-85"
                    >
                      <title>
                        {group} — {s.label}: {val}
                      </title>
                    </rect>
                    {val > 0 && drawnW >= 11 && (
                      <text
                        x={x + drawnW / 2}
                        y={Math.max(10, y - 3)}
                        textAnchor="middle"
                        fontSize={9.5}
                        fontWeight={600}
                        fill="#1e293b"
                        className="font-mono tabular-nums"
                      >
                        {val}
                      </text>
                    )}
                  </g>
                );
              })}

              <text
                x={centerX}
                y={bottom + 14}
                textAnchor="middle"
                fontSize={11}
                fontWeight={600}
                fill="#334155"
              >
                {group}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-t border-slate-100 pt-2">
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
          {series.map((item) => {
            const sum = item.values.reduce((acc, v) => acc + v, 0);
            return (
              <div key={item.label} className="flex items-center gap-1.5 text-xs">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: item.color }}
                  aria-hidden="true"
                />
                <span className="text-slate-600">{item.label}</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {sum}
                </span>
              </div>
            );
          })}
        </div>
        {hovered && (
          <span className="text-xs text-slate-600 tabular-nums">
            {hovered.group} · {hovered.label}:{' '}
            <strong className="font-mono text-slate-900">{hovered.value}</strong>
          </span>
        )}
      </div>
    </div>
  );
}

interface SvgPieChartProps {
  slices: DonutSlice[];
  ariaLabel: string;
}

function pointClearsWedge(
  px: number,
  py: number,
  cx: number,
  cy: number,
  r: number,
  midAngle: number,
  halfDelta: number,
  marginPx: number
): boolean {
  const dx = px - cx;
  const dy = py - cy;
  const dist = Math.hypot(dx, dy);
  if (dist > r - marginPx || dist < 10) return false;
  if (halfDelta >= Math.PI) return true;
  const ptAngle = Math.atan2(dy, dx);
  const diff = Math.abs(
    Math.atan2(Math.sin(ptAngle - midAngle), Math.cos(ptAngle - midAngle))
  );
  if (diff >= halfDelta) return false;
  const rayClearance = dist * Math.sin(halfDelta - diff);
  return rayClearance >= marginPx;
}

function labelFitsInsideSlice(
  label: string,
  pct: number,
  cx: number,
  cy: number,
  r: number,
  midAngle: number,
  delta: number
): boolean {
  if (delta <= 0 || pct < 18) return false;
  if (delta >= Math.PI * 1.98) return true;
  const labelR = r * 0.58;
  const lx = cx + Math.cos(midAngle) * labelR;
  const ly = cy + Math.sin(midAngle) * labelR;
  const halfW = (label.length * 7.8) / 2 + 3;
  const halfH = 8;
  const halfDelta = delta / 2;
  const marginPx = 7;

  const corners: Array<[number, number]> = [
    [lx - halfW, ly - halfH],
    [lx + halfW, ly - halfH],
    [lx - halfW, ly + halfH],
    [lx + halfW, ly + halfH],
  ];

  return corners.every(([px, py]) =>
    pointClearsWedge(px, py, cx, cy, r, midAngle, halfDelta, marginPx)
  );
}

interface CalloutItem {
  label: string;
  color: string;
  pctText: string;
  anchorX: number;
  anchorY: number;
  elbowX: number;
  elbowY: number;
  isRight: boolean;
  finalY: number;
}

function resolveVerticalOverlap(items: CalloutItem[], minY: number, maxY: number) {
  if (!items.length) return;
  items.sort((a, b) => a.elbowY - b.elbowY);
  const minGap = 16;

  for (let i = 0; i < items.length; i++) {
    if (i === 0) {
      items[i].finalY = Math.max(minY, Math.min(maxY, items[i].elbowY));
    } else {
      items[i].finalY = Math.max(items[i].elbowY, items[i - 1].finalY + minGap);
    }
  }

  // Push upward if the bottom-most label exceeds maxY
  const overflow = items[items.length - 1].finalY - maxY;
  if (overflow > 0) {
    items[items.length - 1].finalY = maxY;
    for (let i = items.length - 2; i >= 0; i--) {
      items[i].finalY = Math.min(items[i].finalY, items[i + 1].finalY - minGap);
    }
  }
}

export function SvgPieChart({ slices, ariaLabel }: SvgPieChartProps) {
  const width = 340;
  const height = 216;
  const cx = width / 2;
  const cy = height / 2;
  const r = 76;
  const positive = slices.filter((s) => s.value > 0);
  const total = positive.reduce((acc, s) => acc + s.value, 0);

  let angle = -Math.PI / 2;
  const computedSlices = positive.map((slice) => {
    const delta = total > 0 ? (slice.value / total) * Math.PI * 2 : 0;
    const startAngle = angle;
    const endAngle = angle + delta;
    const mid = (startAngle + endAngle) / 2;
    const pct = total > 0 ? (slice.value / total) * 100 : 0;
    const pctText = `${pct.toFixed(1)}%`;
    const fitsInside = labelFitsInsideSlice(pctText, pct, cx, cy, r, mid, delta);
    angle = endAngle;
    return {
      slice,
      path: describeArc(cx, cy, r, startAngle, endAngle),
      mid,
      pct,
      pctText,
      fitsInside,
    };
  });

  const rightCallouts: CalloutItem[] = [];
  const leftCallouts: CalloutItem[] = [];

  computedSlices.forEach((item) => {
    if (item.fitsInside) return;
    const isRight = Math.cos(item.mid) >= 0;
    const anchorX = cx + Math.cos(item.mid) * (r - 2);
    const anchorY = cy + Math.sin(item.mid) * (r - 2);
    const elbowX = cx + Math.cos(item.mid) * (r + 13);
    const elbowY = cy + Math.sin(item.mid) * (r + 13);

    const callout: CalloutItem = {
      label: item.slice.label,
      color: item.slice.color,
      pctText: item.pctText,
      anchorX,
      anchorY,
      elbowX,
      elbowY,
      isRight,
      finalY: elbowY,
    };
    if (isRight) rightCallouts.push(callout);
    else leftCallouts.push(callout);
  });

  resolveVerticalOverlap(rightCallouts, 14, height - 14);
  resolveVerticalOverlap(leftCallouts, 14, height - 14);
  const allCallouts = [...rightCallouts, ...leftCallouts];

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="mx-auto h-auto w-full max-w-[340px]"
      role="img"
      aria-label={ariaLabel}
    >
      {total <= 0 ? (
        <g>
          <circle cx={cx} cy={cy} r={r} fill="#e6edf0" />
          <text
            x={cx}
            y={cy}
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize={12}
            fill="#526673"
          >
            No consumption data
          </text>
        </g>
      ) : positive.length === 1 ? (
        <g>
          <circle cx={cx} cy={cy} r={r} fill={positive[0].color} />
          <text
            x={cx}
            y={cy}
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize={13}
            fontWeight={700}
            fill="#ffffff"
            className="font-mono tabular-nums"
          >
            100.0%
          </text>
        </g>
      ) : (
        <>
          {computedSlices.map((item) => (
            <g key={item.slice.label}>
              <path
                d={item.path}
                fill={item.slice.color}
                stroke="#ffffff"
                strokeWidth={2}
              >
                <title>
                  {item.slice.label}: {item.slice.value.toLocaleString()} L (
                  {item.pctText})
                </title>
              </path>
              {item.fitsInside && (
                <text
                  x={cx + Math.cos(item.mid) * (r * 0.58)}
                  y={cy + Math.sin(item.mid) * (r * 0.58)}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={11}
                  fontWeight={700}
                  fill="#ffffff"
                  className="pointer-events-none font-mono tabular-nums"
                >
                  {item.pctText}
                </text>
              )}
            </g>
          ))}

          {allCallouts.map((c) => {
            const shelfX = c.isRight
              ? Math.max(c.elbowX + 8, cx + r + 18)
              : Math.min(c.elbowX - 8, cx - r - 18);
            const textX = c.isRight ? shelfX + 4 : shelfX - 4;
            return (
              <g key={`callout-${c.label}`} className="pointer-events-none">
                <polyline
                  points={`${c.anchorX.toFixed(1)},${c.anchorY.toFixed(1)} ${c.elbowX.toFixed(1)},${c.finalY.toFixed(1)} ${shelfX.toFixed(1)},${c.finalY.toFixed(1)}`}
                  fill="none"
                  stroke="#475569"
                  strokeWidth={1.1}
                />
                <circle cx={c.anchorX} cy={c.anchorY} r={2.2} fill={c.color} />
                <text
                  x={textX}
                  y={c.finalY}
                  textAnchor={c.isRight ? 'start' : 'end'}
                  dominantBaseline="middle"
                  fontSize={10.5}
                  fontWeight={600}
                  fill="#0f172a"
                  className="font-mono tabular-nums"
                >
                  {c.pctText}
                </text>
              </g>
            );
          })}
        </>
      )}
    </svg>
  );
}
