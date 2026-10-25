import Image from "next/image";
import Link from "next/link";

/** An option; with an icon, the label is its text alternative and tooltip */
type Option<T> = { value: T; label: string; icon?: string };

/** Group of links that work as a filter: the current option is highlighted */
export function Segmented<T>({
  label,
  options,
  current,
  href,
}: {
  label: string;
  options: Option<T>[];
  current: T;
  href: (value: T) => string;
}) {
  return (
    <div className="filter-group">
      <span className="filter-label">{label}</span>
      <div className="segmented">
        {options.map((option) => (
          <Link
            key={option.label}
            href={href(option.value)}
            aria-current={option.value === current}
            title={option.icon ? option.label : undefined}
            className={option.icon ? "segmented-icon" : undefined}
            scroll={false}
          >
            {option.icon ? (
              <Image src={option.icon} alt={option.label} width={32} height={32} />
            ) : (
              option.label
            )}
          </Link>
        ))}
      </div>
    </div>
  );
}
