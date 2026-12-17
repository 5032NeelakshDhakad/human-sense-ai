import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Bell, Menu, Search, RefreshCw, CheckCircle2, AlertTriangle, User } from 'lucide-react';
import { NAV_ITEMS } from './Sidebar';
import { useApp } from '../context/AppContext';

interface TopNavProps {
  onOpenMobileMenu: () => void;
}

export const TopNav: React.FC<TopNavProps> = ({ onOpenMobileMenu }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { backendOnline, health, refreshHealth, globalSearch, setGlobalSearch } = useApp();
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const currentNav =
    NAV_ITEMS.find((item) => item.path === location.pathname) || NAV_ITEMS[0];

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (location.pathname !== '/sessions') {
      navigate('/sessions');
    }
  };

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-white/[0.08] bg-[#0B0D12]/90 px-4 backdrop-blur-md lg:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden flex h-8 w-8 items-center justify-center rounded-md border border-white/10 bg-white/5 text-slate-300"
          aria-label="Open menu"
        >
          <Menu className="h-4 w-4" />
        </button>
        <div className="min-w-0">
          <h1 className="text-sm font-semibold tracking-tight text-slate-100 truncate">
            {currentNav.label}
          </h1>
          <p className="hidden sm:block text-[11px] text-slate-500 truncate">
            HUMAN SENSE AI · Real-Time Pose &amp; Activity Intelligence
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        {/* Global Session Search */}
        <form onSubmit={handleSearchSubmit} className="hidden md:flex items-center relative">
          <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-500" />
          <input
            type="text"
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
            placeholder="Search sessions or activities..."
            className="h-8 w-56 rounded-md border border-white/[0.08] bg-[#12151E] pl-8 pr-3 text-xs text-slate-200 placeholder:text-slate-500 focus:border-violet-500/50 focus:outline-none"
          />
        </form>

        {/* Backend Status Pill */}
        <button
          type="button"
          onClick={() => refreshHealth()}
          title="Refresh backend status"
          className={`hidden sm:inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
            backendOnline
              ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/15'
              : 'border-rose-500/25 bg-rose-500/10 text-rose-300 hover:bg-rose-500/15'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              backendOnline ? 'bg-emerald-400' : 'bg-rose-400'
            }`}
          />
          <span>{backendOnline ? 'API Online' : 'API Offline'}</span>
          <RefreshCw className="h-3 w-3 opacity-70" />
        </button>

        {/* Notifications */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen((v) => !v);
              setProfileOpen(false);
            }}
            className="relative flex h-8 w-8 items-center justify-center rounded-md border border-white/[0.08] bg-[#12151E] text-slate-400 hover:text-slate-200"
            aria-label="System notifications"
          >
            <Bell className="h-4 w-4" />
            {(!backendOnline || !health?.classifier_loaded || health?.evaluation_status !== 'evaluated') && (
              <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-amber-400" />
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-72 rounded-lg border border-white/10 bg-[#141822] p-3 shadow-2xl">
              <p className="text-xs font-semibold text-slate-200">Pipeline Diagnostics</p>
              <div className="mt-2.5 space-y-2 text-[11px]">
                <div className="flex items-start gap-2 rounded bg-[#0E1117] p-2">
                  {health?.pose_model_ready ? (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                  )}
                  <div>
                    <p className="font-medium text-slate-200">Pose Estimator</p>
                    <p className="text-slate-400">{health?.pose_backend_detail || 'Connecting...'}</p>
                  </div>
                </div>
                <div className="flex items-start gap-2 rounded bg-[#0E1117] p-2">
                  {health?.classifier_loaded ? (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                  )}
                  <div>
                    <p className="font-medium text-slate-200">Activity Classifier</p>
                    <p className="text-slate-400">
                      {health?.classifier_loaded
                        ? `${health.classifier_model_name} (${health.classifier_version})`
                        : 'No trained weights found. Train baseline in Model Performance.'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Profile Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setProfileOpen((v) => !v);
              setNotifOpen(false);
            }}
            className="flex h-8 items-center gap-2 rounded-md border border-white/[0.08] bg-[#12151E] px-2 text-xs text-slate-300 hover:text-white"
          >
            <User className="h-3.5 w-3.5 text-violet-400" />
            <span className="hidden sm:inline">Researcher</span>
          </button>
          {profileOpen && (
            <div className="absolute right-0 mt-2 w-56 rounded-lg border border-white/10 bg-[#141822] p-2 shadow-2xl text-xs">
              <div className="border-b border-white/[0.08] px-2 py-1.5">
                <p className="font-semibold text-slate-200">HUMAN SENSE AI</p>
                <p className="text-[11px] text-slate-500">Local Academic Workstation</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false);
                  navigate('/model');
                }}
                className="mt-1 w-full rounded px-2 py-1.5 text-left text-slate-300 hover:bg-white/5"
              >
                Model &amp; Evaluation
              </button>
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false);
                  navigate('/settings');
                }}
                className="w-full rounded px-2 py-1.5 text-left text-slate-300 hover:bg-white/5"
              >
                Platform Settings
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
