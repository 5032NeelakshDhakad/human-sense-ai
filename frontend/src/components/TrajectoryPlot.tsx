import React from 'react';
import type { TrajectoryPoint } from '../types';

interface TrajectoryPlotProps {
  points: TrajectoryPoint[];
  height?: number;
  selectedPersonId?: number | 'all';
}

const PERSON_COLORS = ['#22D3EE', '#8B5CF6', '#10B981', '#F59E0B'];

export const TrajectoryPlot: React.FC<TrajectoryPlotProps> = ({
  points,
  height = 240,
  selectedPersonId = 'all',
}) => {
  const filtered =
    selectedPersonId === 'all'
      ? points
      : points.filter((p) => p.person_id === selectedPersonId);

  const byPerson = new Map<number, TrajectoryPoint[]>();
  filtered.forEach((pt) => {
    const list = byPerson.get(pt.person_id) || [];
    list.push(pt);
    byPerson.set(pt.person_id, list);
  });

  const width = 520;
  const pad = 20;

  return (
    <div className="space-y-2">
      <div className="relative overflow-hidden rounded-lg border border-white/[0.08] bg-[#0B0D12]">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full"
          style={{ height }}
          role="img"
          aria-label="2D image-plane movement trajectory plot"
        >
          {/* Reference grid */}
          {[0.25, 0.5, 0.75].map((f) => (
            <React.Fragment key={f}>
              <line
                x1={0}
                y1={height * f}
                x2={width}
                y2={height * f}
                stroke="rgba(255,255,255,0.06)"
                strokeDasharray="3 3"
              />
              <line
                x1={width * f}
                y1={0}
                x2={width * f}
                y2={height}
                stroke="rgba(255,255,255,0.06)"
                strokeDasharray="3 3"
              />
            </React.Fragment>
          ))}

          {Array.from(byPerson.entries()).map(([pid, pts], idx) => {
            const color = PERSON_COLORS[(pid - 1 + idx) % PERSON_COLORS.length];
            if (pts.length === 0) return null;
            const pathData = pts
              .map((p, i) => {
                const px = pad + Math.max(0, Math.min(1, p.x)) * (width - 2 * pad);
                const py = pad + Math.max(0, Math.min(1, p.y)) * (height - 2 * pad);
                return `${i === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`;
              })
              .join(' ');
            const start = pts[0];
            const end = pts[pts.length - 1];
            const sx = pad + Math.max(0, Math.min(1, start.x)) * (width - 2 * pad);
            const sy = pad + Math.max(0, Math.min(1, start.y)) * (height - 2 * pad);
            const ex = pad + Math.max(0, Math.min(1, end.x)) * (width - 2 * pad);
            const ey = pad + Math.max(0, Math.min(1, end.y)) * (height - 2 * pad);

            return (
              <g key={pid}>
                <path d={pathData} fill="none" stroke={color} strokeWidth={2} strokeOpacity={0.85} />
                <circle cx={sx} cy={sy} r={4} fill="#10B981" />
                <circle cx={ex} cy={ey} r={5} fill={color} stroke="#0B0D12" strokeWidth={1.5} />
              </g>
            );
          })}

          {filtered.length === 0 && (
            <text
              x={width / 2}
              y={height / 2}
              textAnchor="middle"
              fill="#64748B"
              fontSize={12}
            >
              No trajectory points recorded yet
            </text>
          )}
        </svg>
      </div>
      <p className="text-[11px] text-slate-500">
        Note: 2D trajectories represent normalized image-plane coordinates [0..1] from camera perspective, not calibrated real-world physical meters. Green dot = start, solid dot = latest position.
      </p>
    </div>
  );
};
