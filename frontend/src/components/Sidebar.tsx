import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Camera,
  Film,
  Activity,
  BarChart3,
  Clock,
  Users,
  Cpu,
  History,
  FileText,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useApp } from '../context/AppContext';

export const NAV_ITEMS = [
  { path: '/', label: 'Overview', icon: LayoutDashboard },
  { path: '/live', label: 'Live Detection', icon: Camera },
  { path: '/video', label: 'Video Analysis', icon: Film },
  { path: '/pose', label: 'Pose Intelligence', icon: Activity },
  { path: '/behaviour', label: 'Behaviour Analytics', icon: BarChart3 },
  { path: '/timeline', label: 'Activity Timeline', icon: Clock },
  { path: '/multi-person', label: 'Multi-Person Tracking', icon: Users },
  { path: '/model', label: 'Model Performance', icon: Cpu },
  { path: '/sessions', label: 'Session History', icon: History },
  { path: '/reports', label: 'Reports', icon: FileText },
  { path: '/settings', label: 'Settings', icon: Settings },
];

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}) => {
  const { backendOnline, health } = useApp();

  const content = (
    <div className="flex h-full flex-col border-r border-white/[0.08] bg-[#0E1117]">
      {/* Logo Header */}
      <div className="flex h-14 items-center justify-between border-b border-white/[0.08] px-3.5">
        <BrandLogo collapsed={collapsed} />
        <button
          type="button"
          onClick={onToggleCollapse}
          className="hidden lg:flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-white/[0.06] hover:text-slate-200"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-white/[0.06] hover:text-slate-200"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-0.5">
        {!collapsed && (
          <p className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Workspace
          </p>
        )}
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              onClick={onCloseMobile}
              title={collapsed ? item.label : undefined}
              className={({ isActive }) =>
                `group relative flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors ${
                  isActive
                    ? 'bg-violet-500/15 text-slate-100 border border-violet-500/30'
                    : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200 border border-transparent'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-gradient-to-b from-violet-400 to-cyan-400" />
                  )}
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-cyan-400' : 'text-slate-400 group-hover:text-slate-200'
                    }`}
                  />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* System Status & Operator Profile */}
      <div className="border-t border-white/[0.08] p-3 space-y-2.5">
        <div
          className={`flex items-center gap-2 rounded-md border border-white/[0.06] bg-[#131720] px-2.5 py-2 ${
            collapsed ? 'justify-center' : ''
          }`}
        >
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              backendOnline ? 'bg-emerald-400' : 'bg-rose-500'
            }`}
          />
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-medium text-slate-200 truncate">
                {backendOnline ? 'CV Engine Connected' : 'Backend Offline'}
              </p>
              <p className="text-[10px] text-slate-500 truncate">
                {health?.classifier_loaded
                  ? health.classifier_model_name || 'Classifier Ready'
                  : 'Classifier Not Trained'}
              </p>
            </div>
          )}
        </div>

        <div className={`flex items-center gap-2.5 px-1 ${collapsed ? 'justify-center' : ''}`}>
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-violet-500/30 bg-violet-500/15 text-[11px] font-semibold text-violet-300">
            ND
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-200 truncate">Research Operator</p>
              <p className="text-[10px] text-slate-500 truncate">B.Tech AI/ML Platform</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-200 ${
          collapsed ? 'w-[68px]' : 'w-[240px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{content}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70" onClick={onCloseMobile} />
          <aside className="relative z-10 w-[250px] h-full">{content}</aside>
        </div>
      )}
    </>
  );
};
