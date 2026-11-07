import type { Metadata } from "next";

export const metadata: Metadata = {
  title: {
    default: "Battlefield 6",
    template: "%s · Battlefield 6 · Game Metrics",
  },
  description:
    "Meta de Battlefield 6: uso, kills por minuto, precisão, TTK e nota das armas da temporada atual",
};

export default function Battlefield6Layout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children;
}
