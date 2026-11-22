/**
 * Where the data of a section comes from, in a small tag beside its title:
 * the period and whether it is of the role or of every role ("7d · função").
 * The details stay in the tooltip.
 */
export interface Source {
  label: string;
  detail: string;
}

export function SourceTag({ label, detail }: Source) {
  return (
    <span className="source-tag" title={detail}>
      {label}
    </span>
  );
}
