# Builds recomendadas (Pick 100)

Como o site monta a melhor build de cada arma do Battlefield 6: dados, pontuação de cada acessório, escolha da combinação e limites. Os outros números da arma (uso, nota, alcance, índices, TTK) estão em [Os cálculos](CALCULOS.md#battlefield-6).

## Resumo

No Pick 100, cada acessório custa pontos, e a build soma no máximo **100**. Para cada arma, o cálculo:

1. Define **o que importa** (recuo, mira, hipfire...) pelo uso real da arma: alcance, kills sem mirar, controle e cadência.
2. Converte o efeito de cada acessório em **níveis do jogo**, positivo sempre melhor.
3. Escolhe, entre as combinações que cabem em 100 pontos, a de **maior valor** (níveis × importância de cada atributo). A busca é exata.

Cada arma tem até 2 builds:

| Build | Para quê |
|---|---|
| **Principal** | O alcance em que a arma é mais usada (curto, médio ou longo) |
| **Alternativa** | Médio alcance para as armas de curto; curto para as de médio e longo. Nas escopetas, mais alcance |

Nenhum acessório da build muda o dano: o TTK é o mesmo com qualquer build.

## Dados

| Dado | Origem | Uso |
|---|---|---|
| Acessórios: custo, encaixes de cada arma, efeitos | [BF6-Weapon-Analyzer](https://github.com/raymdl/BF6-Weapon-Analyzer) (base licenciada): `attachments.json`, `ammo.json`, `attachment-tooltips.json` | Opções e efeitos |
| Alcance da arma, kills sem mirar, precisão real | Meta da arma no site (GameTools, base atual) | Prioridades e pente mínimo |
| Controle (recuo) | Índice de controle do site (Sym.gg) | Prioridades |
| Cadência, pente e balas para abater (STK) | Sym.gg | Prioridades e pente mínimo |

As armas da GameTools e do BF6-Weapon-Analyzer são casadas pelo nome sem espaços, pontos e hífens (`M2010 ESR` → `m2010esr`). Correspondência manual: `SOR-556 Mk2` → `sor556`, `KTS100 MK8` → `kts100` e `18.5KS-K` → `ks18k`.

## 1. O que importa para cada arma (pesos)

Seis atributos, pesados de 0 a 1, somando 1. O ponto de partida é o alcance da build:

| Atributo | Curto | Médio | Longo | Escopeta | Escopeta (alternativa) |
|---|---|---|---|---|---|
| Recuo (controle) | 0,15 | 0,30 | 0,25 | 0 | 0,15 |
| Tempo de mira (ADS) | 0,25 | 0,20 | 0,25 | 0,20 | 0,20 |
| Hipfire | 0,20 | 0,10 | 0,05 | 0,30 | 0,05 |
| Velocidade da bala | 0,05 | 0,15 | 0,30 | 0,15 | 0,35 |
| Pente e recarga | 0,15 | 0,15 | 0,10 | 0,15 | 0,15 |
| Mobilidade | 0,20 | 0,10 | 0,05 | 0,20 | 0,10 |

Ajustes pelos dados da arma (menos nas escopetas):

| Condição | Ajuste |
|---|---|
| 20% ou mais dos kills sem mirar | Hipfire +0,10 |
| 5% ou menos dos kills sem mirar | Hipfire −0,05 |
| Ferrolho (menos de 100 RPM): um tiro por vez | Recuo −0,15, mira +0,10, velocidade da bala +0,05 |
| Controle abaixo de 35 (recuo alto) | Recuo +0,10 |
| Controle acima de 75 (recuo já baixo) | Recuo −0,10 |
| O pente acaba em menos de 2,5 s de rajada (pente ÷ cadência por segundo) | Pente e recarga +0,10 |

No fim, os pesos são divididos pela soma, para voltar a somar 1. A alternativa usa a mesma conta com o outro alcance.

**Exemplo:** a M4A1 é de curto alcance, tem 23% dos kills sem mirar e o pente de 31 acaba em 2,1 s a 900 RPM. Pesos da principal: hipfire 0,25, mira 0,21, pente 0,21, mobilidade 0,17, recuo 0,13 e velocidade da bala 0,04.

## 2. O efeito de cada acessório (níveis)

O BF6-Weapon-Analyzer descreve cada acessório por modificadores de nível (*tier*). Quando existem, valem os valores próprios da arma (`*ByWeapon`, `frostyModifiers` e `weaponOverrides`).

Os sinais variam entre os campos. Foram conferidos com os textos do jogo ("reduz o recuo" precisa dar Controle positivo):

| Campo | Melhor quando |
|---|---|
| `adsRecoilTierMod`, `hipRecoilTierMod`, `movingAdsSpreadTierMod`, `velTierMod`, `adsTimeTierMod` | Positivo |
| `hipSpreadTierMod`, `adsTimeTierShift`, `adsMoveSpeedTierShift`, `sprintRecoveryTierShift`, `deployTimeTierShift` | Negativo |
| `reloadSpeedTier`, `reloadSpeedMult` | Maior (recarga mais rápida) |
| `hipSpreadIncMult`, `weaponSwayMult` | Menor que 1 |

Cada acessório vira seis números, positivo sempre melhor:

| Atributo | Conta |
|---|---|
| Recuo (Controle) | `adsRecoilTierMod` + 0,3 × `adsRecoilVariationTierMod` + 2,5 × (`adsRecoilDecayMult` − 1) − 2 × (`weaponSwayMult` − 1) |
| Mira (ADS) | `adsTimeTierMod` − `adsTimeTierShift` |
| Hipfire | −`hipSpreadTierMod` + 1,5 × (1 − `hipSpreadIncMult`) |
| Velocidade da bala | `velTierMod` |
| Pente e recarga | `reloadSpeedTier` + 8 × (`reloadSpeedMult` − 1) + 6 × (balas − balas do pente padrão) ÷ balas do pente padrão |
| Mobilidade | −(`adsMoveSpeedTierShift` + `sprintRecoveryTierShift` + `deployTimeTierShift`) ÷ 2 + 0,5 × `movingAdsSpreadTierMod` |

O balanço (`weaponSwayMult`) entra no recuo porque atrapalha a mira. Exemplo: o freio de boca de uma porta tira recuo, mas aumenta o balanço em 1,5×.

## 3. As opções de cada encaixe

| Encaixe | Obrigatório? | Opções |
|---|---|---|
| Mira | Sim | A mais barata de cada faixa de ampliação, mais a mira de ferro, quando a arma tem |
| Cano | Sim | Todos os da arma |
| Pente | Sim | Os que seguram um abate (abaixo) |
| Munição | Sim | Todas as da arma, com o custo dela na arma |
| Boca, empunhadura, laser, lanterna, ergonomia | Não | Todos os da arma, ou nenhum |

- **Encaixes compartilhados:** quando um trilho aceita mais de um tipo (laser ou lanterna, por exemplo), a build leva só um.
- **Miras:** faixas curta (1× a 1,25×), média (1,5× a 2,5×) e longa (3× ou mais). Fica só a mais barata de cada faixa: as outras têm os mesmos efeitos e custam mais. A mira da faixa do alcance da build ganha +1 de valor. A mira de ferro nunca conta como mira de uma faixa.
- **Pente mínimo:** balas para pelo menos um abate com a precisão real dos jogadores:

```
pente mínimo = arredondar para cima (balas para abater ÷ precisão real)
```

Na M4A1: 4 ÷ 18,2% = **22 balas**. Pentes menores ficam de fora, salvo os maiores ou iguais ao pente padrão. Nas escopetas, não há pente mínimo.

## 4. A melhor combinação

```
valor do acessório = Σ peso[atributo] × níveis[atributo]   (+1 para a mira da faixa da build)
```

**Exemplo na M4A1**, build principal:

| Acessório | Custo | Níveis | Valor |
|---|---|---|---|
| Laser verde 50 mW | 20 | Hipfire +3 | 0,25 × 3 = **0,75** |
| Empunhadura angular completa | 25 | Controle +2, Mira +1, Mobilidade +0,5 | 0,13 × 2 + 0,21 × 1 + 0,17 × 0,5 = **0,54** |

A build é **uma opção por encaixe** (ou nenhuma nos opcionais), com custo até 100 e a maior soma de valores. É a mochila com escolha múltipla, resolvida de forma **exata** por programação dinâmica nos pontos: para cada total de 0 a 100, guarda a melhor combinação dos encaixes já vistos e, a cada encaixe novo, testa todas as opções sobre elas. São no máximo 101 estados por encaixe: a conta é instantânea e sempre acha o ótimo dentro do modelo de valor.

## 5. Limpeza

- Os níveis são arredondados para 0,5.
- Um opcional sem nenhum efeito (uma lanterna sem efeito nos atributos, por exemplo) sai, porque só gastaria pontos. Por isso algumas builds fecham com menos de 100.
- Se a alternativa só troca a mira em relação à principal, ela sai, e a arma fica só com a principal. Hoje: GGH-22 e M357 Trait.

## 6. Os textos em português

- **Nomes:** o BF6-Weapon-Analyzer não traz português. As traduções são nossas, com o nome do jogo (em inglês) embaixo, para achar o acessório no menu. Pentes: "Pente de 30 balas" (`30 Rnd`), "com puxador" nos rápidos (`30 Fast`) e "5 cartuchos" nas escopetas.
- **Justificativa:** uma frase por acessório, montada pelos efeitos:
  - os dois maiores ganhos ("tira 2 níveis de recuo, mira 1 nível mais rápido");
  - o contexto do encaixe: na mira, a faixa; no pente, as balas por abate com a precisão real; no laser, a parcela de kills sem mirar; na munição sem ganho, "a mais barata";
  - os custos ("ao custo de menos mobilidade");
  - os avisos do texto do jogo: freios de boca revelam quem atira no minimapa; supressores e munição subsônica escondem (no todo ou em parte); a supersônica deixa mais visível; lasers são ou não visíveis para o inimigo. A ordem da regra importa: "hides ... spotting" contém "spotted" e é o contrário de "will be spotted".
- A M4A1, a primeira arma calculada, tem as justificativas escritas à mão. As builds são as do cálculo.

## 7. Onde ficam

| Parte | Onde |
|---|---|
| Builds | Tabela `bf6_weapon_loadouts`: uma linha por arma e build, com os pesos aplicados, os níveis (`impact`) e os acessórios em JSON (encaixe, nome, nome no jogo, custo, níveis, justificativa) |
| Carga inicial | Migration `20261113000000_bf6_weapon_loadouts`: 132 builds das 67 armas |
| Catálogo de acessórios | Tabela `bf6_weapon_attachments`: uma linha por arma, encaixe e acessório, com nome, nome no jogo, custo, níveis, tamanho do pente, escolha padrão dos encaixes obrigatórios, suporte compartilhado (`mount`) e aviso de visibilidade. Carga na migration `20261113010000_bf6_weapon_attachments` (5.468 acessórios das 67 armas), que também corrige 4 textos de builds |
| API | `GET /api/v1/battlefield-6/weapons/:weaponId`: campos `loadouts` (lista vazia quando a arma não tem build) e `attachments` (o catálogo) |
| Site | Página da arma, em "Builds recomendadas": a arma no centro, os acessórios em volta, os efeitos ao lado e a justificativa do acessório escolhido |

As builds e o catálogo **não são recalculados pela coleta**. Mudam só quando o cálculo roda de novo e o resultado entra no banco: após uma atualização do jogo que mude custos ou efeitos, ou quando o meta da arma mudar muito (alcance, kills sem mirar).

## 8. Customizar

A aba "Customizar", ao lado das builds, deixa o jogador montar a própria build com os mesmos dados:

- **Base:** começa pela principal. "Copiar build principal" e "Copiar build alternativa" trocam a base; "Limpar" volta à arma sem acessórios (só as escolhas padrão dos obrigatórios: mira de ferro, cano, pente e munição de fábrica).
- **Opções:** todas as da arma em cada encaixe, com custo, níveis e aviso. Inclui todas as miras (não só a mais barata de cada faixa) e todos os pentes (também os abaixo do mínimo por abate). Laser, lanterna, ergonomia, boca e empunhadura aceitam "Nenhum".
- **Na hora:** pontos e barras mudam a cada escolha, com os níveis somados e arredondados a meio nível. Uma opção que passaria dos 100 pontos fica bloqueada, como no jogo.
- **Suporte compartilhado:** em 10 armas, o laser e a lanterna (ou também a empunhadura) dividem o trilho. Escolher um tira o outro.
- **Fora da conta:** o efeito de algumas munições no dano (como o dano na cabeça) e as dependências entre acessórios (a mira inclinada que exige certas miras).

Com cada build carregada, a aba reproduz exatamente os pontos e os níveis dela (conferido nas 132).

## Limites

- **Modelo de valor:** a importância de cada atributo é uma escolha de análise, não um dado do jogo. Builds com valores próximos podem ser igualmente boas.
- **Níveis, não valores exatos:** o cálculo soma níveis. Não simula recuo nem dispersão em graus.
- **Kills sem mirar:** vêm da GameTools e, nos rifles de ferrolho, parecem incluir os quickscopes. Por isso a L115, com 44% dos kills "sem mirar", leva laser na principal.
- **Sinais calibrados à mão:** um modificador novo do BF6-Weapon-Analyzer precisa ser conferido com os textos do jogo antes de entrar na conta.
- **Mira:** o cálculo escolhe a faixa de ampliação, não a mira preferida de cada jogador. Na faixa, qualquer mira de mesmo custo serve.
