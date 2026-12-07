import Link from "next/link";
import { periodLabel, shiftPayoutPeriod, type PayoutPeriod, type PayoutSettings } from "@/lib/payouts";
import { formatPayDate } from "@/lib/timeclock";

// Prev / Next links through payout periods (?from=), cadence from
// payout_settings. Periods are America/Chicago days.
export default function PayoutPeriodNav({
  basePath,
  period,
  settings,
  isCurrent,
}: {
  basePath: string;
  period: PayoutPeriod;
  settings: PayoutSettings;
  isCurrent: boolean;
}) {
  const prev = shiftPayoutPeriod(period, settings, -1);
  const next = shiftPayoutPeriod(period, settings, 1);
  const btn = "rounded-md border border-neutral-300 px-2 py-1 text-sm text-neutral-700 hover:bg-neutral-50";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Link href={`${basePath}?from=${prev.from}`} className={btn} aria-label="Previous period">
        ←
      </Link>
      <Link href={`${basePath}?from=${next.from}`} className={btn} aria-label="Next period">
        →
      </Link>
      <span className="text-sm font-medium text-foreground">{periodLabel(period, settings)}</span>
      <span className="text-xs text-neutral-500">
        {formatPayDate(period.from)} to {formatPayDate(period.to)}, Central time
      </span>
      {!isCurrent && (
        <Link href={basePath} className="text-xs text-neutral-500 underline hover:text-foreground">
          Current period
        </Link>
      )}
    </div>
  );
}
