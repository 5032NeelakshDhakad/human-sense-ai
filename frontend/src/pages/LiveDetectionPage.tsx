import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  CameraOff,
  CircleDot,
  Pause,
  Play,
  RotateCcw,
  Square,
  Users,
  AlertTriangle,
  Eye,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getWebSocketUrl } from '../services/api';
import type { DetectedPerson, LivePredictionMessage } from '../types';
import { SkeletonOverlayCanvas } from '../components/SkeletonOverlayCanvas';
import { Badge } from '../components/ui/Badge';

interface PredictionHistoryItem {
  id: number;
  time: string;
  activity: string;
  confidence: number;
  status: string;
}

export const LiveDetectionPage: React.FC = () => {
  const { settings, health, pushToast, setSelectedSessionId } = useApp();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const loopTimerRef = useRef<number | null>(null);
  const inFlightRef = useRef<boolean>(false);
  const pausedRef = useRef<boolean>(false);

  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [selectedCamera, setSelectedCamera] = useState<string>(settings.selected_camera_id || '');
  const [cameraActive, setCameraActive] = useState(false);
  const [detectionPaused, setDetectionPaused] = useState(false);
  const [recordingSession, setRecordingSession] = useState(false);
  const [sessionTitle, setSessionTitle] = useState('Live Webcam Analysis');
  const [wsStatus, setWsStatus] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Live visualization & detection parameters
  const [showSkeleton, setShowSkeleton] = useState(settings.show_skeleton);
  const [showLandmarks, setShowLandmarks] = useState(settings.show_landmarks);
  const [showAngles, setShowAngles] = useState(settings.show_angles);
  const [showBbox, setShowBbox] = useState(settings.show_bbox);
  const [skeletonColor, setSkeletonColor] = useState(settings.skeleton_color);
  const [confidenceThreshold, setConfidenceThreshold] = useState(settings.confidence_threshold);
  const [landmarkThreshold, setLandmarkThreshold] = useState(settings.landmark_threshold);
  const [smoothingWindow, setSmoothingWindow] = useState(settings.smoothing_window);
  const [multiPersonMode, setMultiPersonMode] = useState(settings.multi_person_mode);
  const [mirrored, setMirrored] = useState(true);

  // Live prediction outputs
  const [persons, setPersons] = useState<DetectedPerson[]>([]);
  const [peopleCount, setPeopleCount] = useState(0);
  const [fps, setFps] = useState(0);
  const [latencyMs, setLatencyMs] = useState(0);
  const [inferenceMs, setInferenceMs] = useState(0);
  const [history, setHistory] = useState<PredictionHistoryItem[]>([]);
  const [activityCounter, setActivityCounter] = useState<Record<string, number>>({});

  const fpsWindowRef = useRef<number[]>([]);
  const sessionStartTimeRef = useRef<number>(0);

  // Keep config ref updated for frame capture loop
  const configRef = useRef({
    confidenceThreshold,
    landmarkThreshold,
    smoothingWindow,
    multiPersonMode,
    modelType: settings.model_type,
  });
  useEffect(() => {
    configRef.current = {
      confidenceThreshold,
      landmarkThreshold,
      smoothingWindow,
      multiPersonMode,
      modelType: settings.model_type,
    };
  }, [confidenceThreshold, landmarkThreshold, smoothingWindow, multiPersonMode, settings.model_type]);

  useEffect(() => {
    pausedRef.current = detectionPaused;
  }, [detectionPaused]);

  // Enumerate cameras
  const refreshCameras = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter((d) => d.kind === 'videoinput');
      setCameras(videoInputs);
      if (!selectedCamera && videoInputs.length > 0) {
        setSelectedCamera(videoInputs[0].deviceId);
      }
    } catch {
      // ignore before permission grant
    }
  }, [selectedCamera]);

  useEffect(() => {
    refreshCameras();
  }, [refreshCameras]);

  const stopCamera = useCallback(() => {
    if (loopTimerRef.current !== null) {
      window.clearInterval(loopTimerRef.current);
      loopTimerRef.current = null;
    }
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      if (ws.readyState === WebSocket.OPEN && recordingSession) {
        ws.send(JSON.stringify({ type: 'stop_session' }));
        // Allow server to flush session_saved response before closing socket
        window.setTimeout(() => {
          if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
            ws.close();
          }
        }, 600);
      } else {
        ws.close();
      }
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    inFlightRef.current = false;
    setCameraActive(false);
    setDetectionPaused(false);
    setRecordingSession(false);
    setWsStatus('disconnected');
    setPersons([]);
    setPeopleCount(0);
    setFps(0);
  }, [recordingSession]);

  // Stop webcam automatically when navigating away
  useEffect(() => {
    return () => {
      if (loopTimerRef.current !== null) {
        window.clearInterval(loopTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Browser camera API (getUserMedia) is not supported in this context.');
      return;
    }

    try {
      let stream: MediaStream;
      try {
        const constraints: MediaStreamConstraints = {
          video: selectedCamera
            ? { deviceId: { exact: selectedCamera }, width: { ideal: 640 }, height: { ideal: 480 } }
            : { width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        };
        stream = await navigator.mediaDevices.getUserMedia(constraints);
      } catch (firstErr) {
        if (selectedCamera) {
          // Stale or unavailable deviceId fallback to default camera
          stream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 640 }, height: { ideal: 480 } },
            audio: false,
          });
          setSelectedCamera('');
        } else {
          throw firstErr;
        }
      }
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
      setDetectionPaused(false);
      await refreshCameras();

      // Open WebSocket connection
      setWsStatus('connecting');
      const ws = new WebSocket(getWebSocketUrl('/ws/live-detection'));
      wsRef.current = ws;

      ws.onopen = () => {
        setWsStatus('connected');
        sessionStartTimeRef.current = performance.now();
        pushToast({ type: 'success', title: 'Live detection stream connected' });
      };

      ws.onmessage = (event) => {
        inFlightRef.current = false;
        const msg = JSON.parse(event.data) as LivePredictionMessage;

        if (msg.type === 'session_saved' && msg.session_id) {
          setSelectedSessionId(msg.session_id);
          pushToast({
            type: 'success',
            title: 'Live session saved to database',
            message: 'View full report in Session History or Behaviour Analytics.',
          });
        } else if (msg.type === 'error') {
          pushToast({ type: 'error', title: 'Inference error', message: msg.detail });
        } else if (msg.type === 'prediction') {
          const detected = msg.persons || [];
          setPersons(detected);
          setPeopleCount(msg.people_count || 0);
          setLatencyMs(msg.metrics?.total_latency_ms || 0);
          setInferenceMs(
            Number(((msg.metrics?.pose_ms || 0) + (msg.metrics?.classifier_ms || 0)).toFixed(1)),
          );

          const now = performance.now();
          fpsWindowRef.current = fpsWindowRef.current.filter((t) => now - t <= 1000);
          fpsWindowRef.current.push(now);
          setFps(fpsWindowRef.current.length);

          if (detected.length > 0) {
            const primary = detected[0];
            const act = primary.prediction.activity;
            setActivityCounter((prev) => ({
              ...prev,
              [act]: (prev[act] || 0) + 1,
            }));
            setHistory((prev) => [
              {
                id: Date.now() + Math.random(),
                time: new Date().toLocaleTimeString(),
                activity: act,
                confidence: primary.prediction.confidence,
                status: primary.prediction.status,
              },
              ...prev.slice(0, 19),
            ]);
          }
        }
      };

      ws.onerror = () => {
        inFlightRef.current = false;
        setWsStatus('disconnected');
        pushToast({
          type: 'error',
          title: 'WebSocket connection error',
          message: 'Unable to reach the FastAPI WebSocket endpoint. Verify the backend server is online.',
        });
      };

      ws.onclose = () => {
        inFlightRef.current = false;
        setWsStatus('disconnected');
      };

      // Frame streaming loop
      const intervalMs = Math.max(50, Math.round(1000 / Math.max(5, settings.target_fps || 15)));
      loopTimerRef.current = window.setInterval(() => {
        if (
          pausedRef.current ||
          inFlightRef.current ||
          !wsRef.current ||
          wsRef.current.readyState !== WebSocket.OPEN ||
          !videoRef.current ||
          videoRef.current.readyState < 2
        ) {
          return;
        }

        const vid = videoRef.current;
        let canvas = captureCanvasRef.current;
        if (!canvas) {
          canvas = document.createElement('canvas');
          captureCanvasRef.current = canvas;
        }
        const targetW = 480;
        const scale = targetW / Math.max(1, vid.videoWidth);
        const targetH = Math.max(1, Math.round(vid.videoHeight * scale));
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.drawImage(vid, 0, 0, targetW, targetH);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        const cfg = configRef.current;

        inFlightRef.current = true;
        wsRef.current.send(
          JSON.stringify({
            type: 'frame',
            image: dataUrl,
            timestamp_sec: (performance.now() - sessionStartTimeRef.current) / 1000,
            config: {
              confidence_threshold: cfg.confidenceThreshold,
              landmark_threshold: cfg.landmarkThreshold,
              smoothing_window: cfg.smoothingWindow,
              multi_person_mode: cfg.multiPersonMode,
              model_type: cfg.modelType,
            },
          }),
        );
      }, intervalMs);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Camera permission denied or device unavailable.';
      setCameraError(msg);
      pushToast({ type: 'error', title: 'Camera Access Failed', message: msg });
    }
  };

  const toggleRecording = () => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      pushToast({ type: 'warning', title: 'Start the camera stream before recording a session.' });
      return;
    }
    if (!recordingSession) {
      wsRef.current.send(JSON.stringify({ type: 'start_session', title: sessionTitle }));
      setRecordingSession(true);
      setActivityCounter({});
      setHistory([]);
      pushToast({ type: 'info', title: 'Recording live analysis session...' });
    } else {
      wsRef.current.send(JSON.stringify({ type: 'stop_session' }));
      setRecordingSession(false);
    }
  };

  const resetTracker = () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'reset_tracker' }));
    }
    setActivityCounter({});
    setHistory([]);
    setPersons([]);
    pushToast({ type: 'info', title: 'Tracker & activity counters reset' });
  };

  const primaryPerson = persons[0] || null;
  const primaryPred = primaryPerson?.prediction;

  return (
    <div className="space-y-5">
      {/* Warning if classifier is not yet trained */}
      {health && !health.classifier_loaded && (
        <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div>
            <p className="font-semibold">Activity Classifier Weights Not Loaded</p>
            <p className="mt-0.5 text-amber-200/80">
              MediaPipe Pose Landmarker will extract landmarks and joint angles, while activity predictions will report &quot;Unknown / Uncertain&quot; until a classifier is trained on the Model Performance page.
            </p>
          </div>
        </div>
      )}

      {/* Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.08] bg-[#11141C] p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedCamera}
            onChange={(e) => setSelectedCamera(e.target.value)}
            disabled={cameraActive}
            className="h-8 rounded-md border border-white/10 bg-[#0B0D12] px-2.5 text-xs text-slate-200 disabled:opacity-50"
            aria-label="Select camera"
          >
            {cameras.length === 0 ? (
              <option value="">Default Webcam</option>
            ) : (
              cameras.map((cam, idx) => (
                <option key={cam.deviceId} value={cam.deviceId}>
                  {cam.label || `Camera ${idx + 1}`}
                </option>
              ))
            )}
          </select>

          {!cameraActive ? (
            <button
              type="button"
              onClick={startCamera}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-violet-600 px-3 text-xs font-medium text-white hover:bg-violet-500"
            >
              <Camera className="h-3.5 w-3.5" />
              Start Camera
            </button>
          ) : (
            <button
              type="button"
              onClick={stopCamera}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-rose-600 px-3 text-xs font-medium text-white hover:bg-rose-500"
            >
              <CameraOff className="h-3.5 w-3.5" />
              Stop Camera
            </button>
          )}

          {cameraActive && (
            <button
              type="button"
              onClick={() => setDetectionPaused((p) => !p)}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/10 bg-[#171B26] px-3 text-xs font-medium text-slate-200 hover:bg-white/10"
            >
              {detectionPaused ? (
                <>
                  <Play className="h-3.5 w-3.5 text-emerald-400" />
                  Resume Detection
                </>
              ) : (
                <>
                  <Pause className="h-3.5 w-3.5 text-amber-400" />
                  Pause Detection
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={resetTracker}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/10 bg-[#171B26] px-3 text-xs font-medium text-slate-300 hover:bg-white/10"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>

        {/* Session Recording Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={sessionTitle}
            onChange={(e) => setSessionTitle(e.target.value)}
            disabled={recordingSession}
            placeholder="Session title..."
            className="h-8 w-44 rounded-md border border-white/10 bg-[#0B0D12] px-2.5 text-xs text-slate-200 disabled:opacity-50"
          />
          <button
            type="button"
            onClick={toggleRecording}
            disabled={!cameraActive || wsStatus !== 'connected'}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium disabled:opacity-40 ${
              recordingSession
                ? 'border border-rose-500/40 bg-rose-500/20 text-rose-300'
                : 'border border-cyan-500/30 bg-cyan-500/15 text-cyan-300 hover:bg-cyan-500/25'
            }`}
          >
            {recordingSession ? (
              <>
                <Square className="h-3 w-3 fill-current" />
                Stop &amp; Save Session
              </>
            ) : (
              <>
                <CircleDot className="h-3.5 w-3.5" />
                Record Session
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Workspace Grid */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left: Live Video Feed & Skeleton Overlay */}
        <div className="space-y-4 xl:col-span-8">
          <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-white/[0.08] bg-[#07090D]">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`h-full w-full object-contain ${mirrored ? '-scale-x-100' : ''}`}
            />

            {cameraActive && (
              <SkeletonOverlayCanvas
                videoRef={videoRef}
                persons={persons}
                showSkeleton={showSkeleton}
                showLandmarks={showLandmarks}
                showAngles={showAngles}
                showBbox={showBbox}
                skeletonColor={skeletonColor}
                landmarkThreshold={landmarkThreshold}
                mirrored={mirrored}
              />
            )}

            {/* Telemetry HUD */}
            <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-2">
              <Badge variant={wsStatus === 'connected' ? 'emerald' : 'default'}>
                {wsStatus === 'connected' ? 'WS Live' : wsStatus}
              </Badge>
              <Badge variant="cyan">{fps} FPS</Badge>
              <Badge variant="violet">{latencyMs.toFixed(0)} ms RTT</Badge>
              <Badge variant="default">
                <Users className="h-3 w-3" /> {peopleCount} Person{peopleCount === 1 ? '' : 's'}
              </Badge>
              {detectionPaused && <Badge variant="amber">Paused</Badge>}
              {recordingSession && <Badge variant="rose">REC</Badge>}
            </div>

            {!cameraActive && (
              <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full border border-white/10 bg-[#141822] text-cyan-400">
                  <Camera className="h-5 w-5" />
                </div>
                <p className="mt-3 text-sm font-semibold text-slate-200">
                  Webcam Feed Inactive
                </p>
                <p className="mt-1 max-w-sm text-xs text-slate-400">
                  {cameraError
                    ? cameraError
                    : 'Click "Start Camera" to grant webcam access and stream frames to MediaPipe Pose Landmarker and the temporal activity classifier.'}
                </p>
              </div>
            )}
          </div>

          {/* Skeleton Overlay & Threshold Controls */}
          <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Eye className="h-4 w-4 text-cyan-400" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Skeleton &amp; Inference Controls
                </h3>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={multiPersonMode}
                  disabled={!health?.multi_person_supported}
                  onChange={(e) => setMultiPersonMode(e.target.checked)}
                  className="rounded border-white/20 bg-[#0B0D12]"
                />
                Multi-Person Mode {health?.multi_person_supported ? '(Up to 4)' : '(Single-Pose Only)'}
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6 text-xs">
              {[
                { label: 'Skeleton', checked: showSkeleton, set: setShowSkeleton },
                { label: 'Landmarks', checked: showLandmarks, set: setShowLandmarks },
                { label: 'Joint Angles', checked: showAngles, set: setShowAngles },
                { label: 'Bounding Box', checked: showBbox, set: setShowBbox },
                { label: 'Mirror Feed', checked: mirrored, set: setMirrored },
              ].map((ctrl) => (
                <label
                  key={ctrl.label}
                  className="flex items-center gap-2 rounded border border-white/[0.06] bg-[#0B0D12] px-2.5 py-2 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={ctrl.checked}
                    onChange={(e) => ctrl.set(e.target.checked)}
                    className="rounded border-white/20 bg-[#141822]"
                  />
                  <span className="text-slate-300">{ctrl.label}</span>
                </label>
              ))}

              <label className="flex items-center justify-between rounded border border-white/[0.06] bg-[#0B0D12] px-2.5 py-1.5">
                <span className="text-slate-300">Color</span>
                <input
                  type="color"
                  value={skeletonColor}
                  onChange={(e) => setSkeletonColor(e.target.value)}
                  className="h-5 w-7 cursor-pointer rounded border-0 bg-transparent"
                />
              </label>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3 text-xs">
              <div>
                <div className="flex justify-between text-slate-400">
                  <span>Confidence Threshold</span>
                  <span className="font-mono text-slate-200">{(confidenceThreshold * 100).toFixed(0)}%</span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={0.9}
                  step={0.05}
                  value={confidenceThreshold}
                  onChange={(e) => setConfidenceThreshold(Number(e.target.value))}
                  className="mt-1.5 w-full accent-violet-500"
                />
              </div>

              <div>
                <div className="flex justify-between text-slate-400">
                  <span>Landmark Visibility</span>
                  <span className="font-mono text-slate-200">{(landmarkThreshold * 100).toFixed(0)}%</span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={0.9}
                  step={0.05}
                  value={landmarkThreshold}
                  onChange={(e) => setLandmarkThreshold(Number(e.target.value))}
                  className="mt-1.5 w-full accent-cyan-500"
                />
              </div>

              <div>
                <div className="flex justify-between text-slate-400">
                  <span>Temporal Smoothing</span>
                  <span className="font-mono text-slate-200">{smoothingWindow} frames</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={20}
                  step={1}
                  value={smoothingWindow}
                  onChange={(e) => setSmoothingWindow(Number(e.target.value))}
                  className="mt-1.5 w-full accent-violet-500"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right: Prediction Readout, Top 3, Joint Angles, Counters, History */}
        <div className="space-y-4 xl:col-span-4">
          {/* Primary Prediction Card */}
          <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Real-Time Activity Prediction
              </span>
              <Badge
                variant={
                  primaryPred?.status === 'classified'
                    ? 'emerald'
                    : primaryPred?.status === 'warming_up'
                      ? 'cyan'
                      : 'amber'
                }
              >
                {primaryPred ? primaryPred.status.replace('_', ' ') : 'Standby'}
              </Badge>
            </div>

            <div className="mt-3 flex items-baseline justify-between">
              <h2 className="text-2xl font-bold tracking-tight text-slate-100">
                {primaryPred?.activity || 'No Person Detected'}
              </h2>
              <span className="font-mono text-xl font-semibold text-cyan-400 tabular-nums">
                {primaryPred ? `${(primaryPred.confidence * 100).toFixed(1)}%` : '0.0%'}
              </span>
            </div>

            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
              <span>Inference Time: {inferenceMs.toFixed(1)} ms</span>
              <span>Posture: {primaryPerson?.posture || '—'}</span>
            </div>

            {/* Top 3 Predictions */}
            <div className="mt-4 space-y-2 border-t border-white/[0.06] pt-3">
              <p className="text-[11px] font-medium text-slate-400">Top 3 Class Probabilities</p>
              {primaryPred?.top_predictions && primaryPred.top_predictions.length > 0 ? (
                primaryPred.top_predictions.map((item) => (
                  <div key={item.activity} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-200">{item.activity}</span>
                      <span className="font-mono text-slate-400 tabular-nums">
                        {(item.confidence * 100).toFixed(1)}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-violet-500 to-cyan-400 transition-all"
                        style={{ width: `${Math.min(100, item.confidence * 100)}%` }}
                      />
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-xs text-slate-500">Waiting for pose landmarks...</p>
              )}
            </div>
          </div>

          {/* Live Joint Angles */}
          <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Live Joint Angles
              </h3>
              <Activity className="h-3.5 w-3.5 text-violet-400" />
            </div>
            {primaryPerson ? (
              <>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  {[
                    ['Left Elbow', primaryPerson.joint_angles.left_elbow],
                    ['Right Elbow', primaryPerson.joint_angles.right_elbow],
                    ['Left Knee', primaryPerson.joint_angles.left_knee],
                    ['Right Knee', primaryPerson.joint_angles.right_knee],
                    ['Hip Angle', primaryPerson.joint_angles.hip_angle],
                    ['Inclination', primaryPerson.joint_angles.body_inclination],
                  ].map(([name, val]) => (
                    <div
                      key={String(name)}
                      className="flex items-center justify-between rounded border border-white/[0.06] bg-[#0B0D12] px-2.5 py-1.5"
                    >
                      <span className="text-slate-400">{name}</span>
                      <span className="font-mono text-cyan-300 tabular-nums">
                        {Number(val).toFixed(1)}°
                      </span>
                    </div>
                  ))}
                </div>
                {primaryPerson.joint_angles.warnings?.length > 0 && (
                  <p className="mt-2 text-[11px] text-amber-400">
                    Warning: {primaryPerson.joint_angles.warnings[0]}
                  </p>
                )}
              </>
            ) : (
              <p className="mt-3 text-xs text-slate-500">No active skeleton detected.</p>
            )}
          </div>

          {/* Live Activity Counter */}
          <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Live Activity Counter
            </h3>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {Object.keys(activityCounter).length === 0 ? (
                <p className="text-xs text-slate-500">No frames classified yet.</p>
              ) : (
                Object.entries(activityCounter)
                  .sort((a, b) => b[1] - a[1])
                  .map(([act, cnt]) => (
                    <span
                      key={act}
                      className="inline-flex items-center gap-1.5 rounded border border-white/10 bg-[#0B0D12] px-2 py-1 text-[11px] text-slate-200"
                    >
                      <span>{act}</span>
                      <span className="font-mono text-cyan-400 tabular-nums">{cnt}</span>
                    </span>
                  ))
              )}
            </div>
          </div>

          {/* Prediction History */}
          <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Prediction Stream Log
            </h3>
            <div className="mt-2.5 max-h-44 space-y-1.5 overflow-y-auto pr-1">
              {history.length === 0 ? (
                <p className="text-xs text-slate-500">Stream log empty.</p>
              ) : (
                history.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded border border-white/[0.05] bg-[#0B0D12] px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="text-slate-500 font-mono">{item.time}</span>
                    <span className="font-medium text-slate-200">{item.activity}</span>
                    <span className="font-mono text-emerald-400 tabular-nums">
                      {(item.confidence * 100).toFixed(0)}%
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
