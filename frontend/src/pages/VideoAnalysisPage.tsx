import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Download,
  FileText,
  Film,
  Loader2,
  Play,
  StopCircle,
  Upload,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { api, resolveStorageUrl } from '../services/api';
import { useApp } from '../context/AppContext';
import type { SessionDetail, VideoJobStatus } from '../types';
import { Badge } from '../components/ui/Badge';
import { TrajectoryPlot } from '../components/TrajectoryPlot';

export const VideoAnalysisPage: React.FC = () => {
  const navigate = useNavigate();
  const { settings, health, pushToast, setSelectedSessionId } = useApp();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploadPct, setUploadPct] = useState<number>(0);
  const [uploading, setUploading] = useState(false);

  const [job, setJob] = useState<VideoJobStatus | null>(null);
  const [resultSession, setResultSession] = useState<SessionDetail | null>(null);
  const [dragOver, setDragOver] = useState(false);

  // Analysis options
  const [analysisTitle, setAnalysisTitle] = useState('');
  const [sampleStride, setSampleStride] = useState(2);
  const [multiPerson, setMultiPerson] = useState(settings.multi_person_mode);
  const [annotateVideo, setAnnotateVideo] = useState(true);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  // Poll active video processing job
  useEffect(() => {
    if (!job || (job.status !== 'queued' && job.status !== 'processing')) return;
    const timer = window.setInterval(async () => {
      try {
        const updated = await api.getVideoJobStatus(job.id);
        setJob(updated);
        if (updated.status === 'completed') {
          const res = await api.getVideoJobResult(updated.id);
          setResultSession(res.session);
          setSelectedSessionId(res.session.id);
          pushToast({
            type: 'success',
            title: 'Video analysis completed',
            message: `Detected ${res.session.activities_detected.join(', ') || 'pose frames'}.`,
          });
        } else if (updated.status === 'failed') {
          pushToast({
            type: 'error',
            title: 'Video analysis failed',
            message: updated.error_message || 'Unknown processing error',
          });
        }
      } catch {
        // retry next tick
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [job, pushToast, setSelectedSessionId]);

  const handleFileSelect = async (file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!['mp4', 'avi', 'mov', 'webm'].includes(ext)) {
      pushToast({
        type: 'error',
        title: 'Unsupported video format',
        message: 'Supported formats: MP4, AVI, MOV, WebM.',
      });
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(file));
    setAnalysisTitle(`Video: ${file.name}`);
    setResultSession(null);
    setJob(null);
    setUploading(true);
    setUploadPct(0);

    try {
      const res = await api.uploadVideo(file, (pct) => setUploadPct(pct));
      setJob({
        id: res.job_id,
        session_id: null,
        original_filename: res.original_filename,
        file_size_bytes: res.file_size_bytes,
        status: 'uploaded',
        progress: 0,
        current_frame: 0,
        total_frames: res.video_metadata.frame_count || 0,
        video_metadata: res.video_metadata,
        annotated_path: null,
        error_message: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      pushToast({ type: 'success', title: 'Video uploaded & validated' });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Upload failed',
        message: err instanceof Error ? err.message : 'Unable to upload file',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleStartAnalysis = async () => {
    if (!job) return;
    try {
      const started = await api.analyzeVideo({
        job_id: job.id,
        title: analysisTitle || `Video: ${job.original_filename}`,
        confidence_threshold: settings.confidence_threshold,
        landmark_threshold: settings.landmark_threshold,
        smoothing_window: settings.smoothing_window,
        multi_person_mode: multiPerson,
        sample_stride: sampleStride,
        annotate_video: annotateVideo,
      });
      setJob(started);
      pushToast({ type: 'info', title: 'Background video processing started' });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Unable to start analysis',
        message: err instanceof Error ? err.message : 'Request failed',
      });
    }
  };

  const handleCancelAnalysis = async () => {
    if (!job) return;
    try {
      const cancelled = await api.cancelVideoJob(job.id);
      setJob(cancelled);
      pushToast({ type: 'warning', title: 'Analysis cancellation requested' });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Cancel failed',
        message: err instanceof Error ? err.message : 'Unable to cancel',
      });
    }
  };

  const annotatedSrc = job?.annotated_path ? resolveStorageUrl(job.annotated_path) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Video Upload &amp; Frame-by-Frame Analysis
          </h2>
          <p className="text-xs text-slate-400">
            Upload MP4, AVI, MOV, or WebM files for background MediaPipe pose estimation, activity classification, and timeline extraction.
          </p>
        </div>
      </div>

      {/* Upload Dropzone + Video Preview */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f) handleFileSelect(f);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`cursor-pointer rounded-lg border-2 border-dashed p-8 text-center transition-colors ${
              dragOver
                ? 'border-cyan-400 bg-cyan-500/10'
                : 'border-white/15 bg-[#11141C] hover:border-violet-500/50'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".mp4,.avi,.mov,.webm,video/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFileSelect(f);
              }}
            />
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg border border-white/10 bg-[#171C28] text-violet-400">
              <Upload className="h-5 w-5" />
            </div>
            <p className="mt-3 text-sm font-medium text-slate-200">
              Drop video file here or click to browse
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Supports MP4, AVI, MOV, WebM (max 250 MB)
            </p>
            {uploading && (
              <div className="mt-4">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full bg-cyan-400 transition-all"
                    style={{ width: `${uploadPct}%` }}
                  />
                </div>
                <p className="mt-1 text-[11px] text-cyan-300">Uploading... {uploadPct}%</p>
              </div>
            )}
          </div>

          {/* File Metadata & Processing Controls */}
          {job && (
            <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200 truncate">
                  {job.original_filename}
                </span>
                <Badge
                  variant={
                    job.status === 'completed'
                      ? 'emerald'
                      : job.status === 'failed' || job.status === 'cancelled'
                        ? 'rose'
                        : job.status === 'processing'
                          ? 'cyan'
                          : 'violet'
                  }
                >
                  {job.status}
                </Badge>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded border border-white/[0.06] bg-[#0B0D12] p-2">
                  <p className="text-slate-500">Resolution</p>
                  <p className="font-mono text-slate-200">
                    {job.video_metadata.width} × {job.video_metadata.height}
                  </p>
                </div>
                <div className="rounded border border-white/[0.06] bg-[#0B0D12] p-2">
                  <p className="text-slate-500">Duration / FPS</p>
                  <p className="font-mono text-slate-200">
                    {job.video_metadata.duration_seconds}s · {job.video_metadata.fps} fps
                  </p>
                </div>
                <div className="rounded border border-white/[0.06] bg-[#0B0D12] p-2">
                  <p className="text-slate-500">Total Frames</p>
                  <p className="font-mono text-slate-200">{job.total_frames}</p>
                </div>
                <div className="rounded border border-white/[0.06] bg-[#0B0D12] p-2">
                  <p className="text-slate-500">File Size</p>
                  <p className="font-mono text-slate-200">
                    {(job.file_size_bytes / (1024 * 1024)).toFixed(2)} MB
                  </p>
                </div>
              </div>

              <div className="space-y-3 border-t border-white/[0.06] pt-3 text-xs">
                <div>
                  <label className="text-slate-400">Session Title</label>
                  <input
                    type="text"
                    value={analysisTitle}
                    onChange={(e) => setAnalysisTitle(e.target.value)}
                    className="mt-1 w-full rounded-md border border-white/10 bg-[#0B0D12] px-2.5 py-1.5 text-slate-200"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-slate-400">Frame Stride</label>
                    <select
                      value={sampleStride}
                      onChange={(e) => setSampleStride(Number(e.target.value))}
                      className="mt-1 w-full rounded-md border border-white/10 bg-[#0B0D12] px-2 py-1.5 text-slate-200"
                    >
                      <option value={1}>Every frame (1x)</option>
                      <option value={2}>Every 2nd frame (2x faster)</option>
                      <option value={3}>Every 3rd frame (3x faster)</option>
                    </select>
                  </div>
                  <div className="flex flex-col justify-end gap-1.5">
                    <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={multiPerson}
                        disabled={!health?.multi_person_supported}
                        onChange={(e) => setMultiPerson(e.target.checked)}
                      />
                      Multi-Person
                    </label>
                    <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={annotateVideo}
                        onChange={(e) => setAnnotateVideo(e.target.checked)}
                      />
                      Export Annotated Video
                    </label>
                  </div>
                </div>
              </div>

              {/* Progress Bar */}
              {(job.status === 'processing' || job.status === 'queued') && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" />
                      Processing frame {job.current_frame} / {job.total_frames}
                    </span>
                    <span className="font-mono text-cyan-300">{job.progress.toFixed(1)}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full bg-gradient-to-r from-violet-500 to-cyan-400 transition-all"
                      style={{ width: `${job.progress}%` }}
                    />
                  </div>
                </div>
              )}

              {job.error_message && (
                <div className="flex items-start gap-2 rounded border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-300">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{job.error_message}</span>
                </div>
              )}

              <div className="flex gap-2">
                {job.status === 'processing' || job.status === 'queued' ? (
                  <button
                    type="button"
                    onClick={handleCancelAnalysis}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-rose-500/40 bg-rose-600/20 px-3 py-2 text-xs font-medium text-rose-200 hover:bg-rose-600/30"
                  >
                    <StopCircle className="h-3.5 w-3.5" />
                    Cancel Analysis
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleStartAnalysis}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-violet-600 px-3 py-2 text-xs font-medium text-white hover:bg-violet-500"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Start Analysis
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right: Video Preview / Annotated Video Output */}
        <div className="space-y-4 lg:col-span-7">
          <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Film className="h-4 w-4 text-cyan-400" />
                <h3 className="text-sm font-semibold text-slate-200">
                  {annotatedSrc ? 'Annotated Output Preview' : 'Source Video Preview'}
                </h3>
              </div>
              {annotatedSrc && job && (
                <a
                  href={api.getVideoDownloadUrl(job.id)}
                  download
                  className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/30 bg-cyan-500/15 px-2.5 py-1 text-xs font-medium text-cyan-300 hover:bg-cyan-500/25"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Processed Video
                </a>
              )}
            </div>

            {annotatedSrc || previewUrl ? (
              <video
                key={annotatedSrc || previewUrl}
                src={annotatedSrc || previewUrl || undefined}
                controls
                className="aspect-video w-full rounded-md border border-white/[0.08] bg-black"
              />
            ) : (
              <div className="flex aspect-video w-full flex-col items-center justify-center rounded-md border border-dashed border-white/10 bg-[#0B0D12] text-center">
                <Film className="h-7 w-7 text-slate-600" />
                <p className="mt-2 text-xs text-slate-400">
                  Select a video file to preview source footage and annotated pose output.
                </p>
              </div>
            )}
          </div>

          {/* Post-Analysis Results Summary */}
          {resultSession && (
            <div className="space-y-4 rounded-lg border border-white/[0.08] bg-[#11141C] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  <h3 className="text-sm font-semibold text-slate-100">
                    Analysis Results Summary
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedSessionId(resultSession.id);
                    navigate('/reports');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-violet-500/30 bg-violet-500/15 px-2.5 py-1 text-xs font-medium text-violet-300 hover:bg-violet-500/25"
                >
                  <FileText className="h-3.5 w-3.5" />
                  Export PDF / CSV / JSON
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                <div className="rounded border border-white/[0.06] bg-[#0B0D12] p-2.5">
                  <p className="text-slate-500">Dominant Activity</p>
                  <p className="mt-0.5 font-semibold text-cyan-300">
                    {resultSession.dominant_activity || 'None'}
                  </p>
                </div>
                <div className="rounded border border-white/[0.06] bg-[#0B0D12] p-2.5">
                  <p className="text-slate-500">Avg Confidence</p>
                  <p className="mt-0.5 font-mono font-semibold text-emerald-400">
                    {(resultSession.avg_confidence * 100).toFixed(1)}%
                  </p>
                </div>
                <div className="rounded border border-white/[0.06] bg-[#0B0D12] p-2.5">
                  <p className="text-slate-500">Transitions</p>
                  <p className="mt-0.5 font-mono font-semibold text-slate-200">
                    {resultSession.transitions_count}
                  </p>
                </div>
                <div className="rounded border border-white/[0.06] bg-[#0B0D12] p-2.5">
                  <p className="text-slate-500">Mean Inference</p>
                  <p className="mt-0.5 font-mono font-semibold text-slate-200">
                    {resultSession.avg_inference_ms.toFixed(1)} ms
                  </p>
                </div>
              </div>

              {/* Activity Durations */}
              <div>
                <p className="text-xs font-medium text-slate-300 mb-2">
                  Detected Activity Durations
                </p>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(resultSession.activity_durations).map(([act, dur]) => (
                    <span
                      key={act}
                      className="rounded border border-white/10 bg-[#0B0D12] px-2.5 py-1 text-xs text-slate-200"
                    >
                      {act}: <span className="font-mono text-cyan-300">{dur.toFixed(1)}s</span>
                    </span>
                  ))}
                </div>
              </div>

              {/* Movement Trajectory */}
              <div>
                <p className="text-xs font-medium text-slate-300 mb-2">
                  Body-Center Movement Trajectory
                </p>
                <TrajectoryPlot points={resultSession.trajectory_points} height={190} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
