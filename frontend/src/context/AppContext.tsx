import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../services/api';
import type { AppSettings, HealthStatus } from '../types';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  message?: string;
}

const DEFAULT_SETTINGS: AppSettings = {
  selected_camera_id: null,
  confidence_threshold: 0.55,
  landmark_threshold: 0.5,
  smoothing_window: 8,
  temporal_window_size: 15,
  target_fps: 15,
  multi_person_mode: false,
  skeleton_color: '#22D3EE',
  show_skeleton: true,
  show_landmarks: true,
  show_angles: true,
  show_bbox: true,
  model_type: 'ensemble',
  theme_mode: 'dark',
};

interface AppContextValue {
  health: HealthStatus | null;
  backendOnline: boolean;
  settings: AppSettings;
  settingsLoaded: boolean;
  selectedSessionId: string | null;
  setSelectedSessionId: (id: string | null) => void;
  refreshHealth: () => Promise<void>;
  saveSettings: (next: AppSettings) => Promise<void>;
  toasts: ToastItem[];
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
  globalSearch: string;
  setGlobalSearch: (q: string) => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [backendOnline, setBackendOnline] = useState<boolean>(false);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState<boolean>(false);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [globalSearch, setGlobalSearch] = useState<string>('');

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-4), { ...toast, id }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, 4500);
    },
    [dismissToast],
  );

  const refreshHealth = useCallback(async () => {
    try {
      const res = await api.getHealth();
      setHealth(res);
      setBackendOnline(true);
    } catch {
      setBackendOnline(false);
    }
  }, []);

  const loadSettings = useCallback(async () => {
    try {
      const cfg = await api.getSettings();
      setSettings(cfg);
      setSettingsLoaded(true);
    } catch {
      setSettingsLoaded(true);
    }
  }, []);

  const saveSettings = useCallback(
    async (next: AppSettings) => {
      const updated = await api.updateSettings(next);
      setSettings(updated);
    },
    [],
  );

  useEffect(() => {
    refreshHealth();
    loadSettings();
    const timer = window.setInterval(refreshHealth, 15000);
    return () => window.clearInterval(timer);
  }, [refreshHealth, loadSettings]);

  return (
    <AppContext.Provider
      value={{
        health,
        backendOnline,
        settings,
        settingsLoaded,
        selectedSessionId,
        setSelectedSessionId,
        refreshHealth,
        saveSettings,
        toasts,
        pushToast,
        dismissToast,
        globalSearch,
        setGlobalSearch,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
