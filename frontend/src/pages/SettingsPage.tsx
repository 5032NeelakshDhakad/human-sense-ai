import React, { useEffect, useState } from 'react';
import { HardDrive, RefreshCw, Save, Server } from 'lucide-react';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import type { AppSettings, StorageInfo } from '../types';
import { Badge } from '../components/ui/Badge';

export const SettingsPage: React.FC = () => {
  const { settings, saveSettings, health, backendOnline, refreshHealth, pushToast } = useApp();
  const [form, setForm] = useState<AppSettings>(settings);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [storage, setStorage] = useState<StorageInfo | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  useEffect(() => {
    api.getStorageInfo().then(setStorage).catch(() => {});
    if (navigator.mediaDevices?.enumerateDevices) {
      navigator.mediaDevices
        .enumerateDevices()
        .then((list) => setCameras(list.filter((d) => d.kind === 'videoinput')))
        .catch(() => {});
    }
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveSettings(form);
      pushToast({
        type: 'success',
        title: 'Settings saved to SQLite',
        message: 'Live detection and video analysis defaults updated.',
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Failed to save settings',
        message: err instanceof Error ? err.message : 'Request failed',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">Platform Settings</h2>
          <p className="text-xs text-slate-400">
            Configure camera defaults, detection thresholds, skeleton overlay options, and inspect local storage.
          </p>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-md bg-violet-600 px-4 py-2 text-xs font-medium text-white hover:bg-violet-500 disabled:opacity-50"
        >
          {saving ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          Save Settings
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Detection & Model Preferences */}
        <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4 space-y-4 text-xs">
          <h3 className="text-sm font-semibold text-slate-200">
            Inference &amp; Detection Thresholds
          </h3>

          <div>
            <label className="text-slate-400">Default Camera Device</label>
            <select
              value={form.selected_camera_id || ''}
              onChange={(e) => setForm({ ...form, selected_camera_id: e.target.value || null })}
              className="mt-1 w-full rounded-md border border-white/10 bg-[#0B0D12] px-2.5 py-2 text-slate-200"
            >
              <option value="">System Default Camera</option>
              {cameras.map((c, idx) => (
                <option key={c.deviceId} value={c.deviceId}>
                  {c.label || `Camera ${idx + 1}`}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-slate-400">Active Classifier Model</label>
            <select
              value={form.model_type}
              onChange={(e) =>
                setForm({
                  ...form,
                  model_type: e.target.value as AppSettings['model_type'],
                })
              }
              className="mt-1 w-full rounded-md border border-white/10 bg-[#0B0D12] px-2.5 py-2 text-slate-200"
            >
              <option value="ensemble">Ensemble (Random Forest + LSTM)</option>
              <option value="random_forest">Random Forest</option>
              <option value="lstm">PyTorch Temporal LSTM</option>
            </select>
          </div>

          <div>
            <div className="flex justify-between text-slate-400">
              <span>Detection Confidence Threshold</span>
              <span className="font-mono text-slate-200">
                {(form.confidence_threshold * 100).toFixed(0)}%
              </span>
            </div>
            <input
              type="range"
              min={0.25}
              max={0.9}
              step={0.05}
              value={form.confidence_threshold}
              onChange={(e) => setForm({ ...form, confidence_threshold: Number(e.target.value) })}
              className="mt-1.5 w-full accent-violet-500"
            />
          </div>

          <div>
            <div className="flex justify-between text-slate-400">
              <span>Pose Landmark Visibility Threshold</span>
              <span className="font-mono text-slate-200">
                {(form.landmark_threshold * 100).toFixed(0)}%
              </span>
            </div>
            <input
              type="range"
              min={0.2}
              max={0.9}
              step={0.05}
              value={form.landmark_threshold}
              onChange={(e) => setForm({ ...form, landmark_threshold: Number(e.target.value) })}
              className="mt-1.5 w-full accent-cyan-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-slate-400">Smoothing Window (frames)</label>
              <input
                type="number"
                min={1}
                max={30}
                value={form.smoothing_window}
                onChange={(e) => setForm({ ...form, smoothing_window: Number(e.target.value) })}
                className="mt-1 w-full rounded-md border border-white/10 bg-[#0B0D12] px-2.5 py-1.5 text-slate-200"
              />
            </div>
            <div>
              <label className="text-slate-400">Target Stream FPS</label>
              <input
                type="number"
                min={5}
                max={30}
                value={form.target_fps}
                onChange={(e) => setForm({ ...form, target_fps: Number(e.target.value) })}
                className="mt-1 w-full rounded-md border border-white/10 bg-[#0B0D12] px-2.5 py-1.5 text-slate-200"
              />
            </div>
          </div>
        </div>

        {/* Skeleton Overlay & Storage / Backend Status */}
        <div className="space-y-5">
          <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4 space-y-3 text-xs">
            <h3 className="text-sm font-semibold text-slate-200">
              Skeleton Overlay &amp; Tracking Defaults
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                ['show_skeleton', 'Show Skeleton Lines'],
                ['show_landmarks', 'Show Landmark Points'],
                ['show_angles', 'Show Joint Angles'],
                ['show_bbox', 'Show Bounding Box'],
                ['multi_person_mode', 'Multi-Person Mode'],
              ].map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center gap-2 rounded border border-white/[0.06] bg-[#0B0D12] px-3 py-2 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean((form as unknown as Record<string, unknown>)[key])}
                    onChange={(e) => setForm({ ...form, [key]: e.target.checked })}
                  />
                  <span className="text-slate-300">{label}</span>
                </label>
              ))}

              <label className="flex items-center justify-between rounded border border-white/[0.06] bg-[#0B0D12] px-3 py-1.5">
                <span className="text-slate-300">Skeleton Color</span>
                <input
                  type="color"
                  value={form.skeleton_color}
                  onChange={(e) => setForm({ ...form, skeleton_color: e.target.value })}
                  className="h-5 w-7 bg-transparent"
                />
              </label>
            </div>
          </div>

          <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Server className="h-4 w-4 text-cyan-400" />
                <h3 className="text-sm font-semibold text-slate-200">
                  Backend &amp; Storage Diagnostics
                </h3>
              </div>
              <button
                type="button"
                onClick={() => refreshHealth()}
                className="text-[11px] text-cyan-400 hover:text-cyan-300"
              >
                Ping API
              </button>
            </div>

            <div className="flex items-center gap-2">
              <Badge variant={backendOnline ? 'emerald' : 'rose'}>
                {backendOnline ? 'FastAPI Connected' : 'Disconnected'}
              </Badge>
              <Badge variant={health?.database_connected ? 'cyan' : 'rose'}>
                {health?.database_connected ? 'SQLite OK' : 'DB Error'}
              </Badge>
            </div>

            {storage && (
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <div className="rounded border border-white/[0.06] bg-[#0B0D12] p-2.5">
                  <p className="text-slate-500 flex items-center gap-1">
                    <HardDrive className="h-3 w-3" /> Uploads / Processed
                  </p>
                  <p className="mt-1 font-mono text-slate-200">
                    {storage.uploads_mb} MB / {storage.processed_mb} MB
                  </p>
                </div>
                <div className="rounded border border-white/[0.06] bg-[#0B0D12] p-2.5">
                  <p className="text-slate-500">Models / Reports</p>
                  <p className="mt-1 font-mono text-slate-200">
                    {storage.models_mb} MB / {storage.reports_mb} MB
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </form>
  );
};
