import React, { useState } from 'react';
import { Bot, FileSpreadsheet, Kanban, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/utils';

const CAPABILITY_PILLS = [
  {
    id: 'pipeline',
    label: '9-Stage Kanban',
    icon: Kanban,
    headline: 'Validated stage transitions with full audit history.',
    detail:
      'Drag candidates across Applied, Screening, Shortlisted, Technical, HR, Offer, and Hired with automatic rollback on invalid moves.',
  },
  {
    id: 'csv',
    label: 'CSV Data Cleaning',
    icon: FileSpreadsheet,
    headline: 'Normalize messy candidate spreadsheets in four steps.',
    detail:
      'Auto-map headers, clean emails & notice periods, catch duplicates without silent merges, and export formula-safe audit reports.',
  },
  {
    id: 'rag',
    label: 'RAG + Groq AI',
    icon: Bot,
    headline: 'Citation-backed answers from live DB & policy docs.',
    detail:
      'Query live recruitment data and PDF/DOCX policies via local Transformers.js embeddings and verified source references.',
  },
  {
    id: 'hitl',
    label: 'Human Approvals',
    icon: ShieldCheck,
    headline: 'Zero autonomous AI database mutations.',
    detail:
      'AI proposals require authenticated recruiter or hiring manager sign-off with expiry, RBAC, and stale-state conflict checks.',
  },
] as const;

export function AuthBrandLayout({ children }: { children: React.ReactNode }) {
  const [activeId, setActiveId] = useState<(typeof CAPABILITY_PILLS)[number]['id']>('pipeline');
  const active = CAPABILITY_PILLS.find((p) => p.id === activeId) ?? CAPABILITY_PILLS[0];

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-[var(--bg-canvas)]">
      {/* Left Defitex Plum-to-Crimson Brand Panel */}
      <div className="hidden lg:flex flex-col justify-between defitex-gradient-banner p-12 text-white">
        <div className="space-y-8">
          <div className="inline-flex items-center gap-2.5 rounded-full bg-white/10 px-4 py-1.5 text-xs font-semibold tracking-wide backdrop-blur-xs">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#D32A43] text-[10px] font-extrabold text-white">
              HF
            </span>
            <span>HireFlow AI • Enterprise Workforce Platform</span>
          </div>

          <div>
            <h1 className="text-4xl font-extrabold leading-tight tracking-tight">
              Workforce intelligence built around human accountability.
            </h1>
            <p className="mt-4 max-w-lg text-sm leading-relaxed text-white/80">
              Manage requisitions, clean messy candidate imports, query policy documents via RAG,
              and review AI-proposed pipeline updates with complete audit traceability.
            </p>
          </div>

          {/* Interactive Defitex-style Pill Selector */}
          <div className="rounded-2xl border border-white/15 bg-white/5 p-5 backdrop-blur-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-200">
              Explore Platform Capabilities
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {CAPABILITY_PILLS.map((pill) => {
                const Icon = pill.icon;
                const isSelected = pill.id === activeId;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setActiveId(pill.id)}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all',
                      isSelected
                        ? 'bg-[#F3ECF5] text-[#280B27] shadow-sm'
                        : 'border border-white/25 bg-white/5 text-white/85 hover:bg-white/15',
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {pill.label}
                  </button>
                );
              })}
            </div>
            <div className="mt-4 border-t border-white/10 pt-3.5">
              <p className="text-sm font-bold text-white">{active.headline}</p>
              <p className="mt-1 text-xs leading-relaxed text-white/75">{active.detail}</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4 border-t border-white/15 pt-8">
          <div>
            <p className="text-2xl font-extrabold tabular-nums">9 Stages</p>
            <p className="mt-1 text-xs text-white/75">Validated Kanban flow</p>
          </div>
          <div>
            <p className="text-2xl font-extrabold tabular-nums">100%</p>
            <p className="mt-1 text-xs text-white/75">Human-approved mutations</p>
          </div>
          <div>
            <p className="text-2xl font-extrabold tabular-nums">RAG + Tools</p>
            <p className="mt-1 text-xs text-white/75">Citation-backed Groq AI</p>
          </div>
        </div>
      </div>

      {/* Right Auth Card */}
      <div className="flex items-center justify-center p-6 sm:p-12">{children}</div>
    </div>
  );
}
