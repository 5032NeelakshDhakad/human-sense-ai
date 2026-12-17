import type {
  AppSettings,
  DashboardSummary,
  HealthStatus,
  ModelMetricsResponse,
  SessionDetail,
  SessionSummary,
  StorageInfo,
  VideoJobStatus,
} from '../types';

const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';
const API_BASE = RAW_API_BASE.trim().replace(/\/$/, '');

export function getApiBaseUrl(): string {
  return API_BASE || window.location.origin;
}

export function getWebSocketUrl(path: string): string {
  const configuredWs = (import.meta.env.VITE_WS_BASE_URL as string | undefined)?.trim();
  if (configuredWs) {
    return `${configuredWs.replace(/\/$/, '')}${path}`;
  }
  if (API_BASE) {
    const wsBase = API_BASE.replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://');
    return `${wsBase}${path}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}${path}`;
}

export function resolveStorageUrl(relativePath: string | null): string | null {
  if (!relativePath) return null;
  if (relativePath.startsWith('http')) return relativePath;
  return `${API_BASE}${relativePath}`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    ...init,
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { detail?: string };
      if (data.detail) message = data.detail;
    } catch {
      // ignore json parse error
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getHealth: () => request<HealthStatus>('/api/health'),
  getDashboardSummary: () => request<DashboardSummary>('/api/dashboard/summary'),

  getSessions: (params?: Record<string, string>) => {
    const qs = params ? new URLSearchParams(params).toString() : '';
    return request<SessionSummary[]>(`/api/sessions${qs ? `?${qs}` : ''}`);
  },
  getSessionDetail: (sessionId: string) => request<SessionDetail>(`/api/sessions/${sessionId}`),
  deleteSession: (sessionId: string) =>
    request<{ deleted: boolean; session_id: string }>(`/api/sessions/${sessionId}`, {
      method: 'DELETE',
    }),

  uploadVideo: (file: File, onProgress?: (pct: number) => void) =>
    new Promise<{
      job_id: string;
      original_filename: string;
      file_size_bytes: number;
      status: string;
      video_metadata: VideoJobStatus['video_metadata'];
    }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE}/api/video/upload`);
      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && onProgress) {
          onProgress(Math.round((evt.loaded / evt.total) * 100));
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(JSON.parse(xhr.responseText));
        } else {
          try {
            const err = JSON.parse(xhr.responseText) as { detail?: string };
            reject(new Error(err.detail || `Upload failed (${xhr.status})`));
          } catch {
            reject(new Error(`Upload failed (${xhr.status})`));
          }
        }
      };
      xhr.onerror = () => reject(new Error('Network error while uploading video'));
      const formData = new FormData();
      formData.append('file', file);
      xhr.send(formData);
    }),

  analyzeVideo: (payload: {
    job_id: string;
    title?: string;
    confidence_threshold?: number;
    landmark_threshold?: number;
    smoothing_window?: number;
    multi_person_mode?: boolean;
    sample_stride?: number;
    annotate_video?: boolean;
  }) =>
    request<VideoJobStatus>('/api/video/analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getVideoJobs: () => request<VideoJobStatus[]>('/api/video/jobs'),
  getVideoJobStatus: (jobId: string) => request<VideoJobStatus>(`/api/video/jobs/${jobId}`),
  cancelVideoJob: (jobId: string) =>
    request<VideoJobStatus>(`/api/video/jobs/${jobId}/cancel`, { method: 'POST' }),
  getVideoJobResult: (jobId: string) =>
    request<{
      job: { id: string; status: string; annotated_path: string | null; original_filename: string };
      session: SessionDetail;
    }>(`/api/video/jobs/${jobId}/result`),

  getModelMetrics: () => request<ModelMetricsResponse>('/api/model/metrics'),
  trainModel: (payload: {
    dataset_source: string;
    model_type: string;
    epochs: number;
    samples_per_class: number;
  }) =>
    request<{ status: string; training_info: unknown }>('/api/model/train', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  evaluateModel: (payload: {
    dataset_path?: string | null;
    averaging_method: string;
    model_type: string;
  }) =>
    request<{ evaluation_status: string; evaluation: ModelMetricsResponse['evaluation'] }>(
      '/api/model/evaluate',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),
  uploadDataset: async (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch(`${API_BASE}/api/model/datasets/upload`, {
      method: 'POST',
      body: formData,
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { detail?: string };
      throw new Error(err.detail || 'Dataset upload failed');
    }
    return res.json() as Promise<{ uploaded: boolean; filename: string; size_bytes: number }>;
  },

  getSettings: () => request<AppSettings>('/api/settings'),
  updateSettings: (payload: AppSettings) =>
    request<AppSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  getStorageInfo: () => request<StorageInfo>('/api/storage/info'),

  getReportUrl: (sessionId: string, format: 'pdf' | 'csv' | 'json') =>
    `${API_BASE}/api/reports/${sessionId}/${format}`,
  getVideoDownloadUrl: (jobId: string) => `${API_BASE}/api/video/jobs/${jobId}/download`,
};
