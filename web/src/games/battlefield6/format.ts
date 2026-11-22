// Labels of the Battlefield 6 pages

/** Time to kill: "283 ms", "1 tiro" when one shot kills, "–" when unknown */
export const ttkLabel = (ms: number | null | undefined) =>
  ms === null || ms === undefined
    ? "–"
    : ms === 0
      ? "1 tiro"
      : `${new Intl.NumberFormat("pt-BR").format(Math.round(ms))} ms`;
