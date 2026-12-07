// Branch badge colors are fixed regardless of brand palette (functional,
// not brand). Brand colors themselves live in app/globals.css CSS variables
// and tailwind.config.ts — never hardcode brand colors in components.

// Brand navy for the one place that can't read --color-accent
// (app/globals.css): the theme-color meta tag (app/layout.tsx). Keep in sync
// with --color-accent, and with public/manifest.json (static JSON, so it
// repeats the navy and tan hex values).
export const BRAND_NAVY_HEX = "#1B2B4B";

export type Branch = "Media" | "Websites" | "Ecommerce" | "AI";

// Order and values mirror the `projects_branch_check` constraint (migration
// 008, which renamed Marketplace -> Ecommerce).
export const BRANCHES: Branch[] = ["Media", "Websites", "Ecommerce", "AI"];

// Branch palette: solid fills, visually distinct from the pastel stage
// badges. The single source for these values — tailwind.config.ts registers
// them as `branch-*` colors (used below), and the dashboard chart reads them
// directly. Nov 16, 2026: AI red, Media orange, Ecommerce green, Websites
// blue (replaced gold / navy / dark green / maroon). AI is crimson, darker
// than the overdue / Lost reds (#B91C1C text, #EF4444 chart).
export const BRANCH_FILL: Record<Branch, string> = {
  Media: "#C2410C", // orange (Tailwind orange-700)
  Websites: "#1D4ED8", // blue (blue-700)
  Ecommerce: "#15803D", // green (green-700)
  AI: "#9F1239", // crimson (rose-800)
};

// White text on every fill, all WCAG AA for the badges' 12px text: Media
// 5.18:1, Websites 6.70:1, Ecommerce 5.02:1, AI 8.02:1. Border matches the
// fill so filled and pastel badges are the same size.
export const BRANCH_COLORS: Record<Branch, string> = {
  Media: "bg-branch-media text-white border border-branch-media",
  Websites: "bg-branch-websites text-white border border-branch-websites",
  Ecommerce: "bg-branch-ecommerce text-white border border-branch-ecommerce",
  AI: "bg-branch-ai text-white border border-branch-ai",
};

// Kanban card borders (1px all round + a 4px left stripe, set by the card) in
// the branch color. Border only, no fill: the solid branch colors are too dark
// for card text.
export const BRANCH_CARD_BORDERS: Record<Branch, string> = {
  Media: "border-branch-media",
  Websites: "border-branch-websites",
  Ecommerce: "border-branch-ecommerce",
  AI: "border-branch-ai",
};

// Chart fills (recharts can't consume Tailwind classes). The branch chart
// always pairs these with a text label, never color alone.
export const BRANCH_CHART_COLORS: Record<Branch, string> = BRANCH_FILL;

export type Stage =
  | "Interested"
  | "Negotiation"
  | "Signed"
  | "In Progress"
  | "Subscriber"
  | "Complete"
  | "Lost";

// Order mirrors the `projects_stage_check` constraint (latest version in
// supabase/migrations/*_projects_to_leads.sql), which is the source of
// truth. "Leads" is no longer a project stage: businesses not yet interested
// live in the Leads tab (leads table). Kanban columns, the Table's stage
// sort, and the dashboard all follow this order. If the constraint changes,
// update this list too.
export const STAGES: Stage[] = [
  "Interested",
  "Negotiation",
  "Signed",
  "In Progress",
  "Subscriber",
  "Complete",
  "Lost",
];

// Stage new projects start in (matches the column default).
export const DEFAULT_STAGE: Stage = "Interested";

// Stage badge colors: Interested fuchsia, Negotiation orange, Signed indigo,
// In Progress amber, Subscriber teal, Complete green, Lost red.
// Pastel: -50 tint, -700 text, -200 border. Every pair is >= 4.5:1 (WCAG AA
// for the badges' 12px text); the tightest is Complete at 4.79:1.
export const STAGE_COLORS: Record<Stage, string> = {
  Interested: "bg-fuchsia-50 text-fuchsia-700 border border-fuchsia-200",
  Negotiation: "bg-orange-50 text-orange-700 border border-orange-200",
  Signed: "bg-indigo-50 text-indigo-700 border border-indigo-200",
  "In Progress": "bg-amber-50 text-amber-700 border border-amber-200",
  Complete: "bg-green-50 text-green-700 border border-green-200",
  Subscriber: "bg-teal-50 text-teal-700 border border-teal-200",
  Lost: "bg-red-50 text-red-700 border border-red-200",
};

// Hex equivalents of STAGE_COLORS for chart fills. Same hue family as the
// badges above; the stage chart always keeps its x-axis category labels on
// so identity never depends on color alone (Complete/Subscriber sit close
// together for full-color viewers too).
export const STAGE_CHART_COLORS: Record<Stage, string> = {
  Interested: "#d946ef",
  Negotiation: "#f97316",
  Signed: "#6366f1",
  "In Progress": "#f59e0b",
  Complete: "#22c55e",
  Subscriber: "#0d9488",
  Lost: "#ef4444",
};

