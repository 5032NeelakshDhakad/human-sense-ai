import React, { useEffect, useState } from 'react';
import { FileDown, FileJson, FileSpreadsheet, FileText, RefreshCw } from 'lucide-react';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import type { SessionDetail, SessionSummary } from '../types';
import { EmptyState } from '../components/ui/EmptyState';
import { TrajectoryPlot } from '../components/TrajectoryPlot';

export const ReportsPage: React.FC = () => {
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
        <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Preparing report preview...
      </div>
    );
  }

  if (!detail) {
    return (
      <EmptyState
        icon={FileText}
        title="No Sessions Available for Report Export"
        description="Complete a Live Webcam or Video Analysis session first to generate formatted PDF, CSV, and JSON analysis reports."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Downloadable Analysis Reports
          </h2>
          <p className="text-xs text-slate-400">
            Export genuine session telemetry, activity durations, transitions, joint angles, and movement trajectory plots.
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

      {/* Export Action Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <a
          href={api.getReportUrl(detail.id, 'pdf')}
          download
          className="flex items-center justify-between rounded-lg border border-violet-500/30 bg-[#11141C] p-4 transition-colors hover:border-violet-400/60"
        >
          <div>
            <p className="text-sm font-semibold text-slate-100">PDF Executive Report</p>
            <p className="mt-1 text-xs text-slate-400">
              Branded multi-section report with tables, trajectory &amp; model metrics
            </p>
          </div>
          <FileDown className="h-6 w-6 text-violet-400" />
        </a>

        <a
          href={api.getReportUrl(detail.id, 'csv')}
          download
          className="flex items-center justify-between rounded-lg border border-cyan-500/30 bg-[#11141C] p-4 transition-colors hover:border-cyan-400/60"
        >
          <div>
            <p className="text-sm font-semibold text-slate-100">CSV Timestamped Events</p>
            <p className="mt-1 text-xs text-slate-400">
              Frame-by-frame activity, confidence, joint angles &amp; coordinates
            </p>
          </div>
          <FileSpreadsheet className="h-6 w-6 text-cyan-400" />
        </a>

        <a
          href={api.getReportUrl(detail.id, 'json')}
          download
          className="flex items-center justify-between rounded-lg border border-emerald-500/30 bg-[#11141C] p-4 transition-colors hover:border-emerald-400/60"
        >
          <div>
            <p className="text-sm font-semibold text-slate-100">JSON Structured Bundle</p>
            <p className="mt-1 text-xs text-slate-400">
              Complete machine-readable session schema &amp; event array
            </p>
          </div>
          <FileJson className="h-6 w-6 text-emerald-400" />
        </a>
      </div>

      {/* Report Content Preview */}
      <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between border-b border-white/[0.08] pb-3">
          <div>
            <h3 className="text-base font-semibold text-slate-100">
              Report Preview: {detail.title}
            </h3>
            <p className="font-mono text-[11px] text-slate-500">
              Session ID: {detail.id} · Created: {new Date(detail.created_at).toLocaleString()}
            </p>
          </div>
          <span className="rounded border border-white/10 bg-[#0B0D12] px-2.5 py-1 text-xs text-slate-300">
            {detail.session_type}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Activity Duration Breakdown
            </h4>
            <div className="rounded border border-white/[0.06] bg-[#0B0D12] divide-y divide-white/[0.05] text-xs">
              {Object.entries(detail.activity_durations).map(([act, dur]) => (
                <div key={act} className="flex items-center justify-between px-3 py-2">
                  <span className="text-slate-200">{act}</span>
                  <span className="font-mono text-cyan-300">
                    {dur.toFixed(2)}s ({detail.activity_counts[act] || 0} samples)
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Trajectory Included in PDF
            </h4>
            <TrajectoryPlot points={detail.trajectory_points} height={180} />
          </div>
        </div>

        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
            Observed Session Conclusions
          </h4>
          <ul className="space-y-1.5 text-xs text-slate-300">
            {detail.behaviour_observations.map((obs, idx) => (
              <li key={idx} className="rounded bg-[#0B0D12] px-3 py-2">
                {obs}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};
