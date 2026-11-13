import { Crosshair } from "lucide-react";
import type { Loadout } from "@/lib/battlefield6";
import { LoadoutStage, type StageWeapon } from "./loadout-stage";

// Recommended loadouts of a weapon (Pick 100), served by the API

/** The builds of the weapon, when there are any (null otherwise) */
export function Loadouts({
  loadouts,
  weapon,
}: {
  loadouts: Loadout[] | undefined;
  weapon: StageWeapon;
}) {
  if (!loadouts?.length) return null;
  return (
    <>
      <h2 className="section-title">
        <Crosshair className="title-icon" aria-hidden="true" />
        Builds recomendadas
      </h2>
      <LoadoutStage loadouts={loadouts} weapon={weapon} />
      <p className="hint">
        Até 100 pontos por build (Pick 100). Clique num acessório para ver o
        porquê da escolha. Os efeitos estão em níveis do jogo: positivo é sempre
        melhor (Controle +1 é um nível a menos de recuo; Mira +1, um nível mais
        rápida). As builds combinam os dados reais da arma (alcance, kills sem
        mirar, precisão, controle) com os custos e efeitos dos acessórios do
        BF6-Weapon-Analyzer. Nenhum acessório da build muda o dano: o TTK é o
        da tabela abaixo.
      </p>
    </>
  );
}
