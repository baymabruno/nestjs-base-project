import type { Position } from "@/lib/api";

/** Icon of each role, drawn in the color of its card (globals.css) */
export function RoleIcon({
  position,
  className = "role-card-icon",
}: {
  position: Position;
  className?: string;
}) {
  const paths: Record<Position, string> = {
    // sword
    1: "M5 19 19 5M14 5h5v5M7 13l4 4M4 20l3-3",
    // bow and arrow
    2: "M6 4c8 2 12 6 14 14M6 4l14 14M4 20 15 9M15 9h-4M15 9v4",
    // shield with a bolt
    3: "M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6zM13 7l-3 6h4l-3 5",
    // hand with a flame
    4: "M5 20h10l4-4M12 10c0-3 3-4 3-7 2 2 3 4 3 6a3 3 0 0 1-6 1zM5 16h7",
    // hand with a leaf
    5: "M5 20h10l4-4M5 16h7M13 11c0-4 3-7 7-7 0 4-3 7-7 7zM13 11l4-4",
  };
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="20"
      height="20"
      aria-hidden="true"
    >
      <path d={paths[position]} />
    </svg>
  );
}
