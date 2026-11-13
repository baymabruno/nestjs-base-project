# Builds recomendadas (Pick 100)

Como o site monta a melhor build de cada arma do Battlefield 6: de onde vêm os dados, como cada acessório é pontuado, como a combinação é escolhida e os limites do cálculo. Os outros números da arma (uso, nota, alcance, índices, TTK) estão em [Os cálculos](CALCULOS.md#battlefield-6).

## Resumo

No Pick 100, cada acessório custa pontos e a build pode somar no máximo **100**. Para cada arma, o cálculo:

1. Define **o que importa** para a arma (recuo, mira, hipfire...), a partir de como ela é usada de verdade: alcance, kills sem mirar, controle e cadência.
2. Converte o efeito de cada acessório em **níveis do jogo**, com positivo sempre melhor.
3. Escolhe, entre todas as combinações que cabem em 100 pontos, a de **maior valor**: soma dos níveis × a importância de cada atributo. A busca é exata, não uma aproximação.

Cada arma tem até 2 builds:

| Build | Para quê |
|---|---|
| **Principal** | O jeito como a arma é mais usada: o alcance dela (curto, médio ou longo) |
| **Alternativa** | Uma situação diferente: médio alcance para as armas de curto alcance, curto alcance para as outras. Nas escopetas, mais alcance |

Nenhum acessório da build muda o dano, então o TTK da arma é o mesmo com qualquer build.

## Dados

| Dado | Origem | Uso |
|---|---|---|
| Acessórios: custo, encaixes de cada arma, efeitos | [BF6-Weapon-Analyzer](https://github.com/raymdl/BF6-Weapon-Analyzer) (base licenciada): `attachments.json`, `ammo.json`, `attachment-tooltips.json` | Opções e efeitos |
| Alcance da arma, kills sem mirar, precisão real | Meta da arma no site (GameTools, base atual) | Prioridades e pente mínimo |
| Controle (recuo) | Índice de controle do site (Sym.gg) | Prioridades |
| Cadência, pente e balas para abater (STK) | Sym.gg | Prioridades e pente mínimo |

As armas da GameTools e do BF6-Weapon-Analyzer são casadas pelo nome sem espaços, pontos e hífens (por exemplo, `M2010 ESR` → `m2010esr`). Três nomes têm correspondência manual: `SOR-556 Mk2` → `sor556`, `KTS100 MK8` → `kts100` e `18.5KS-K` → `ks18k`.

## 1. O que importa para cada arma (pesos)

Os seis atributos são pesados de 0 a 1, e os pesos somam 1. O ponto de partida é o alcance da build:

| Atributo | Curto | Médio | Longo | Escopeta |
|---|---|---|---|---|
| Recuo (controle) | 0,15 | 0,30 | 0,25 | 0 |
| Tempo de mira (ADS) | 0,25 | 0,20 | 0,25 | 0,20 |
| Hipfire | 0,20 | 0,10 | 0,05 | 0,30 |
| Velocidade da bala | 0,05 | 0,15 | 0,30 | 0,15 |
| Pente e recarga | 0,15 | 0,15 | 0,10 | 0,15 |
| Mobilidade | 0,20 | 0,10 | 0,05 | 0,20 |

Depois, ajustes pelos dados da arma (menos nas escopetas):

| Condição | Ajuste |
|---|---|
| 20% ou mais dos kills sem mirar | Hipfire +0,10 |
| 5% ou menos dos kills sem mirar | Hipfire −0,05 |
| Ferrolho (menos de 100 RPM): um tiro por vez | Recuo −0,15, mira +0,10, velocidade da bala +0,05 |
| Controle abaixo de 35 (recuo alto) | Recuo +0,10 |
| Controle acima de 75 (recuo já baixo) | Recuo −0,10 |
| O pente acaba em menos de 2,5 s de rajada (pente ÷ cadência por segundo) | Pente e recarga +0,10 |

No fim, os pesos são divididos pela soma, para voltar a somar 1.

A **build alternativa** usa a mesma conta com o outro alcance: médio para as armas de curto alcance e curto para as de médio e longo. Nas escopetas, a alternativa prioriza o alcance: velocidade da bala 0,35, mira 0,20, recuo 0,15, pente 0,15, mobilidade 0,10 e hipfire 0,05.

**Exemplo:** a M4A1 é de curto alcance, tem 23% dos kills sem mirar e o pente de 31 acaba em 2,1 s a 900 RPM. Os pesos da build principal ficam: hipfire 0,25, mira 0,21, pente 0,21, mobilidade 0,17, recuo 0,13 e velocidade da bala 0,04.

## 2. O efeito de cada acessório (níveis)

O BF6-Weapon-Analyzer descreve cada acessório por modificadores de nível (*tier*). Antes de somar, o cálculo usa os valores próprios da arma, quando existem (`*ByWeapon`, `frostyModifiers` e `weaponOverrides`).

Os sinais dos modificadores não são iguais entre si. Eles foram conferidos com os textos do jogo (por exemplo, "reduz o recuo" precisa dar Controle positivo):

| Campo | Melhor quando |
|---|---|
| `adsRecoilTierMod`, `hipRecoilTierMod`, `movingAdsSpreadTierMod`, `velTierMod`, `adsTimeTierMod` | Positivo |
| `hipSpreadTierMod` | Negativo |
| `adsTimeTierShift`, `adsMoveSpeedTierShift`, `sprintRecoveryTierShift`, `deployTimeTierShift` | Negativo |
| `reloadSpeedTier`, `reloadSpeedMult` | Maior (recarga mais rápida) |
| `hipSpreadIncMult`, `weaponSwayMult` | Menor que 1 |

Com isso, cada acessório vira seis números, positivo sempre melhor:

| Atributo | Conta |
|---|---|
| Recuo (Controle) | `adsRecoilTierMod` + 0,3 × `adsRecoilVariationTierMod` + 2,5 × (`adsRecoilDecayMult` − 1) − 2 × (`weaponSwayMult` − 1) |
| Mira (ADS) | `adsTimeTierMod` − `adsTimeTierShift` |
| Hipfire | −`hipSpreadTierMod` + 1,5 × (1 − `hipSpreadIncMult`) |
| Velocidade da bala | `velTierMod` |
| Pente e recarga | `reloadSpeedTier` + 8 × (`reloadSpeedMult` − 1) + 6 × (balas − balas do pente padrão) ÷ balas do pente padrão |
| Mobilidade | −(`adsMoveSpeedTierShift` + `sprintRecoveryTierShift` + `deployTimeTierShift`) ÷ 2 + 0,5 × `movingAdsSpreadTierMod` |

O balanço da arma (`weaponSwayMult`) entra no recuo porque atrapalha a mira. É o caso do freio de boca de uma porta, que tira recuo mas aumenta o balanço em 1,5×.

## 3. As opções de cada encaixe

| Encaixe | Obrigatório? | Opções |
|---|---|---|
| Mira | Sim | A mira mais barata de cada faixa de ampliação, mais a mira de ferro, quando a arma tem |
| Cano | Sim | Todos os canos da arma |
| Pente | Sim | Os pentes que seguram um abate (abaixo) |
| Munição | Sim | Todas as munições da arma, com o custo dela na arma |
| Boca, empunhadura, laser, lanterna, ergonomia | Não | Todos os da arma, ou nenhum |

- **Encaixes compartilhados:** quando um trilho aceita mais de um tipo (laser ou lanterna, por exemplo), a build leva só um deles.
- **Miras:** as faixas são curta (1× a 1,25×), média (1,5× a 2,5×) e longa (3× ou mais). Fica só a mais barata de cada faixa, porque as outras da mesma faixa têm os mesmos efeitos e custam mais. A mira da faixa do alcance da build ganha +1 de valor. A mira de ferro nunca conta como a mira de uma faixa.
- **Pente mínimo:** um pente precisa ter balas para pelo menos um abate com a precisão real dos jogadores:

```
pente mínimo = arredondar para cima (balas para abater ÷ precisão real)
```

Na M4A1: 4 balas para abater ÷ 18,2% de acerto = **22 balas**. Os pentes menores ficam de fora, a não ser que sejam maiores ou iguais ao pente padrão da arma. Nas escopetas, não há pente mínimo.

## 4. A melhor combinação

O valor de um acessório é a soma dos seus níveis, cada um vezes o peso do atributo:

```
valor = Σ peso[atributo] × níveis[atributo]   (+1 para a mira da faixa da build)
```

**Exemplo na M4A1**, build principal:

| Acessório | Custo | Níveis | Valor |
|---|---|---|---|
| Laser verde 50 mW | 20 | Hipfire +3 | 0,25 × 3 = **0,75** |
| Empunhadura angular completa | 25 | Controle +2, Mira +1, Mobilidade +0,5 | 0,13 × 2 + 0,21 × 1 + 0,17 × 0,5 = **0,54** |

A build é a escolha de **uma opção por encaixe** (ou nenhuma nos opcionais) com custo total até 100 e a maior soma de valores. É o problema da mochila com escolha múltipla, resolvido de forma **exata** por programação dinâmica nos pontos. Para cada total de pontos de 0 a 100, o cálculo guarda a melhor combinação dos encaixes já vistos e, a cada encaixe novo, testa todas as opções em cima dessas combinações. São no máximo 101 estados por encaixe, então a conta é instantânea e sempre encontra a melhor combinação possível dentro do modelo de valor.

## 5. Limpeza

- Os níveis são arredondados para 0,5.
- Um acessório opcional sem nenhum efeito (por exemplo, uma lanterna sem efeito nos atributos) sai da build, porque só gastaria pontos. Por isso algumas builds fecham com menos de 100 pontos.
- Quando a alternativa só troca a mira em relação à principal, ela não acrescenta nada, e a arma fica só com a principal. Acontece hoje na GGH-22 e na M357 Trait.

## 6. Os textos em português

- **Nomes:** o BF6-Weapon-Analyzer não traz nomes em português. As traduções são nossas, e o nome do jogo (em inglês) aparece embaixo, para achar o acessório no menu. Pentes viram "Pente de 30 balas" (`30 Rnd`), com "com puxador" nos rápidos (`30 Fast`), e "5 cartuchos" nas escopetas.
- **Justificativa:** uma frase por acessório, montada pelos efeitos dele:
  - os dois maiores ganhos ("tira 2 níveis de recuo, mira 1 nível mais rápido");
  - o contexto do encaixe: na mira, a faixa de ampliação; no pente, as balas por abate com a precisão real; no laser, a parcela de kills sem mirar; na munição sem ganho, "a mais barata";
  - os custos ("ao custo de menos mobilidade");
  - os avisos do texto do jogo: freios de boca revelam quem atira no minimapa, supressores e munição subsônica escondem (no todo ou em parte), a munição supersônica deixa mais visível, e lasers são ou não visíveis para o inimigo. A ordem da regra importa: "hides ... spotting" contém a palavra "spotted" e é o contrário de "will be spotted".
- A M4A1, a primeira arma calculada, tem as justificativas escritas à mão. As builds são as mesmas do cálculo.

## 7. Onde ficam

| Parte | Onde |
|---|---|
| Builds | Tabela `bf6_weapon_loadouts`: uma linha por arma e build, com os pesos já aplicados, os níveis (`impact`) e os acessórios em JSON (encaixe, nome, nome no jogo, custo, níveis, justificativa) |
| Carga inicial | Migration `20261113000000_bf6_weapon_loadouts`, com as 132 builds das 67 armas |
| API | Campo `loadouts` de `GET /api/v1/battlefield-6/weapons/:weaponId` (lista vazia quando a arma não tem build) |
| Site | Página da arma, em "Builds recomendadas": a arma no centro, os acessórios em volta, os efeitos ao lado e a justificativa do acessório escolhido |
| Catálogo de acessórios | Tabela `bf6_weapon_attachments`: uma linha por arma, encaixe e acessório, com nome, nome no jogo, custo, níveis, tamanho do pente, a escolha padrão dos encaixes obrigatórios, o suporte compartilhado (`mount`) e o aviso de visibilidade. Carga na migration `20261113010000_bf6_weapon_attachments` (5.468 acessórios das 67 armas), que também corrige 4 textos de builds |
| API do catálogo | Campo `attachments` de `GET /api/v1/battlefield-6/weapons/:weaponId` |

## 8. Customizar

A aba "Customizar", ao lado das builds, deixa o jogador montar a própria build com os mesmos dados:

- **Começa pela build principal.** "Copiar build principal" e "Copiar build alternativa" trocam a base; "Limpar" volta à arma sem acessórios (só as escolhas padrão dos encaixes obrigatórios: mira de ferro, cano, pente e munição de fábrica).
- **Cada encaixe abre as opções da arma:** todas as miras (não só a mais barata de cada faixa, como no cálculo), todos os pentes (também os abaixo do mínimo por abate) e os demais acessórios, com custo, níveis e aviso. Laser, lanterna, ergonomia, boca e empunhadura aceitam "Nenhum".
- **Os pontos e as barras mudam na hora:** os níveis somados e arredondados a meio nível, como nas builds. Uma opção que passaria dos 100 pontos fica bloqueada, como no jogo.
- **Suporte compartilhado:** em 10 armas, o laser e a lanterna (ou também a empunhadura) dividem o mesmo trilho. Escolher um tira o outro.
- **Fora da conta:** o efeito de algumas munições no dano (como o dano na cabeça) e as dependências entre acessórios (a mira inclinada que exige certas miras) não entram.

Para cada build, a aba reproduz exatamente os pontos e os níveis da build (conferido nas 132).

As builds e o catálogo **não são recalculados pela coleta**. Elas mudam só quando o cálculo roda de novo e o resultado entra no banco: depois de uma atualização do jogo que mude custos ou efeitos de acessórios, ou quando o meta da arma mudar muito (alcance, kills sem mirar).

## Limites

- **Modelo de valor:** a importância de cada atributo é uma escolha de análise, não um dado do jogo. Duas builds com valores próximos podem ser igualmente boas na prática.
- **Níveis, não valores exatos:** o cálculo soma níveis de modificadores. Ele não simula o recuo nem a dispersão em graus com os acessórios.
- **Kills sem mirar:** vêm da GameTools e, nos rifles de ferrolho, parecem incluir os tiros rápidos com a mira (quickscope). Por isso a L115, com 44% dos kills "sem mirar", leva laser na build principal.
- **Sinais calibrados à mão:** as convenções de sinal foram conferidas com os textos do jogo. Um modificador novo, que o BF6-Weapon-Analyzer passe a usar, precisa ser conferido antes de entrar na conta.
- **Mira:** o cálculo escolhe a faixa de ampliação, não a mira preferida de cada jogador. Dentro da faixa, qualquer mira com o mesmo custo serve.
