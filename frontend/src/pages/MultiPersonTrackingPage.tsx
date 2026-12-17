import React, { useEffect, useState } from 'react';
import { RefreshCw, Users, Info } from 'lucide-react';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import type { SessionDetail, SessionSummary } from '../types';
import { EmptyState } from '../components/ui/EmptyState';
import { Badge } from '../components/ui/Badge';
import { TrajectoryPlot } from '../components/TrajectoryPlot';

export const MultiPersonTrackingPage: React.FC = () => {
  const { health, selectedSessionId, setSelectedSessionId } = useApp();
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [selectedPid, setSelectedPid] = useState<number | 'all'>('all');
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

  const handleSelectSession = async (id: string) => {
    setSelectedSessionId(id);
    setSelectedPid('all');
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
        <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Loading person tracks...
      </div>
    );
  }

  const personList = detail ? Object.values(detail.person_summaries || {}) : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Multi-Person Recognition &amp; Tracking
          </h2>
          <p className="text-xs text-slate-400">
            MediaPipe PoseLandmarker multi-pose detection paired with IoU &amp; centroid ID tracking across frames.
          </p>
        </div>

        {sessions.length > 0 && detail && (
          <select
            value={detail.id}
            onChange={(e) => handleSelectSession(e.target.value)}
            className="h-9 rounded-md border border-white/10 bg-[#11141C] px-3 text-xs text-slate-200"
          >
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title} ({s.unique_persons_count} person{s.unique_persons_count === 1 ? '' : 's'})
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Mode Transparency Banner */}
      <div className="flex items-start gap-3 rounded-lg border border-cyan-500/25 bg-cyan-500/10 p-3.5 text-xs text-cyan-200">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
        <div>
          <p className="font-semibold">
            Supported Tracking Mode:{' '}
            {health?.multi_person_supported
              ? 'Single-Person & Multi-Person (Up to 4 Poses via MediaPipe PoseLandmarker)'
              : 'Single-Person Mode Only (Legacy MediaPipe Pose)'}
          </p>
          <p className="mt-0.5 text-cyan-200/80">
            Toggle Multi-Person Mode in Live Detection, Video Analysis, or Settings to track multiple individuals simultaneously with persistent Person IDs and independent temporal activity buffers.
          </p>
        </div>
      </div>

      {!detail || personList.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No Tracked Persons in Selected Session"
          description="Record a live session or analyze a video with one or more people in frame to inspect per-person activity timelines and movement paths."
        />
      ) : (
        <>
          {/* Per-Person Cards */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {personList.map((p) => {
              const isActive = selectedPid === p.person_id;
              return (
                <button
                  key={p.person_id}
                  type="button"
                  onClick={() =>
                    setSelectedPid((prev) => (prev === p.person_id ? 'all' : p.person_id))
                  }
                  className={`rounded-lg border p-4 text-left transition-colors ${
                    isActive
                      ? 'border-cyan-400/60 bg-[#151A26]'
                      : 'border-white/[0.08] bg-[#11141C] hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-100">
                      Person ID #{p.person_id}
                    </span>
                    <Badge variant="violet">{p.dominant_activity || 'Unknown'}</Badge>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded bg-[#0B0D12] p-2">
                      <p className="text-slate-500">Tracked Samples</p>
                      <p className="font-mono text-slate-200">{p.event_count}</p>
                    </div>
                    <div className="rounded bg-[#0B0D12] p-2">
                      <p className="text-slate-500">Avg Confidence</p>
                      <p className="font-mono text-emerald-400">
                        {(p.avg_confidence * 100).toFixed(1)}%
                      </p>
                    </div>
                    <div className="rounded bg-[#0B0D12] p-2">
                      <p className="text-slate-500">Mean Intensity</p>
                      <p className="font-mono text-cyan-300">
                        {p.avg_movement_intensity.toFixed(4)}
                      </p>
                    </div>
                    <div className="rounded bg-[#0B0D12] p-2">
                      <p className="text-slate-500">Image Displacement</p>
                      <p className="font-mono text-slate-200">
                        {p.image_plane_displacement.toFixed(2)} u
                      </p>
                    </div>
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1">
                    {Object.entries(p.activity_counts).map(([act, cnt]) => (
                      <span
                        key={act}
                        className="rounded border border-white/[0.06] bg-[#0B0D12] px-1.5 py-0.5 text-[10px] text-slate-300"
                      >
                        {act}: {cnt}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Trajectory & Individual Event History */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4 lg:col-span-6">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-slate-200">
                  {selectedPid === 'all'
                    ? 'All Persons Movement Trajectory'
                    : `Person #${selectedPid} Movement Trajectory`}
                </h3>
                {selectedPid !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setSelectedPid('all')}
                    className="text-xs text-cyan-400 hover:text-cyan-300"
                  >
                    Show All
                  </button>
                )}
              </div>
              <TrajectoryPlot
                points={detail.trajectory_points}
                selectedPersonId={selectedPid}
                height={240}
              />
            </div>

            <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4 lg:col-span-6">
              <h3 className="text-sm font-semibold text-slate-200 mb-3">
                Individual Activity History
              </h3>
              <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                {detail.events
                  .filter((ev) => selectedPid === 'all' || ev.person_id === selectedPid)
                  .slice(0, 100)
                  .map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between rounded border border-white/[0.06] bg-[#0B0D12] px-3 py-1.5 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <Badge variant="cyan">P{ev.person_id}</Badge>
                        <span className="font-medium text-slate-200">{ev.activity}</span>
                      </div>
                      <div className="flex items-center gap-3 font-mono text-[11px]">
                        <span className="text-slate-400">{ev.timestamp_sec.toFixed(2)}s</span>
                        <span className="text-emerald-400">
                          {(ev.confidence * 100).toFixed(0)}%
                        </span>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
