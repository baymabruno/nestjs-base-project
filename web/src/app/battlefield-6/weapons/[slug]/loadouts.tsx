import { Crosshair } from "lucide-react";
import type { Attachment, Loadout } from "@/games/battlefield6/api";
import { LoadoutStage, type StageWeapon } from "./loadout-stage";

// Recommended loadouts of a weapon (Pick 100), served by the API

/**
 * The builds of the weapon and the "Customizar" tab, when there are any
 * (null otherwise)
 */
export function Loadouts({
  loadouts = [],
  attachments = [],
  weapon,
}: {
  loadouts: Loadout[] | undefined;
  attachments: Attachment[] | undefined;
  weapon: StageWeapon;
}) {
  if (!loadouts.length && !attachments.length) return null;
  return (
    <>
      <h2 className="section-title">
        <Crosshair className="title-icon" aria-hidden="true" />
        Builds recomendadas
      </h2>
      <LoadoutStage loadouts={loadouts} catalog={attachments} weapon={weapon} />
      <p className="hint">
        Até 100 pontos por build (Pick 100). Clique num acessório para ver o
        porquê da escolha; em Customizar, escolha cada acessório e veja os
        efeitos mudarem (as opções que passam dos 100 pontos ficam bloqueadas).
        Os efeitos estão em níveis do jogo: positivo é sempre melhor (Controle
        +1 é um nível a menos de recuo; Mira +1, um nível mais rápida). As
        builds combinam os dados reais da arma (alcance, kills sem mirar,
        precisão, controle) com os custos e efeitos dos acessórios do
        BF6-Weapon-Analyzer. Nenhum acessório das builds muda o dano: o TTK é o
        da tabela abaixo. Em Customizar, o efeito de algumas munições no dano
        (como o dano na cabeça) não entra nas barras.
      </p>
    </>
  );
}
