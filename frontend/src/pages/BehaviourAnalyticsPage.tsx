import React, { useEffect, useState } from 'react';
import { BarChart3, RefreshCw, Compass, CheckCircle2 } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import type { SessionDetail, SessionSummary } from '../types';
import { EmptyState } from '../components/ui/EmptyState';
import { TrajectoryPlot } from '../components/TrajectoryPlot';

export const BehaviourAnalyticsPage: React.FC = () => {
  const { selectedSessionId, setSelectedSessionId } = useApp();
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const list = await api.getSessions();
        setSessions(list);
        const targetId = selectedSessionId || list[0]?.id;
        if (targetId) {
          setSelectedSessionId(targetId);
          const d = await api.getSessionDetail(targetId);
          setDetail(d);
        }
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [selectedSessionId, setSelectedSessionId]);

  const handleSelect = async (id: string) => {
    setSelectedSessionId(id);
    setLoading(true);
    try {
      const d = await api.getSessionDetail(id);
      setDetail(d);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center text-xs text-slate-400">
        <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Loading behaviour analytics...
      </div>
    );
  }

  if (!detail) {
    return (
      <EmptyState
        icon={BarChart3}
        title="No Sessions Available for Behaviour Analytics"
        description="Complete a Live Detection or Video Analysis session to view evidence-based activity statistics, movement intensity trends, and 2D body-center trajectories."
      />
    );
  }

  const durationData = Object.entries(detail.activity_durations).map(([activity, seconds]) => ({
    activity,
    seconds: Number(seconds.toFixed(2)),
    count: detail.activity_counts[activity] || 0,
  }));

  const intensitySeries = detail.events.slice(0, 300).map((ev) => ({
    t: Number(ev.timestamp_sec.toFixed(2)),
    intensity: Number(ev.movement_intensity.toFixed(4)),
    confidence: Number((ev.confidence * 100).toFixed(1)),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Behaviour Analytics &amp; Movement Patterns
          </h2>
          <p className="text-xs text-slate-400">
            Quantitative, evidence-based activity summaries and image-plane movement trajectories from observed detections.
          </p>
        </div>

        <select
          value={detail.id}
          onChange={(e) => handleSelect(e.target.value)}
          className="h-9 rounded-md border border-white/10 bg-[#11141C] px-3 text-xs text-slate-200"
        >
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title} ({s.duration_seconds.toFixed(1)}s)
            </option>
          ))}
        </select>
      </div>

      {/* Evidence-based observations */}
      <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4">
        <h3 className="text-sm font-semibold text-slate-200">
          Evidence-Based Session Observations
        </h3>
        <p className="text-[11px] text-slate-500">
          Strictly derived from recorded activity timestamps, transitions, and kinematic displacement
        </p>
        <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
          {detail.behaviour_observations.map((obs, idx) => (
            <div
              key={idx}
              className="flex items-start gap-2 rounded border border-white/[0.06] bg-[#0B0D12] p-2.5 text-xs text-slate-300"
            >
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
              <span>{obs}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Duration Chart + Movement Intensity Over Time */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4">
          <h3 className="text-sm font-semibold text-slate-200">
            Activity Duration &amp; Frequency Breakdown
          </h3>
          <div className="mt-3 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={durationData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="activity" stroke="#64748B" fontSize={11} />
                <YAxis stroke="#64748B" fontSize={11} unit="s" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#141822',
                    borderColor: 'rgba(255,255,255,0.1)',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="seconds" fill="#8B5CF6" radius={[4, 4, 0, 0]} name="Duration (s)" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4">
          <h3 className="text-sm font-semibold text-slate-200">
            Time-Based Movement Intensity
          </h3>
          <p className="text-[11px] text-slate-500">
            Frame-to-frame body-center displacement in normalized image coordinates
          </p>
          <div className="mt-3 h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={intensitySeries}>
                <defs>
                  <linearGradient id="intGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#22D3EE" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#22D3EE" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="t" stroke="#64748B" fontSize={11} unit="s" />
                <YAxis stroke="#64748B" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#141822',
                    borderColor: 'rgba(255,255,255,0.1)',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="intensity"
                  stroke="#22D3EE"
                  fill="url(#intGrad)"
                  strokeWidth={2}
                  name="Intensity"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 2D Movement Trajectory */}
      <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4">
        <div className="flex items-center gap-2 mb-3">
          <Compass className="h-4 w-4 text-cyan-400" />
          <h3 className="text-sm font-semibold text-slate-200">
            2D Movement Trajectory Visualization
          </h3>
        </div>
        <TrajectoryPlot points={detail.trajectory_points} height={260} />
      </div>
    </div>
  );
};