// Call status badges (lib/calls.ts callDisplayStatus), same pastel pattern as
// the stage badges.
export const CALL_STATUS_COLORS: Record<
  "Upcoming" | "Completed" | "Cancelled" | "Rescheduled",
  string
> = {
  Upcoming: "bg-indigo-50 text-indigo-700 border border-indigo-200",
  Completed: "bg-green-50 text-green-700 border border-green-200",
  Cancelled: "bg-red-50 text-red-700 border border-red-200",
  Rescheduled: "bg-amber-50 text-amber-700 border border-amber-200",
};

// Time clock status pills (Timesheets, /clock). Same pastel pattern as the
// stage badges. "Forgot to clock out?" uses the overdue red.
export const TIME_STATUS_COLORS: Record<
  "Open" | "Forgot to clock out?" | "Needs approval" | "Approved" | "Manual",
  string
> = {
  Open: "bg-amber-50 text-amber-700 border border-amber-200",
  "Forgot to clock out?": "bg-red-50 text-red-700 border border-red-200",
  "Needs approval": "bg-indigo-50 text-indigo-700 border border-indigo-200",
  Approved: "bg-green-50 text-green-700 border border-green-200",
  // Added with "Add missed time" (migration 045), shown next to the status.
  Manual: "bg-neutral-100 text-neutral-700 border border-neutral-300",
};

// Stages that no longer count as "active" for overdue-date highlighting.
export const CLOSED_STAGES: Stage[] = ["Complete", "Subscriber", "Lost"];

export type Source =
  | "Cold Call"
  | "Email"
  | "LinkedIn"
  | "Instagram"
  | "Facebook"
  | "Website"
  | "Referral"
  | "Relationship"
  | "Inbound";

export const SOURCES: Source[] = [
  "Cold Call",
  "Email",
  "LinkedIn",
  "Instagram",
  "Facebook",
  "Website",
  "Referral",
  "Relationship",
  "Inbound",
];

export type PaymentStatus =
  | "Waiting for Deposit"
  | "Deposit Paid"
  | "Waiting for Payment"
  | "Paid";

export const PAYMENT_STATUSES: PaymentStatus[] = [
  "Waiting for Deposit",
  "Deposit Paid",
  "Waiting for Payment",
  "Paid",
];

// Per-person pill colors for Owner/Salesperson. Each member's color is stored
// in team_members.color as one of these names (migration 043; new members get
// one on insert). Red, orange, green and blue are left out: those hues mean
// branches. Every pair is the Tailwind -100 / -800 / -300 pattern, >= 6.3:1.
export type MemberColor =
  | "violet"
  | "purple"
  | "fuchsia"
  | "pink"
  | "teal"
  | "cyan"
  | "slate"
  | "stone"
  | "amber"
  | "yellow";

export const MEMBER_COLORS: Record<MemberColor, string> = {
  violet: "bg-violet-100 text-violet-800 border border-violet-300",
  purple: "bg-purple-100 text-purple-800 border border-purple-300",
  fuchsia: "bg-fuchsia-100 text-fuchsia-800 border border-fuchsia-300",
  pink: "bg-pink-100 text-pink-800 border border-pink-300",
  teal: "bg-teal-100 text-teal-800 border border-teal-300",
  cyan: "bg-cyan-100 text-cyan-800 border border-cyan-300",
  slate: "bg-slate-100 text-slate-800 border border-slate-300",
  stone: "bg-stone-100 text-stone-800 border border-stone-300",
  amber: "bg-amber-100 text-amber-800 border border-amber-300",
  yellow: "bg-yellow-100 text-yellow-800 border border-yellow-300",
};

// Fallback for an id with no roster row (e.g. a deleted member still listed
// on a project) or a member with no stored color.
export const UNKNOWN_MEMBER_COLOR =
  "bg-neutral-100 text-neutral-700 border border-neutral-300";

export type Role = "Admin" | "Manager" | "Salesperson";

// Mirrors the `team_members_role_check` constraint (migration 002), which is
// the source of truth — if the constraint changes, update this list too.
export const ROLES: Role[] = ["Admin", "Manager", "Salesperson"];

// Lead status badges (leads.status, migration 017). Same pastel pattern as
// the stage badges; interested matches the Interested stage (fuchsia),
// converted matches Complete (green), not interested matches Lost (red).
export const LEAD_STATUS_COLORS: Record<
  "new" | "contacted" | "replied" | "interested" | "converted" | "not_interested" | "dead",
  string
> = {
  new: "bg-neutral-50 text-neutral-700 border border-neutral-200",
  contacted: "bg-sky-50 text-sky-700 border border-sky-200",
  replied: "bg-amber-50 text-amber-700 border border-amber-200",
  interested: "bg-fuchsia-50 text-fuchsia-700 border border-fuchsia-200",
  converted: "bg-green-50 text-green-700 border border-green-200",
  not_interested: "bg-red-50 text-red-700 border border-red-200",
  dead: "bg-stone-100 text-stone-600 border border-stone-300",
};

// Lead Finder: ServiceTitan badge and the website-status warning text.
export const SERVICETITAN_BADGE = "bg-tan text-accent border border-tan";

// Leads list: Wheaton alum badge.
export const WHEATON_BADGE = "border border-accent text-accent";
