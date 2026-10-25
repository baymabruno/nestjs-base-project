import { Segmented } from "@/components/segmented";
import type { Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { filterHref, type Filters } from "@/lib/filters";

/**
 * Filter of the meta and hero pages: the rank of the public matches, with
 * the medal of each bracket (the pro matches get a page of their own)
 */
export function FilterBar({
  lang,
  path,
  filters,
}: {
  lang: Locale;
  path: string;
  filters: Filters;
}) {
  const t = getDictionary(lang).filters;
  return (
    <div className="filters">
      <Segmented
        label={t.rank}
        current={filters.bracket}
        options={[
          { value: undefined, label: t.all },
          { value: "divine" as const, label: "Divine", icon: "/ranks/divine.png" },
          {
            value: "immortal" as const,
            label: t.immortal,
            icon: "/ranks/immortal.png",
          },
        ]}
        href={(bracket) => filterHref(path, filters, { bracket })}
      />
    </div>
  );
}
