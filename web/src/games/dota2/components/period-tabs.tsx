import Link from "next/link";
import { LinkPending } from "@/components/link-pending";
import { filterHref, ROLE_PERIODS, type Filters } from "@/games/dota2/filters";
import { rolePeriodShort } from "@/games/dota2/format";

/**
 * The tabs of the period of the data by role (STRATZ): the latest day, 7 or
 * 14 days. Each one keeps the other filters of the page in the link.
 */
export function PeriodTabs({ path, filters }: { path: string; filters: Filters }) {
  return (
    <nav className="role-tabs window-tabs" aria-label="Período">
      {ROLE_PERIODS.map((period) => (
        <Link
          key={period}
          href={filterHref(path, filters, { period })}
          aria-current={period === filters.period ? "page" : undefined}
          scroll={false}
        >
          {rolePeriodShort(period)}
          <LinkPending />
        </Link>
      ))}
    </nav>
  );
}
