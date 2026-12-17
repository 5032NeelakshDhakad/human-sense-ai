import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Download,
  ExternalLink,
  History,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import type { SessionDetail, SessionSummary } from '../types';
import { EmptyState } from '../components/ui/EmptyState';
import { Badge } from '../components/ui/Badge';
import { ConfirmModal } from '../components/ui/ConfirmModal';

const ACTIVITIES = [
  'all',
  'Walking',
  'Running',
  'Jumping',
  'Sitting',
  'Standing',
  'Waving',
  'Clapping',
  'Bending',
  'Unknown / Uncertain',
];

export const SessionHistoryPage: React.FC = () => {
  const navigate = useNavigate();
  const { globalSearch, setSelectedSessionId, pushToast } = useApp();

  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(globalSearch);
  const [activityFilter, setActivityFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<'created_at' | 'duration' | 'confidence'>('created_at');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');

  const [deleteTarget, setDeleteTarget] = useState<SessionSummary | null>(null);
  const [inspected, setInspected] = useState<SessionDetail | null>(null);

  useEffect(() => {
    setSearch(globalSearch);
  }, [globalSearch]);

  const fetchSessions = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string> = {
        sort_by: sortBy,
        sort_order: sortOrder,
      };
      if (search.trim()) params.search = search.trim();
      if (activityFilter !== 'all') params.activity = activityFilter;
      if (dateFrom) params.date_from = dateFrom;
      if (dateTo) params.date_to = dateTo;
      const list = await api.getSessions(params);
      setSessions(list);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Failed to load sessions',
        message: err instanceof Error ? err.message : 'Database query failed',
      });
    } finally {
      setLoading(false);
    }
  }, [search, activityFilter, dateFrom, dateTo, sortBy, sortOrder, pushToast]);

  useEffect(() => {
    fetchSessions();
  }, [fetchSessions]);

  const handleOpenDetail = async (id: string) => {
    try {
      const detail = await api.getSessionDetail(id);
      setInspected(detail);
      setSelectedSessionId(id);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Unable to load session details',
        message: err instanceof Error ? err.message : 'Not found',
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteSession(deleteTarget.id);
      setSessions((prev) => prev.filter((s) => s.id !== deleteTarget.id));
      if (inspected?.id === deleteTarget.id) setInspected(null);
      pushToast({ type: 'success', title: 'Session deleted' });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Delete failed',
        message: err instanceof Error ? err.message : 'Unable to delete session',
      });
    } finally {
      setDeleteTarget(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-100">Session History</h2>
        <p className="text-xs text-slate-400">
          Search, filter, inspect, export, and manage all recorded live webcam and video analysis sessions in SQLite.
        </p>
      </div>

      {/* Filters Toolbar */}
      <div className="grid grid-cols-1 gap-3 rounded-lg border border-white/[0.08] bg-[#11141C] p-3.5 sm:grid-cols-2 lg:grid-cols-6 text-xs">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, ID, or activity..."
            className="h-8 w-full rounded-md border border-white/10 bg-[#0B0D12] pl-8 pr-3 text-slate-200"
          />
        </div>

        <select
          value={activityFilter}
          onChange={(e) => setActivityFilter(e.target.value)}
          className="h-8 rounded-md border border-white/10 bg-[#0B0D12] px-2.5 text-slate-200"
        >
          {ACTIVITIES.map((a) => (
            <option key={a} value={a}>
              {a === 'all' ? 'All Activities' : a}
            </option>
          ))}
        </select>

        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          className="h-8 rounded-md border border-white/10 bg-[#0B0D12] px-2.5 text-slate-200"
          title="Filter from date"
        />

        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          className="h-8 rounded-md border border-white/10 bg-[#0B0D12] px-2.5 text-slate-200"
          title="Filter to date"
        />

        <div className="flex gap-1.5">
          <select
            value={`${sortBy}:${sortOrder}`}
            onChange={(e) => {
              const [by, ord] = e.target.value.split(':') as [
                'created_at' | 'duration' | 'confidence',
                'desc' | 'asc',
              ];
              setSortBy(by);
              setSortOrder(ord);
            }}
            className="h-8 flex-1 rounded-md border border-white/10 bg-[#0B0D12] px-2 text-slate-200"
          >
            <option value="created_at:desc">Newest First</option>
            <option value="created_at:asc">Oldest First</option>
            <option value="duration:desc">Longest Duration</option>
            <option value="duration:asc">Shortest Duration</option>
            <option value="confidence:desc">Highest Confidence</option>
          </select>
        </div>
      </div>

      {/* Table or Empty State */}
      {loading ? (
        <div className="flex h-48 items-center justify-center text-xs text-slate-400">
          <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Loading session records...
        </div>
      ) : sessions.length === 0 ? (
        <EmptyState
          icon={History}
          title="No Matching Sessions Found"
          description="Try clearing search/date filters or record a new Live Detection or Video Analysis session."
        />
      ) : (
        <div className="rounded-lg border border-white/[0.08] bg-[#11141C] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-slate-400">
                <th className="p-3.5">Session</th>
                <th className="p-3.5">Type</th>
                <th className="p-3.5">Date &amp; Time</th>
                <th className="p-3.5">Duration</th>
                <th className="p-3.5">Dominant Activity</th>
                <th className="p-3.5">People</th>
                <th className="p-3.5">Avg Confidence</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {sessions.map((s) => (
                <tr key={s.id} className="hover:bg-white/[0.02]">
                  <td className="p-3.5">
                    <p className="font-medium text-slate-200">{s.title}</p>
                    <p className="font-mono text-[10px] text-slate-500">{s.id.slice(0, 12)}...</p>
                  </td>
                  <td className="p-3.5">
                    <Badge variant={s.session_type === 'live_webcam' ? 'cyan' : 'violet'}>
                      {s.session_type === 'live_webcam' ? 'Live Webcam' : 'Video Upload'}
                    </Badge>
                  </td>
                  <td className="p-3.5 text-slate-400 font-mono text-[11px]">
                    {new Date(s.created_at).toLocaleString()}
                  </td>
                  <td className="p-3.5 font-mono text-slate-200 tabular-nums">
                    {s.duration_seconds.toFixed(1)}s
                  </td>
                  <td className="p-3.5">
                    <span className="font-medium text-cyan-300">
                      {s.dominant_activity || 'None'}
                    </span>
                  </td>
                  <td className="p-3.5 font-mono text-slate-300">{s.unique_persons_count}</td>
                  <td className="p-3.5 font-mono text-emerald-400 tabular-nums">
                    {(s.avg_confidence * 100).toFixed(1)}%
                  </td>
                  <td className="p-3.5">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenDetail(s.id)}
                        className="rounded border border-white/10 bg-[#171B26] px-2 py-1 text-[11px] text-slate-200 hover:bg-white/10"
                      >
                        Details
                      </button>
                      <a
                        href={api.getReportUrl(s.id, 'json')}
                        download
                        title="Download Session JSON"
                        className="rounded border border-white/10 bg-[#171B26] p-1.5 text-slate-300 hover:text-cyan-300"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(s)}
                        title="Delete Session"
                        className="rounded border border-rose-500/20 bg-rose-500/10 p-1.5 text-rose-400 hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Session Details Drawer/Card */}
      {inspected && (
        <div className="rounded-lg border border-violet-500/30 bg-[#11141C] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">{inspected.title}</h3>
              <p className="font-mono text-[11px] text-slate-500">ID: {inspected.id}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => navigate('/timeline')}
                className="inline-flex items-center gap-1 rounded border border-white/10 bg-[#171B26] px-2.5 py-1 text-xs text-slate-200 hover:bg-white/10"
              >
                Timeline <ExternalLink className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/pose')}
                className="inline-flex items-center gap-1 rounded border border-white/10 bg-[#171B26] px-2.5 py-1 text-xs text-slate-200 hover:bg-white/10"
              >
                Pose Angles <ExternalLink className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/reports')}
                className="inline-flex items-center gap-1 rounded bg-violet-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-violet-500"
              >
                Export Reports
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
            <div className="rounded bg-[#0B0D12] p-2.5">
              <p className="text-slate-500">Processed Frames</p>
              <p className="font-mono text-slate-200">{inspected.processed_frames}</p>
            </div>
            <div className="rounded bg-[#0B0D12] p-2.5">
              <p className="text-slate-500">Mean Inference</p>
              <p className="font-mono text-slate-200">{inspected.avg_inference_ms.toFixed(2)} ms</p>
            </div>
            <div className="rounded bg-[#0B0D12] p-2.5">
              <p className="text-slate-500">Transitions</p>
              <p className="font-mono text-slate-200">{inspected.transitions_count}</p>
            </div>
            <div className="rounded bg-[#0B0D12] p-2.5">
              <p className="text-slate-500">Activities</p>
              <p className="text-cyan-300 truncate">
                {inspected.activities_detected.join(', ') || 'None'}
              </p>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={deleteTarget !== null}
        title="Delete Analysis Session?"
        description={`This will permanently remove "${deleteTarget?.title || ''}" and all associated pose/activity events from SQLite.`}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
