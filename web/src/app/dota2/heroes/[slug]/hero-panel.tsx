import { SourceTag, type Source } from "@/games/dota2/components/source-tag";

/**
 * A panel of the analysis strip of the head: a title in the style of the
 * cards (icon, name, source and a dashed line) and its content
 */
export function HeroPanel({
  title,
  icon,
  source,
  action,
  className = "",
  children,
}: {
  title: string;
  icon: React.ReactNode;
  /** where the data comes from */
  source?: Source;
  /** a control on the right of the title */
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`hero-panel ${className}`}>
      <header className="hero-panel-head">
        <h2>
          {icon}
          {title}
          {source && <SourceTag {...source} />}
        </h2>
        {action}
      </header>
      {children}
    </section>
  );
}
