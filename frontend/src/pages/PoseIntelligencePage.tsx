import React, { useEffect, useState } from 'react';
import { Activity, AlertTriangle, RefreshCw } from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import type { SessionDetail, SessionSummary } from '../types';
import { EmptyState } from '../components/ui/EmptyState';
import { Badge } from '../components/ui/Badge';

export const PoseIntelligencePage: React.FC = () => {
  const { selectedSessionId, setSelectedSessionId } = useApp();
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [frameIdx, setFrameIdx] = useState<number>(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const init = async () => {
      try {
        const list = await api.getSessions();
        setSessions(list);
        const targetId = selectedSessionId || list[0]?.id;
        if (targetId) {
          setSelectedSessionId(targetId);
          const d = await api.getSessionDetail(targetId);
          setDetail(d);
          setFrameIdx(0);
        }
      } finally {
        setLoading(false);
      }
    };
    init();
  }, [selectedSessionId, setSelectedSessionId]);

  const handleSelectSession = async (id: string) => {
    setSelectedSessionId(id);
    setLoading(true);
    try {
      const d = await api.getSessionDetail(id);
      setDetail(d);
      setFrameIdx(0);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center text-xs text-slate-400">
        <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Loading joint kinematics...
      </div>
    );
  }

  if (!detail || detail.events.length === 0) {
    return (
      <EmptyState
        icon={Activity}
        title="No Pose & Joint Angle Data Available"
        description="Run a Live Detection session or analyze a video first. Pose Intelligence inspects real mathematical joint angles (elbows, shoulders, knees, hips, and body inclination) computed from MediaPipe landmarks."
      />
    );
  }

  const events = detail.events;
  const currentEvent = events[Math.min(frameIdx, events.length - 1)];
  const ja = currentEvent.joint_angles || {};

  const chartData = events.slice(0, 250).map((ev) => ({
    t: Number(ev.timestamp_sec.toFixed(2)),
    left_elbow: ev.joint_angles?.left_elbow ?? 0,
    right_elbow: ev.joint_angles?.right_elbow ?? 0,
    left_knee: ev.joint_angles?.left_knee ?? 0,
    right_knee: ev.joint_angles?.right_knee ?? 0,
    hip_angle: ev.joint_angles?.hip_angle ?? 0,
    inclination: ev.joint_angles?.body_inclination ?? 0,
    intensity: Number((ev.movement_intensity * 100).toFixed(2)),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Pose Intelligence &amp; Joint Angle Biomechanics
          </h2>
          <p className="text-xs text-slate-400">
            Vector geometry and arctangent joint angle measurements across session frames.
          </p>
        </div>

        <select
          value={detail.id}
          onChange={(e) => handleSelectSession(e.target.value)}
          className="h-9 rounded-md border border-white/10 bg-[#11141C] px-3 text-xs text-slate-200"
        >
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title} ({s.duration_seconds.toFixed(1)}s)
            </option>
          ))}
        </select>
      </div>

      {/* Frame Scrubber */}
      <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-medium text-slate-300">
            Inspect Frame #{currentEvent.frame_index} · t = {currentEvent.timestamp_sec.toFixed(2)}s
          </span>
          <div className="flex items-center gap-2">
            <Badge variant="cyan">{currentEvent.activity}</Badge>
            <Badge variant="violet">{currentEvent.posture || 'Posture N/A'}</Badge>
          </div>
        </div>
        <input
          type="range"
          min={0}
          max={Math.max(0, events.length - 1)}
          value={frameIdx}
          onChange={(e) => setFrameIdx(Number(e.target.value))}
          className="mt-3 w-full accent-cyan-400"
        />
      </div>

      {/* Visual Body Analysis Panel + Live Joint Angle Cards */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Visual Body Diagram */}
        <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4 lg:col-span-5">
          <h3 className="text-sm font-semibold text-slate-200">
            Visual Body Analysis Panel
          </h3>
          <p className="text-[11px] text-slate-500">
            Kinematic angles at selected timestamp
          </p>

          <div className="mt-3 flex items-center justify-center rounded-lg border border-white/[0.06] bg-[#0B0D12] py-4">
            <svg width="260" height="280" viewBox="0 0 260 280" aria-label="Joint angle biomechanical diagram">
              {/* Head */}
              <circle cx="130" cy="36" r="16" stroke="#22D3EE" strokeWidth="2" fill="#141822" />
              {/* Spine */}
              <line x1="130" y1="52" x2="130" y2="148" stroke="#94A3B8" strokeWidth="3" />
              {/* Shoulders */}
              <line x1="82" y1="74" x2="178" y2="74" stroke="#8B5CF6" strokeWidth="3" />
              {/* Left Arm */}
              <line x1="82" y1="74" x2="54" y2="118" stroke="#22D3EE" strokeWidth="2.5" />
              <line x1="54" y1="118" x2="42" y2="162" stroke="#22D3EE" strokeWidth="2.5" />
              {/* Right Arm */}
              <line x1="178" y1="74" x2="206" y2="118" stroke="#22D3EE" strokeWidth="2.5" />
              <line x1="206" y1="118" x2="218" y2="162" stroke="#22D3EE" strokeWidth="2.5" />
              {/* Hips */}
              <line x1="104" y1="148" x2="156" y2="148" stroke="#8B5CF6" strokeWidth="3" />
              {/* Left Leg */}
              <line x1="104" y1="148" x2="96" y2="206" stroke="#10B981" strokeWidth="2.5" />
              <line x1="96" y1="206" x2="94" y2="260" stroke="#10B981" strokeWidth="2.5" />
              {/* Right Leg */}
              <line x1="156" y1="148" x2="164" y2="206" stroke="#10B981" strokeWidth="2.5" />
              <line x1="164" y1="206" x2="166" y2="260" stroke="#10B981" strokeWidth="2.5" />

              {/* Joint Dots & Angle Labels */}
              {[
                { x: 54, y: 118, txt: `${Math.round(ja.left_elbow ?? 0)}°`, dx: -38, dy: 4 },
                { x: 206, y: 118, txt: `${Math.round(ja.right_elbow ?? 0)}°`, dx: 12, dy: 4 },
                { x: 82, y: 74, txt: `${Math.round(ja.left_shoulder ?? 0)}°`, dx: -40, dy: -6 },
                { x: 178, y: 74, txt: `${Math.round(ja.right_shoulder ?? 0)}°`, dx: 12, dy: -6 },
                { x: 96, y: 206, txt: `${Math.round(ja.left_knee ?? 0)}°`, dx: -42, dy: 4 },
                { x: 164, y: 206, txt: `${Math.round(ja.right_knee ?? 0)}°`, dx: 12, dy: 4 },
                { x: 130, y: 148, txt: `Hip ${Math.round(ja.hip_angle ?? 0)}°`, dx: -24, dy: -12 },
              ].map((j, idx) => (
                <g key={idx}>
                  <circle cx={j.x} cy={j.y} r="4.5" fill="#0B0D12" stroke="#F8FAFC" strokeWidth="2" />
                  <text
                    x={j.x + j.dx}
                    y={j.y + j.dy}
                    fill="#22D3EE"
                    fontSize="11"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {j.txt}
                  </text>
                </g>
              ))}
              <text
                x="130"
                y="18"
                textAnchor="middle"
                fill="#A78BFA"
                fontSize="11"
                fontFamily="JetBrains Mono, monospace"
              >
                Inclination: {(ja.body_inclination ?? 0).toFixed(1)}°
              </text>
            </svg>
          </div>

          {ja.warnings && ja.warnings.length > 0 && (
            <div className="mt-3 flex items-start gap-2 rounded border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{ja.warnings.join('; ')}</span>
            </div>
          )}
        </div>

        {/* 8 Joint Angle Metrics + Session Summary */}
        <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4 lg:col-span-7 space-y-4">
          <h3 className="text-sm font-semibold text-slate-200">
            8-Joint Angle Telemetry &amp; Session Bounds
          </h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
            {[
              ['left_elbow', 'Left Elbow'],
              ['right_elbow', 'Right Elbow'],
              ['left_shoulder', 'Left Shoulder'],
              ['right_shoulder', 'Right Shoulder'],
              ['left_knee', 'Left Knee'],
              ['right_knee', 'Right Knee'],
              ['hip_angle', 'Hip Angle'],
              ['body_inclination', 'Body Inclination'],
            ].map(([key, label]) => {
              const currentVal = (ja as Record<string, unknown>)[key];
              const summary = detail.joint_angle_summary[key];
              return (
                <div
                  key={key}
                  className="rounded border border-white/[0.06] bg-[#0B0D12] p-3"
                >
                  <p className="text-[11px] text-slate-400">{label}</p>
                  <p className="mt-1 font-mono text-lg font-semibold text-cyan-300 tabular-nums">
                    {typeof currentVal === 'number' ? `${currentVal.toFixed(1)}°` : '—'}
                  </p>
                  {summary && (
                    <p className="mt-1 text-[10px] text-slate-500 font-mono">
                      μ {summary.mean.toFixed(0)}° ({summary.min.toFixed(0)}–{summary.max.toFixed(0)}°)
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {/* Historical Joint Angle Chart */}
          <div>
            <h4 className="text-xs font-semibold text-slate-300 mb-2">
              Historical Joint Angle Progression (deg)
            </h4>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="t" stroke="#64748B" fontSize={11} unit="s" />
                  <YAxis stroke="#64748B" fontSize={11} domain={[0, 180]} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#141822',
                      borderColor: 'rgba(255,255,255,0.1)',
                      borderRadius: '8px',
                      fontSize: '11px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Line type="monotone" dataKey="left_elbow" stroke="#22D3EE" dot={false} name="L Elbow" />
                  <Line type="monotone" dataKey="right_elbow" stroke="#8B5CF6" dot={false} name="R Elbow" />
                  <Line type="monotone" dataKey="left_knee" stroke="#10B981" dot={false} name="L Knee" />
                  <Line type="monotone" dataKey="hip_angle" stroke="#F59E0B" dot={false} name="Hip" />
                  <Line type="monotone" dataKey="inclination" stroke="#EC4899" dot={false} name="Inclination" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
