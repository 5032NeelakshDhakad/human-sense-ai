import React from 'react';

interface BrandLogoProps {
  collapsed?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ collapsed = false }) => {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-gradient-to-br from-violet-600/25 via-surface-2 to-cyan-500/20">
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          {/* Pose skeleton silhouette & kinematic nodes */}
          <circle cx="12" cy="5" r="2" fill="#22D3EE" />
          <path
            d="M7 10.5L12 9L17 10.5"
            stroke="#A78BFA"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M12 9V14.5M12 14.5L8.5 20M12 14.5L15.5 20"
            stroke="#E2E8F0"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="7" cy="10.5" r="1.4" fill="#8B5CF6" />
          <circle cx="17" cy="10.5" r="1.4" fill="#8B5CF6" />
          <circle cx="12" cy="14.5" r="1.4" fill="#22D3EE" />
        </svg>
      </div>
      {!collapsed && (
        <div className="flex flex-col leading-none">
          <span className="text-[13px] font-semibold tracking-tight text-slate-100">
            HUMAN SENSE <span className="text-cyan-400">AI</span>
          </span>
          <span className="mt-0.5 text-[10px] font-medium uppercase tracking-widest text-slate-500">
            HAR &amp; Pose Engine
          </span>
        </div>
      )}
    </div>
  );
};
