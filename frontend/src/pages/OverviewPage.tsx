import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  Cpu,
  Film,
  Layers,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Target,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import type { DashboardSummary } from '../types';
import { StatCard } from '../components/ui/StatCard';
import { DashboardSkeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { Badge } from '../components/ui/Badge';

const CHART_COLORS = [
  '#8B5CF6',
  '#22D3EE',
  '#10B981',
  '#F59E0B',
  '#EC4899',
  '#6366F1',
  '#14B8A6',
  '#F97316',
];

export const OverviewPage: React.FC = () => {
  const navigate = useNavigate();
  const { setSelectedSessionId, pushToast } = useApp();
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = async () => {
    try {
      setError(null);
      const res = await api.getDashboardSummary();
      setData(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load dashboard summary';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  if (loading) return <DashboardSkeleton />;

  if (error || !data) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="Unable to reach HUMAN SENSE AI Backend"
        description={error || 'Unable to connect to the FastAPI backend API. Verify the backend URL and CORS configuration.'}
        action={
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              loadDashboard().catch(() => pushToast({ type: 'error', title: 'Retry failed' }));
            }}
            className="inline-flex items-center gap-2 rounded-md bg-violet-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-violet-500"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry Connection
          </button>
        }
      />
    );
  }

  const { metrics, charts, recent_sessions, latest_activities, system_health } = data;
  const hasSessions = metrics.total_sessions > 0;

  return (
    <div className="space-y-6">
      {/* Header & Quick Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-100">
            Platform Overview
          </h2>
          <p className="text-xs text-slate-400">
            Real-time telemetry, session aggregates, and model health derived from stored SQLite records.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/live')}
            className="inline-flex items-center gap-1.5 rounded-md bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-500"
          >
            <Camera className="h-3.5 w-3.5" />
            Start Live Detection
          </button>
          <button
            type="button"
            onClick={() => navigate('/video')}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#141822] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.06]"
          >
            <Film className="h-3.5 w-3.5 text-cyan-400" />
            Analyze Video
          </button>
          <button
            type="button"
            onClick={() => navigate('/model')}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#141822] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.06]"
          >
            <Cpu className="h-3.5 w-3.5 text-violet-400" />
            Model &amp; Evaluation
          </button>
        </div>
      </div>

      {/* 6 Metric Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label="Total Analysis Sessions"
          value={metrics.total_sessions}
          sublabel="Stored in SQLite DB"
          icon={Layers}
          accent="violet"
        />
        <StatCard
          label="Activities Detected"
          value={metrics.activities_detected}
          sublabel="Classified pose events"
          icon={Activity}
          accent="cyan"
        />
        <StatCard
          label="Avg Model Confidence"
          value={hasSessions ? `${(metrics.avg_confidence * 100).toFixed(1)}%` : '—'}
          sublabel={hasSessions ? 'Across completed sessions' : 'No sessions yet'}
          icon={Target}
          accent="emerald"
        />
        <StatCard
          label="Total Processing Time"
          value={`${metrics.total_processing_time.toFixed(1)}s`}
          sublabel="Analyzed video & live stream"
          icon={Clock}
          accent="amber"
        />
        <StatCard
          label="Unique Persons Detected"
          value={metrics.unique_persons_detected}
          sublabel="Tracked across sessions"
          icon={Users}
          accent="cyan"
        />
        <StatCard
          label="Model Accuracy"
          value={
            metrics.model_accuracy !== null
              ? `${(metrics.model_accuracy * 100).toFixed(1)}%`
              : 'Pending'
          }
          sublabel={
            metrics.evaluation_status === 'evaluated'
              ? 'Scikit-learn test evaluation'
              : 'Evaluation Pending'
          }
          icon={Sparkles}
          accent={metrics.model_accuracy !== null ? 'emerald' : 'slate'}
        />
      </div>

      {/* Pipeline Health Strip */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Model Health Status
            </h3>
            <Badge variant={system_health.classifier_loaded ? 'emerald' : 'amber'}>
              {system_health.classifier_loaded ? 'Weights Loaded' : 'Training Needed'}
            </Badge>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
            <div className="rounded border border-white/[0.06] bg-[#0D1017] p-2.5">
              <p className="text-slate-500">Classifier</p>
              <p className="mt-0.5 font-medium text-slate-200 truncate">
                {system_health.classifier_model_name || 'Not trained yet'}
              </p>
            </div>
            <div className="rounded border border-white/[0.06] bg-[#0D1017] p-2.5">
              <p className="text-slate-500">Version / Evaluation</p>
              <p className="mt-0.5 font-medium text-slate-200 truncate">
                {system_health.classifier_version || '—'} ·{' '}
                {metrics.evaluation_status === 'evaluated' ? 'Evaluated' : 'Pending'}
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Processing Pipeline Status
            </h3>
            <Badge variant={system_health.pose_model_ready ? 'cyan' : 'rose'}>
              {system_health.pose_model_ready ? 'MediaPipe Ready' : 'Pose Unavailable'}
            </Badge>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-3 text-xs">
            <div className="rounded border border-white/[0.06] bg-[#0D1017] p-2.5">
              <p className="text-slate-500">Pose Backend</p>
              <p className="mt-0.5 font-medium text-slate-200 truncate">
                {system_health.pose_backend}
              </p>
            </div>
            <div className="rounded border border-white/[0.06] bg-[#0D1017] p-2.5">
              <p className="text-slate-500">Multi-Person</p>
              <p className="mt-0.5 font-medium text-slate-200">
                {system_health.multi_person_supported ? 'Supported (Up to 4)' : 'Single-Pose'}
              </p>
            </div>
            <div className="rounded border border-white/[0.06] bg-[#0D1017] p-2.5">
              <p className="text-slate-500">Active Video Jobs</p>
              <p className="mt-0.5 font-medium text-slate-200 tabular-nums">
                {system_health.active_video_jobs}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Empty State or Real Charts */}
      {!hasSessions ? (
        <EmptyState
          icon={Activity}
          title="No Analysis Sessions Recorded Yet"
          description="Start a Live Webcam Detection session or upload a video on the Video Analysis page. All charts, activity transitions, and session summaries will populate from real AI detections."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => navigate('/live')}
                className="rounded-md bg-violet-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-violet-500"
              >
                Open Live Detection
              </button>
              <button
                type="button"
                onClick={() => navigate('/video')}
                className="rounded-md border border-white/10 bg-[#141822] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.06]"
              >
                Upload Video
              </button>
            </div>
          }
        />
      ) : (
        <>
          {/* Charts Row 1 */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Activity Distribution Pie Chart */}
            <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4">
              <h3 className="text-sm font-semibold text-slate-200">
                Activity Distribution (Duration Share)
              </h3>
              <p className="text-[11px] text-slate-500">
                Aggregated seconds per recognized activity class
              </p>
              <div className="mt-3 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={charts.activity_distribution}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={88}
                      paddingAngle={2}
                    >
                      {charts.activity_distribution.map((entry, idx) => (
                        <Cell
                          key={entry.name}
                          fill={CHART_COLORS[idx % CHART_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#141822',
                        borderColor: 'rgba(255,255,255,0.1)',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                      formatter={(val: number) => [`${val.toFixed(1)}s`, 'Duration']}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {charts.activity_distribution.map((item, idx) => (
                  <span
                    key={item.name}
                    className="inline-flex items-center gap-1.5 rounded border border-white/[0.06] bg-[#0D1017] px-2 py-0.5 text-[11px] text-slate-300"
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                    />
                    {item.name}: {item.value.toFixed(1)}s
                  </span>
                ))}
              </div>
            </div>

            {/* Activity Frequency Bar Chart */}
            <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4">
              <h3 className="text-sm font-semibold text-slate-200">
                Activity Detection Frequency
              </h3>
              <p className="text-[11px] text-slate-500">
                Total classified frames/events per activity
              </p>
              <div className="mt-3 h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={charts.activity_frequency}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="activity" stroke="#64748B" fontSize={11} />
                    <YAxis stroke="#64748B" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#141822',
                        borderColor: 'rgba(255,255,255,0.1)',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="count" fill="#8B5CF6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Charts Row 2 */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Activity Detection Over Time */}
            <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4 lg:col-span-2">
              <h3 className="text-sm font-semibold text-slate-200">
                Activity Detection &amp; Confidence Over Sessions
              </h3>
              <p className="text-[11px] text-slate-500">
                Chronological trend of detected event counts and mean confidence (%)
              </p>
              <div className="mt-3 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={charts.activity_over_time}>
                    <defs>
                      <linearGradient id="evGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#22D3EE" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#22D3EE" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="session" stroke="#64748B" fontSize={11} />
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
                      dataKey="events"
                      stroke="#22D3EE"
                      fill="url(#evGrad)"
                      strokeWidth={2}
                      name="Events"
                    />
                    <Area
                      type="monotone"
                      dataKey="confidence"
                      stroke="#8B5CF6"
                      fill="none"
                      strokeWidth={2}
                      name="Confidence (%)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Daily Session Activity */}
            <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4">
              <h3 className="text-sm font-semibold text-slate-200">
                Daily Session Activity
              </h3>
              <p className="text-[11px] text-slate-500">
                Sessions &amp; duration grouped by calendar day
              </p>
              <div className="mt-3 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={charts.daily_session_activity}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="date" stroke="#64748B" fontSize={10} />
                    <YAxis stroke="#64748B" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#141822',
                        borderColor: 'rgba(255,255,255,0.1)',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="sessions" fill="#06B6D4" radius={[4, 4, 0, 0]} name="Sessions" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Transition Graph + Recent Sessions + Latest Activities */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Activity Transition Graph */}
            <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-200">
                    Activity Transition Graph
                  </h3>
                  <p className="text-[11px] text-slate-500">Most frequent observed transitions</p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/timeline')}
                  className="text-[11px] font-medium text-cyan-400 hover:text-cyan-300"
                >
                  Inspect Timeline
                </button>
              </div>
              <div className="mt-3 space-y-2">
                {charts.transition_graph.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">
                    No activity transitions recorded across sessions yet.
                  </p>
                ) : (
                  charts.transition_graph.map((edge) => (
                    <div
                      key={edge.edge}
                      className="flex items-center justify-between rounded border border-white/[0.06] bg-[#0D1017] px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="truncate font-medium text-slate-200">{edge.source}</span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-violet-400" />
                        <span className="truncate font-medium text-cyan-300">{edge.target}</span>
                      </div>
                      <Badge variant="violet">{edge.count}x</Badge>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Recent Analysis Sessions */}
            <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-200">
                  Recent Analysis Sessions
                </h3>
                <button
                  type="button"
                  onClick={() => navigate('/sessions')}
                  className="text-[11px] font-medium text-cyan-400 hover:text-cyan-300"
                >
                  View All
                </button>
              </div>
              <div className="mt-3 space-y-2">
                {recent_sessions.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setSelectedSessionId(s.id);
                      navigate('/behaviour');
                    }}
                    className="w-full rounded border border-white/[0.06] bg-[#0D1017] p-2.5 text-left transition-colors hover:border-violet-500/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-200 truncate">
                        {s.title}
                      </span>
                      <Badge variant={s.session_type === 'live_webcam' ? 'cyan' : 'violet'}>
                        {s.session_type === 'live_webcam' ? 'Live' : 'Video'}
                      </Badge>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                      <span>{s.dominant_activity || 'No dominant'}</span>
                      <span className="tabular-nums">
                        {s.duration_seconds.toFixed(1)}s · {(s.avg_confidence * 100).toFixed(0)}%
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Latest Detected Activities */}
            <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4">
              <h3 className="text-sm font-semibold text-slate-200">
                Latest Detected Activities
              </h3>
              <p className="text-[11px] text-slate-500">Most recent timestamped inference events</p>
              <div className="mt-3 space-y-1.5 max-h-72 overflow-y-auto pr-1">
                {latest_activities.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">
                    No activity events recorded yet.
                  </p>
                ) : (
                  latest_activities.map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between rounded border border-white/[0.06] bg-[#0D1017] px-2.5 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                        <div className="min-w-0">
                          <p className="font-medium text-slate-200 truncate">
                            {ev.activity} <span className="text-slate-500">· P{ev.person_id}</span>
                          </p>
                          <p className="text-[10px] text-slate-500">
                            t = {ev.timestamp_sec.toFixed(2)}s {ev.posture ? `· ${ev.posture}` : ''}
                          </p>
                        </div>
                      </div>
                      <span className="font-mono text-[11px] text-emerald-400 tabular-nums">
                        {(ev.confidence * 100).toFixed(0)}%
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
