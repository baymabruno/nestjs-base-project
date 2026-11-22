// Numbers and dates in pt-BR, shared by the games (each game formats its own
// data in games/<game>/format.ts)

const decimals = [0, 1].map(
  (digits) =>
    new Intl.NumberFormat("pt-BR", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }),
);

/** 0.564 -> "56,4%" (digits: 0 or 1) */
export const percent = (value: number | null, digits: 0 | 1 = 1) =>
  value === null ? "–" : `${decimals[digits].format(value * 100)}%`;

/** Difference in percentage points, with the sign: 0.012 -> "+1,2 p.p." */
export const points = (value: number) =>
  `${value > 0 ? "+" : ""}${decimals[1].format(value * 100)} p.p.`;

/** 0.33 -> "0,33" */
export const decimal = (value: number, digits = 2) =>
  new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);

export const integer = (value: number) =>
  new Intl.NumberFormat("pt-BR").format(Math.round(value));

/** "2026-10-05" -> "05/10" */
export const shortDay = (day: string) =>
  `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/** "11/10 23:11", in Brasília time */
export const dateTime = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  })
    .format(new Date(iso))
    .replace(",", "");
