import { Segmented } from "@/components/segmented";
import { filterHref, type Filters } from "@/lib/filters";

/**
 * Filter of the meta and hero pages: the rank of the public matches, with
 * the medal of each bracket (the pro matches get a page of their own)
 */
export function FilterBar({ path, filters }: { path: string; filters: Filters }) {
  return (
    <div className="filters">
      <Segmented
        label="Rank"
        current={filters.bracket}
        options={[
          { value: undefined, label: "Todos" },
          { value: "divine" as const, label: "Divine", icon: "/ranks/divine.png" },
          {
            value: "immortal" as const,
            label: "Immortal (rank médio 75+: Divine 5 e Immortal)",
            icon: "/ranks/immortal.png",
          },
        ]}
        href={(bracket) => filterHref(path, filters, { bracket })}
      />
    </div>
  );
}
