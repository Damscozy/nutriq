import { useState } from 'react';

import { date, number } from './format';
import type { DayValue } from './types';
import { Empty } from './ui';

const W = 720;
const H = 200;
const PAD = { left: 40, right: 12, top: 16, bottom: 26 };

/** A clean top for the axis: 1, 2 or 5 times a power of ten, and always even so the middle tick is whole. */
export function niceMax(max: number): number {
  if (max <= 2) return 2;
  const p = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 4, 6, 8, 10].map((m) => m * p).find((v) => v >= max && v % 2 === 0) ?? 10 * p;
}

/** One count per day: columns for things that happened that day, a line for how many people there were. */
export function DayChart({ data, kind, unit }: { data: DayValue[]; kind: 'columns' | 'line'; unit: string }) {
  const [at, setAt] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  if (data.length === 0) return <Empty>Nothing recorded in this period.</Empty>;
  const top = niceMax(Math.max(...data.map((d) => d.value)));
  const band = (W - PAD.left - PAD.right) / data.length;
  const x = (i: number) => PAD.left + band * (i + 0.5);
  const y = (v: number) => H - PAD.bottom - (v / top) * (H - PAD.top - PAD.bottom);
  const bar = Math.min(24, Math.max(1, band - 2));
  const shown = at === null ? null : data[at];
  const total = data.reduce((n, d) => n + d.value, 0);
  const move = (step: number) => setAt((i) => Math.min(data.length - 1, Math.max(0, (i ?? (step > 0 ? -1 : data.length)) + step)));
  return (
    <figure className="chart">
      {table ? (
        <div className="table" tabIndex={0} role="region" aria-label={`${unit} by day`}>
          <table>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">{unit}</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.day}>
                  <td>{date(d.day)}</td>
                  <td>{number(d.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="plot">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            role="img"
            tabIndex={0}
            aria-label={`${unit} per day from ${date(data[0]!.day)} to ${date(data.at(-1)!.day)}${kind === 'columns' ? `, ${number(total)} in total` : ''}. Use the arrow keys to read each day.`}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
              e.preventDefault();
              move(e.key === 'ArrowRight' ? 1 : -1);
            }}
            onBlur={() => setAt(null)}
            onPointerLeave={() => setAt(null)}
            onPointerMove={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              const px = ((e.clientX - box.left) / box.width) * W;
              setAt(Math.min(data.length - 1, Math.max(0, Math.floor((px - PAD.left) / band))));
            }}>
            {[0, top / 2, top].map((v) => (
              <g key={v}>
                <line className="grid" x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} />
                <text x={PAD.left - 8} y={y(v) + 4} textAnchor="end">
                  {number(v)}
                </text>
              </g>
            ))}
            {at !== null ? <line className="cross" x1={x(at)} x2={x(at)} y1={PAD.top} y2={H - PAD.bottom} /> : null}
            {kind === 'columns' ? (
              data.map((d, i) => {
                const h = H - PAD.bottom - y(d.value);
                const r = Math.min(4, bar / 2, h);
                const l = x(i) - bar / 2;
                return h > 0 ? (
                  <path key={d.day} className="mark" d={`M${l},${H - PAD.bottom}v${-(h - r)}q0,${-r} ${r},${-r}h${bar - 2 * r}q${r},0 ${r},${r}v${h - r}z`} />
                ) : null;
              })
            ) : (
              <>
                <path className="line" d={data.map((d, i) => `${i ? 'L' : 'M'}${x(i)},${y(d.value)}`).join('')} />
                {at !== null ? <circle className="dot" cx={x(at)} cy={y(data[at]!.value)} r={5} /> : null}
              </>
            )}
            <text x={PAD.left} y={H - 6}>
              {date(data[0]!.day)}
            </text>
            <text x={W - PAD.right} y={H - 6} textAnchor="end">
              {date(data.at(-1)!.day)}
            </text>
          </svg>
          <p className="readout" aria-live="polite">
            {shown ? (
              <>
                <strong>{number(shown.value)}</strong> on {date(shown.day)}
              </>
            ) : kind === 'columns' ? (
              <>
                <strong>{number(total)}</strong> in this period
              </>
            ) : (
              <>
                <strong>{number(data.at(-1)!.value)}</strong> on the last day
              </>
            )}
          </p>
        </div>
      )}
      <button className="link" onClick={() => setTable(!table)}>
        {table ? 'Show the chart' : 'Show as a table'}
      </button>
    </figure>
  );
}
