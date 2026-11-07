import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { default: "Dota 2", template: "%s · Dota 2 · Game Metrics" },
  description:
    "Meta de Dota 2: taxa de vitória, contestação e nota dos heróis em partidas públicas de alto rank",
};

export default function Dota2Layout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children;
}
