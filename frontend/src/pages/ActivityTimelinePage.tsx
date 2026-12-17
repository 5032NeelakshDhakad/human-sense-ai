import React, { useEffect, useState } from 'react';
import { ArrowRight, Clock, RefreshCw } from 'lucide-react';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import type { SessionDetail, SessionSummary, TimelineSegment } from '../types';
import { EmptyState } from '../components/ui/EmptyState';
import { Badge } from '../components/ui/Badge';

const ACTIVITY_COLORS: Record<string, string> = {
  Walking: '#22D3EE',
  Running: '#F59E0B',
  Jumping: '#EC4899',
  Sitting: '#6366F1',
  Standing: '#10B981',
  Waving: '#8B5CF6',
  Clapping: '#14B8A6',
  Bending: '#F97316',
  'Unknown / Uncertain': '#475569',
};

export const ActivityTimelinePage: React.FC = () => {
  const { selectedSessionId, setSelectedSessionId } = useApp();
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [selectedSeg, setSelectedSeg] = useState<TimelineSegment | null>(null);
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
          setSelectedSeg(d.timeline_segments[0] || null);
        }
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [selectedSessionId, setSelectedSessionId]);

  const handleSelectSession = async (id: string) => {
    setSelectedSessionId(id);
    setLoading(true);
    try {
      const d = await api.getSessionDetail(id);
      setDetail(d);
      setSelectedSeg(d.timeline_segments[0] || null);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center text-xs text-slate-400">
        <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Loading activity timeline...
      </div>
    );
  }

  if (!detail || detail.timeline_segments.length === 0) {
    return (
      <EmptyState
        icon={Clock}
        title="No Timeline Segments Found"
        description="Analyze a video or record a live session to inspect smoothed temporal activity segments and state transitions."
      />
    );
  }

  const totalDur = Math.max(
    detail.timeline_segments.reduce((acc, seg) => acc + seg.duration, 0),
    0.1,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Activity Timeline &amp; Transition Engine
          </h2>
          <p className="text-xs text-slate-400">
            Click any horizontal segment to inspect timestamps, duration, confidence, and transition origin.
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

      {/* Interactive Horizontal Timeline */}
      <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-200">
            Interactive Temporal Activity Bar
          </h3>
          <span className="font-mono text-xs text-slate-400">
            Total Segmented Duration: {totalDur.toFixed(2)}s
          </span>
        </div>

        <div className="flex h-12 w-full overflow-hidden rounded-md border border-white/10 bg-[#0B0D12]">
          {detail.timeline_segments.map((seg) => {
            const widthPct = Math.max(2, (seg.duration / totalDur) * 100);
            const color = ACTIVITY_COLORS[seg.activity] || '#64748B';
            const isSelected = selectedSeg?.id === seg.id;
            return (
              <button
                key={seg.id}
                type="button"
                onClick={() => setSelectedSeg(seg)}
                title={`${seg.activity} (${seg.start_time.toFixed(1)}s - ${seg.end_time.toFixed(1)}s)`}
                style={{ width: `${widthPct}%`, backgroundColor: color }}
                className={`relative flex items-center justify-center px-1 text-[11px] font-semibold text-slate-950 transition-all hover:brightness-110 ${
                  isSelected ? 'ring-2 ring-inset ring-white' : 'opacity-90'
                }`}
              >
                <span className="truncate">{seg.activity}</span>
              </button>
            );
          })}
        </div>

        {/* Legend */}
        <div className="flex flex-wrap gap-2">
          {Array.from(new Set(detail.timeline_segments.map((s) => s.activity))).map((act) => (
            <span
              key={act}
              className="inline-flex items-center gap-1.5 rounded border border-white/[0.06] bg-[#0B0D12] px-2 py-0.5 text-[11px] text-slate-300"
            >
              <span
                className="h-2.5 w-2.5 rounded-sm"
                style={{ backgroundColor: ACTIVITY_COLORS[act] || '#64748B' }}
              />
              {act}
            </span>
          ))}
        </div>
      </div>

      {/* Segment Details Inspector + Transitions List */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4 lg:col-span-5">
          <h3 className="text-sm font-semibold text-slate-200">
            Selected Segment Inspector
          </h3>
          {selectedSeg ? (
            <div className="mt-3 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-lg font-bold text-slate-100">{selectedSeg.activity}</span>
                <Badge variant="cyan">Segment #{selectedSeg.id}</Badge>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded border border-white/[0.06] bg-[#0B0D12] p-2.5">
                  <p className="text-slate-500">Start Timestamp</p>
                  <p className="font-mono text-slate-200">{selectedSeg.start_time.toFixed(2)}s</p>
                </div>
                <div className="rounded border border-white/[0.06] bg-[#0B0D12] p-2.5">
                  <p className="text-slate-500">End Timestamp</p>
                  <p className="font-mono text-slate-200">{selectedSeg.end_time.toFixed(2)}s</p>
                </div>
                <div className="rounded border border-white/[0.06] bg-[#0B0D12] p-2.5">
                  <p className="text-slate-500">Duration</p>
                  <p className="font-mono text-cyan-300">{selectedSeg.duration.toFixed(2)}s</p>
                </div>
                <div className="rounded border border-white/[0.06] bg-[#0B0D12] p-2.5">
                  <p className="text-slate-500">Avg Confidence</p>
                  <p className="font-mono text-emerald-400">
                    {(selectedSeg.avg_confidence * 100).toFixed(1)}%
                  </p>
                </div>
              </div>
              <div className="rounded border border-white/[0.06] bg-[#0B0D12] p-2.5">
                <p className="text-slate-500">Transition Origin</p>
                <p className="mt-0.5 text-slate-200">
                  {selectedSeg.transition_from
                    ? `${selectedSeg.transition_from} → ${selectedSeg.activity}`
                    : 'Initial segment in session'}
                </p>
              </div>
              <div className="rounded border border-white/[0.06] bg-[#0B0D12] p-2.5">
                <p className="text-slate-500">Persons &amp; Events</p>
                <p className="mt-0.5 text-slate-200">
                  Person IDs: {selectedSeg.person_ids.map((id) => `P${id}`).join(', ')} ·{' '}
                  {selectedSeg.event_count} frame samples
                </p>
              </div>
            </div>
          ) : (
            <p className="mt-4 text-xs text-slate-500">Click any segment above to inspect.</p>
          )}
        </div>

        <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4 lg:col-span-7">
          <h3 className="text-sm font-semibold text-slate-200">
            Detected Activity Transitions ({detail.transitions.length})
          </h3>
          <p className="text-[11px] text-slate-500">
            Chronological state changes produced by temporal smoothing &amp; segment debounce
          </p>
          <div className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1">
            {detail.transitions.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500">
                No activity transitions observed in this session.
              </p>
            ) : (
              detail.transitions.map((tr) => (
                <div
                  key={tr.id}
                  className="flex items-center justify-between rounded border border-white/[0.06] bg-[#0B0D12] px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-slate-500">#{tr.id}</span>
                    <span className="font-medium text-slate-200">{tr.from_activity}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-violet-400" />
                    <span className="font-medium text-cyan-300">{tr.to_activity}</span>
                  </div>
                  <div className="flex items-center gap-3 font-mono text-[11px]">
                    <span className="text-slate-400">t = {tr.timestamp_sec.toFixed(2)}s</span>
                    <span className="text-emerald-400">{(tr.confidence * 100).toFixed(0)}%</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
