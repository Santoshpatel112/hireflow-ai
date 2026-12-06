# HireFlow AI — Defitex-Inspired Enterprise Design System

## 1. Visual Philosophy
Derived directly from `https://defitex.in/` (`media_1796567003602_42f2f6cd.jpg`, `media_1796567021538_1f8e8099.jpg`) and adapted for an enterprise ATS workflow inspired by Linear, Humanly, and AIRecruit360:
- **Authoritative Corporate Tone**: High-contrast deep plum typography and metrics paired with crisp white cards, soft lavender-rose alternating surfaces, and bold crimson pill CTAs.
- **Clarity Over Clutter**: Generous card padding, thin hairline dividers (`1px solid #EAE3EC`), numbered horizontal step workflows, and subtle elevation.
- **Full Light & Dark Mode**: Light mode matches Defitex's bright corporate palette; Dark mode maps surfaces to deep plum-obsidian (`#140915`, `#1E0F20`, `#28162B`) while preserving the crimson `#D32A43` accent and crisp legibility.

## 2. Color Tokens

| Token | Light Mode | Dark Mode | Usage |
|---|---|---|---|
| `--bg-canvas` | `#F9F5FA` | `#120813` | Main app background (soft lavender tint) |
| `--bg-surface` | `#FFFFFF` | `#1C0E1E` | Cards, tables, modals, topbar |
| `--bg-surface-subtle` | `#F3ECF5` | `#261529` | Hover rows, secondary chips, input fills |
| `--bg-brand-gradient` | `linear-gradient(135deg, #240924 0%, #491032 55%, #8C1637 100%)` | Same | Feature callouts, AI insights header, sidebar active accent banner |
| `--text-primary` | `#1D0B1D` | `#F7F1F8` | Headings, KPI figures (`500+`, `98%`), primary text |
| `--text-secondary` | `#5E5260` | `#C4B5C7` | Descriptions, metadata, table subtext |
| `--text-muted` | `#8C7E8F` | `#96849A` | Captions, timestamps, placeholders |
| `--brand-primary` | `#D32A43` | `#E03A53` | Primary pill CTAs, eyebrow labels, active step badges |
| `--brand-primary-hover` | `#B82037` | `#C92C44` | Primary button hover |
| `--brand-plum` | `#280B27` | `#EBDDF0` | Brand mark, large KPI numbers, authoritative badges |
| `--border-hairline` | `#EAE3EC` | `#331E36` | Card borders, table row rules, vertical KPI dividers |
| `--status-success` | `#15803D` / `#ECFDF5` | `#4ADE80` / `#052E16` | Hired, Valid CSV, Approved, High Confidence |
| `--status-warning` | `#B45309` / `#FFFBEB` | `#FBBF24` / `#451A03` | Pending Approval, Duplicate Row, Notice Period |
| `--status-danger` | `#BE123C` / `#FFF1F2` | `#FB7185` / `#4C0519` | Rejected, Invalid CSV, Failed Index, Conflict |

## 3. Typography & Shape Grammar
- **Font Family**: `'Plus Jakarta Sans', 'Inter', system-ui, sans-serif` (metrics use `tabular-nums`).
- **Section Eyebrows**: `12px`, `font-semibold`, crimson `#D32A43` (e.g., `RECRUITMENT OVERVIEW`, `AI ASSISTANT`).
- **Buttons**:
  - Primary CTA: Pill shape (`rounded-full`), `#D32A43` fill, white text, subtle arrow/icon motion.
  - Secondary CTA: Pill or `rounded-xl` white surface with `#EAE3EC` border and `#280B27` text.
- **Cards**: `rounded-2xl`, `border border-[var(--border-hairline)]`, `shadow-[0_1px_3px_rgba(40,11,39,0.04)]`.
- **Multi-Step Steppers**: Numbered circular badges (`#D32A43` active, `#F3ECF5` pending) linked by horizontal hairline connectors (used in CSV Import 5-step wizard & Candidate Stage Progression bar).
