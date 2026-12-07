"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { label: "People", href: "/team" },
  { label: "Timesheets", href: "/team/timesheets" },
  { label: "Finance", href: "/team/finance", adminOrManager: true },
  { label: "Payouts", href: "/team/payouts", adminOrManager: true },
  { label: "My pay", href: "/team/payouts/me" },
];

// In-page tabs for the Team section (the top nav keeps a single Team tab).
// Finance and Payouts are Admin/Manager only: hidden here, and their pages
// redirect everyone else server-side (RLS on transactions and expenses, and
// payout_commission_basis(), are the real gate). My pay is everyone's own
// payout statement.
export default function TeamTabs({ showFinance = false }: { showFinance?: boolean }) {
  const pathname = usePathname();
  return (
    <div className="mt-4 flex gap-1 border-b border-neutral-200">
      {TABS.filter((tab) => !tab.adminOrManager || showFinance).map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          className={`border-b-2 px-3 py-2 text-sm font-medium ${
            pathname === tab.href
              ? "border-accent text-foreground"
              : "border-transparent text-neutral-500 hover:text-foreground"
          }`}
        >
          {tab.label}
        </Link>
      ))}
    </div>
  );
}
