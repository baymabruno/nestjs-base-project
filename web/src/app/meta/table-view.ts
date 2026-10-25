// Pure helpers of the hero table: the name search and the page buttons

/** Lower case, without accents: "Anti-Mage" and "anti mage" compare alike */
const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/** Whether the hero name contains the search (an empty search matches all) */
export const matchesName = (name: string, search: string) =>
  normalize(name).includes(normalize(search));

// positions of the page bar: always this many when the pages are more, so
// the buttons never move
export const PAGE_SLOTS = 7;

/**
 * Page buttons to show (0-based), with "gap" for the hidden ones: always
 * PAGE_SLOTS positions (the first and the last page, the current one and
 * its neighbors), so the bar keeps its layout and fits a phone screen.
 * E.g. 9 pages: current 0 -> [0, 1, 2, 3, 4, gap, 8]; current 4 ->
 * [0, gap, 3, 4, 5, gap, 8]; current 8 -> [0, gap, 4, 5, 6, 7, 8]
 */
export function pageButtons(current: number, pages: number): (number | "gap")[] {
  const range = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, index) => from + index);
  if (pages <= PAGE_SLOTS) return range(0, pages - 1);

  const last = pages - 1;
  // the first or the last 5 pages, next to an end
  const edge = PAGE_SLOTS - 2;
  if (current < edge - 1) return [...range(0, edge - 1), "gap", last];
  if (current > last - edge + 1) return [0, "gap", ...range(last - edge + 1, last)];
  return [0, "gap", current - 1, current, current + 1, "gap", last];
}
