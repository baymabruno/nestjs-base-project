"use client";

import { useLinkStatus } from "next/link";

/**
 * Feedback of a link while its page loads: the "loading" pointer next to the
 * mouse, on the whole page (globals.css). Hidden; must be inside a <Link>.
 */
export function LinkPending() {
  const { pending } = useLinkStatus();
  return (
    <span
      className="link-pending"
      data-pending={pending || undefined}
      aria-hidden="true"
    />
  );
}
