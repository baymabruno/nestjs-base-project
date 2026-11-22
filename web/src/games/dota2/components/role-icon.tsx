import type { Position } from "@/games/dota2/api";

/** A star of four points, for the sparkles of the hard support */
function star(cx: number, cy: number, r: number) {
  return `M${cx} ${cy - r}Q${cx} ${cy} ${cx + r} ${cy}Q${cx} ${cy} ${cx} ${cy + r}Q${cx} ${cy} ${cx - r} ${cy}Q${cx} ${cy} ${cx} ${cy - r}Z`;
}

/** An open hand, palm up, at the bottom of the supports' icons */
const HAND =
  "M2 14h3v7H2zM6 14.5h4c1 0 2 .7 2.3 1.5H16l3.5-2.2c.8-.5 1.9-.2 2.2.7.2.6-.1 1.2-.6 1.6L16.5 20c-.5.4-1.1.6-1.7.6H6z";

/**
 * Icons of the roles, solid and in two tones: the shape in the color of the
 * role (currentColor) and the details in a lighter tone (.role-icon-light)
 */
const ICONS: Record<Position, React.ReactNode> = {
  // carry: a sword
  1: (
    <>
      <path d="M21 3l-1 4-9.5 9.5-3-3L17 4z" />
      <path className="role-icon-light" d="M19.6 4.4 9.6 14.4l-.7-.7 10-10z" />
      <path d="M4.5 12.5 6 11l7 7-1.5 1.5zM7 16l1 1-3 3-1-1z" />
      <circle cx="3.6" cy="20.4" r="1.4" />
    </>
  ),
  // mid: a bow and an arrow
  2: (
    <>
      <path
        className="role-icon-stroke"
        d="M3 8q12 1 13 13"
        strokeWidth="2.4"
      />
      <path
        className="role-icon-stroke role-icon-light-stroke"
        d="M3 8l13 13"
        strokeWidth="1"
      />
      <path
        className="role-icon-stroke role-icon-light-stroke"
        d="M5 19 17.5 6.5"
        strokeWidth="1.8"
      />
      <path d="M21 3l-1.7 5.3-3.6-3.6z" />
      <path
        className="role-icon-stroke role-icon-light-stroke"
        d="M6.8 17.2 4 16.6M6.8 17.2l.6 2.8M5.4 18.6 3 18M5.4 18.6 6 21"
        strokeWidth="1.3"
      />
    </>
  ),
  // offlane: a shield with a bolt cut out of it
  3: (
    <path
      fillRule="evenodd"
      d="M12 2l8 3v6c0 5.5-3.5 9.5-8 11-4.5-1.5-8-5.5-8-11V5zM13.5 5.5 8.5 13h3l-1 5.5 5-7.5h-3z"
    />
  ),
  // support: a hand holding a flame
  4: (
    <>
      <path d={HAND} />
      <path className="role-icon-cut" d="M10 18h4.8" />
      <path
        className="role-icon-light"
        d="M14 2.5c.5 2.5 3.5 3.8 3.5 6.8 0 2-1.6 3.2-3.5 3.2s-3.5-1.2-3.5-3.1c0-1.5.9-2.6 1.7-3.3.1 1.3.8 2.1 1.5 2.3-.5-2-.3-4.2.3-5.9z"
      />
    </>
  ),
  // hard support: a hand holding sparkles
  5: (
    <>
      <path d={HAND} />
      <path className="role-icon-cut" d="M10 18h4.8" />
      <path
        className="role-icon-light"
        d={`${star(13.5, 7.5, 4.5)}${star(19.5, 3.5, 2)}${star(8, 3.5, 1.6)}`}
      />
    </>
  ),
};

/** Icon of each role, drawn in the color of its card (globals.css) */
export function RoleIcon({
  position,
  className = "role-card-icon",
}: {
  position: Position;
  className?: string;
}) {
  return (
    <svg
      className={`role-icon ${className}`}
      viewBox="0 0 24 24"
      width="22"
      height="22"
      aria-hidden="true"
    >
      {ICONS[position]}
    </svg>
  );
}
