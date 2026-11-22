# Os cálculos

Cada número dos dois jogos: de onde vem, a conta e os limites. A coleta do Battlefield 6 está em [Battlefield 6](BATTLEFIELD-6.md).

A lógica da nota é a mesma nos dois jogos, como no [Dota2ProTracker](https://dota2protracker.com/meta): **forte é o que rende bem e é muito escolhido**.

| | Dota 2 (heróis) | Battlefield 6 (armas) |
|---|---|---|
| Rende bem | Win rate | Kills por minuto (KPM) |
| É escolhido | Contestação (escolhido ou banido) | Uso (parcela do tempo equipado), também por alcance |
| Amostra pequena | Win rate puxada para 50% (+1.000 partidas) | KPM puxado para a média (+5 horas) |
| Período | Por função: último dia, 7 ou 14 dias (STRATZ); durações e combates: últimas 24 horas (OpenDota) | Base atual (os totais da amostra) ou as últimas 24 horas ou 7 dias |
| Nota | 0 a 99, calibrada no Dota2ProTracker; esticada nas abas de função | 0 a 99, esticada entre as armas da janela |
| Tier | S ≥ 80, A ≥ 61, B ≥ 50, C ≥ 35, D abaixo | O mesmo |

---

## Dota 2

### Dados

| Dado | Fonte | Período |
|---|---|---|
| Partidas, vitórias e escolhas | Partidas públicas Immortal do [OpenDota](https://www.opendota.com) (ranqueadas All Pick, 5 heróis por time) | Últimas 24 horas |
| Banimentos | O draft das mesmas partidas, só das que já tiveram os detalhes buscados | Últimas 24 horas |
| Por função (Carry, Mid, Offlane, Support, Hard Support) | [STRATZ](https://stratz.com), ranqueadas Immortal | Dias completos (UTC), escolhidos nas abas de período: o último dia, ou a soma dos últimos 7 ou 14 dias. Os períodos longos podem ter dias do patch anterior, e a tela avisa |

"Immortal" é rank médio 75 ou mais. O OpenDota não informa médias acima de 75, então entram Divine 5 e Immortal: o mais perto dos 7000+ MMR do Dota2ProTracker.

### Os números de cada herói

| Número | Conta |
|---|---|
| Partidas | Partidas com o herói |
| Win rate | vitórias ÷ partidas |
| Pick rate | partidas do herói ÷ total de partidas. Total = soma das partidas de todos os heróis ÷ 10 (10 heróis por partida) |
| Taxa de banimento | partidas com o herói banido ÷ partidas com draft conhecido. Vale **0** com menos de **50** partidas com draft (amostra pequena demais); aí a contestação fica igual à pick rate |
| Contestação | pick rate + taxa de banimento (no máximo 100%): a prioridade do herói no draft |
| WR mínima | Limite de baixo do intervalo de Wilson de 95% da win rate: a win rate confiável com aquela amostra. Ex.: 10 vitórias em 12 partidas dão 0,55, não 0,83 |
| Win rate por duração | A win rate nas partidas de menos de 35 minutos, de 35 a 50 e de 50 ou mais |

### A nota (0 a 99)

```
win rate ajustada − 50 = (win rate − 50) × partidas ÷ (partidas + 1.000)
nota = 6,26 × (win rate ajustada − 50) + 26,5 × ln(contestação) − 47,3
```

- Taxas em %. Contestação abaixo de 1% conta como 1% (não existe ln de 0).
- A nota é arredondada e fica sempre entre 0 e 99. Código: `src/dota2/stats/score.ts`.
- **Win rate ajustada**: conta como se o herói tivesse mais 1.000 partidas com 50%, para um herói com poucas partidas não subir por sorte. Com milhares de partidas, quase nada muda; com poucas centenas, a vantagem encolhe muito:

  | Herói | Partidas | Win rate | Vale na conta |
  |---|---|---|---|
  | A | 5.000 | 54% | +3,3 pontos acima de 50% |
  | B | 300 | 60% | +2,3 pontos acima de 50% (fica atrás de A) |

- **Contestação pelo logaritmo**: cada ponto vale menos quanto mais alta ela já está. De 10% para 20% pesa mais que de 60% para 70%.
- **Peso**: cada ponto de win rate acima de 50% vale cerca de 6 pontos de nota. Nos heróis muito disputados, a contestação dá a maior parte da nota.
- **Calibração**: 6,26, 26,5 e −47,3 foram ajustados com 13 heróis da tabela do Dota2ProTracker (7000+ MMR) e reproduzem a nota deles com diferença média de 2 pontos. O teste `src/dota2/stats/score.spec.ts` guarda esses heróis e falha se a fórmula se afastar deles.

**Exemplo**: Bounty Hunter, 7.428 partidas, 55,7% de win rate, 47,9% de contestação.

| Parte | Conta | Resultado |
|---|---|---|
| Win rate ajustada − 50 | (55,7 − 50) × 7.428 ÷ 8.428 | 5,0 |
| Peso da win rate | 6,26 × 5,0 | 31,4 |
| Peso da contestação | 26,5 × ln(47,9) | 102,5 |
| Nota | 31,4 + 102,5 − 47,3 | **86,7 → 87 (tier S)** |

No Dota2ProTracker, o mesmo herói tinha 86.

### O tier

| Tier | Nota |
|---|---|
| S | 80 ou mais |
| A | 61 a 79 |
| B | 50 a 60 |
| C | 35 a 49 |
| D | abaixo de 35 |

### As abas de função

Os números vêm do STRATZ e são só da função escolhida. A nota, o tier e a posição valem só para os heróis com **mais de 100 partidas** na função, e a nota é esticada só entre eles. A tabela da tela inicial lista também os outros (todo herói com ao menos 1 partida na função), depois dos que têm nota, sem nota nem tier ("–"). Eles não entram nos top heróis, e na página do herói a função fica sem nota.

| Número | Conta |
|---|---|
| Pick rate na função | partidas do herói na função ÷ partidas da função. Partidas da função = soma dos heróis ÷ 2 (2 jogadores por função em cada partida) |
| Parcela na função | partidas do herói na função ÷ partidas do herói em todas as funções |
| Contestação na função | pick rate na função + taxa de banimento × parcela na função. O banimento acontece antes de se saber a função, então é dividido pela frequência com que o herói joga nela |

A **nota da função** usa a mesma fórmula e depois é **esticada** entre os heróis da função: o melhor fica com 99 e o pior com 0. O Dota2ProTracker faz o mesmo (na Carry dele, o primeiro aparece com 100). Por isso a nota de uma função compara os heróis **dentro** dela e não se compara com a de outra.

A página de meta abre em Carry e sempre mostra uma função. A tabela de todos os heróis, com a nota sem esticar, só aparece se os dados por função do STRATZ estiverem indisponíveis.

**Top heróis**: cartões com os 6 heróis de maior nota da função escolhida, com a win rate e a nota na função.

### A ordem

A tabela começa pela nota, da maior para a menor; no empate, quem tem mais partidas. Clicar no título de uma coluna ordena por ela: 1º clique do maior para o menor, 2º inverte, 3º tira a coluna. Várias colunas valem na ordem dos cliques.

### Quando os números mudam

Nada roda sozinho em produção. A coleta só acontece quando a sua cron chama a rota de coleta (a frequência é a da cron) ou com `./setup.sh backfill` (veja [Produção](CLOUD-RUN.md#coleta)). A cada chamada:

1. atualiza heróis, itens e patches;
2. apaga as partidas com mais de 24 horas;
3. busca as partidas novas e os detalhes (com o draft);
4. atualiza os dados por função e da fase de rotas do STRATZ: regrava os dias completos que o STRATZ envia (ele guarda cerca de 15), mantém os outros e apaga os com mais de 14 dias antes do último. Com uma coleta por dia, os 14 dias ficam sempre completos;
5. recalcula as notas;
6. limpa o cache do site, que passa a mostrar os números novos.

---

## Battlefield 6

### Dados

- **Uso e desempenho**: perfis de uma amostra de jogadores na GameTools Network. Cada jogador é verificado de tempos em tempos: todo dia, se joga; toda semana ou todo mês, se está parado.
- **Atributos das armas** (cadência, dano por distância, pente, recarga): Sym.gg.

### Base atual: os totais da amostra (padrão)

A página abre na **base atual**. Cada verificação guarda os totais de cada arma do jogador desde o começo da conta: kills, headshots, kills sem mirar e mirando, multikills, vidas (spawns), tiros, acertos, tempo equipado e dano. A base atual soma esses totais de todos os jogadores da amostra verificados todo dia ou toda semana (os mensais guardam só o total de kills).

- Vantagem: tem números desde a **primeira coleta**, sem esperar uma segunda verificação.
- Desvantagem: mistura todas as temporadas e versões antigas das armas; um nerf recente aparece aos poucos. Para o momento atual, use as janelas de 24 horas e 7 dias.

Números, nota, tier e alcance são calculados como nas janelas (abaixo), com os totais no lugar das variações. Os descartes são os mesmos, menos o "mais tempo que a janela".

### O desempenho recente: as variações

Os totais da conta não mostram o meta do momento. Por isso, a cada verificação, a coleta guarda **o que mudou** em cada arma desde a anterior: kills, headshots, tiros, acertos, tempo equipado e dano.

Numa janela (últimas **24 horas** ou **7 dias**), as variações são somadas por jogador e arma. Para um jogador verificado em t₀ < t₁ < … < tₙ:

```
(total em t₁ − total em t₀) + (total em t₂ − total em t₁) + … = total em tₙ − total em t₀
```

Os termos do meio se cancelam: a soma é o snapshot de agora menos o do começo da janela.

- Uma variação só entra se o período dela (entre as duas verificações) **começa dentro da janela**, com 6 horas de folga para verificações atrasadas, e nunca antes do início da temporada. Um jogador verificado só uma vez por semana mostra 7 dias de jogo de uma vez, sem saber quanto foi no último dia: ele não entra na janela de 24 horas.
- **Valores impossíveis** saem, por jogador e arma: mais tempo equipado que a janela, mais acertos que tiros ou mais de 6 kills por minuto (bots, trapaça, perfil com erro).

### Os números de cada arma

Somando os jogadores da janela:

| Número | Conta |
|---|---|
| Jogadores | Jogadores que usaram a arma por **3 minutos ou mais** na janela |
| Pick rate | jogadores da arma ÷ jogadores ativos na janela (com alguma variação) |
| Uso | tempo equipado da arma ÷ tempo equipado de todas as armas |
| KPM | kills ÷ minutos equipados |
| KPM ajustado | (kills + 300 × KPM médio) ÷ (minutos + 300) |
| Dano por minuto | dano ÷ minutos equipados |
| Precisão | tiros acertados ÷ tiros disparados |
| Headshot | kills com tiro na cabeça ÷ kills |
| Sem mirar | kills sem mirar (hip fire) ÷ (kills sem mirar + kills mirando) |
| Kills por vida | kills ÷ vidas (spawns) com a arma equipada |
| Multikills | multikills (2 ou mais kills seguidos) ÷ kills |
| Controle | o índice de recuo da arma (abaixo), mostrado também na tabela |

**KPM médio** = kills de todas as armas ÷ minutos de todas. O KPM ajustado conta como se a arma tivesse mais 5 horas (300 minutos) no KPM médio: uma arma pouco usada não chega ao topo por sorte, como a win rate ajustada do Dota 2.

### A nota (0 a 99)

Só ganham nota as armas com pelo menos **20 jogadores** e **300 minutos** na janela (`BF6_META_MIN_PLAYERS` e `BF6_META_MIN_MINUTES`). As outras vão para o fim da tabela, sem nota.

```
nota bruta = ln(uso em %) + 4 × (KPM ajustado ÷ KPM médio − 1)
nota = 99 × (nota bruta − menor) ÷ (maior − menor)
```

- `menor` e `maior`: a menor e a maior nota bruta entre as armas com nota da janela. A melhor fica com 99 e a pior com 0; se todas forem iguais, todas ficam com 50.
- Código: a query de `src/battlefield6/stats/meta-aggregation.service.ts`, com as constantes de `src/battlefield6/stats/score.ts`.
- **Uso pelo logaritmo**: dobrar o uso soma sempre cerca de 0,69, seja de 1% para 2% ou de 10% para 20%.
- **Peso do KPM**: um KPM 25% acima da média soma 1, o mesmo que ter cerca de 2,7 vezes o uso.
- **Calibração**: o peso (4) e as 5 horas não foram calibrados com outro site, como no Dota 2. Com uma amostra maior, vale comparar com os trackers de meta e ajustar.

**Exemplo**, com KPM médio da janela de 0,84:

| | Arma X | Arma Y |
|---|---|---|
| Uso | 13,46% | 15,0% |
| Kills e minutos | 711 em 705 min (KPM 1,01) | 550 em 786 min (KPM 0,70) |
| KPM ajustado | (711 + 300 × 0,84) ÷ (705 + 300) = 0,958 | (550 + 252) ÷ (786 + 300) = 0,738 |
| ln(uso) | ln(13,46) = 2,600 | ln(15,0) = 2,708 |
| Peso do KPM | 4 × (0,958 ÷ 0,84 − 1) = +0,563 | 4 × (0,738 ÷ 0,84 − 1) = −0,483 |
| Nota bruta | **3,163** | **2,225** |

Y é mais usada, mas abate bem mais devagar que a média e fica atrás. Se X tiver a maior nota bruta da janela, fica com 99. Se a menor for 1,90, Y fica com 99 × (2,225 − 1,90) ÷ (3,163 − 1,90) = **25 (tier D)**.

### Alcance: como a arma é usada

O perfil não diz a distância de cada kill, mas diz, por arma, quantos kills foram **sem mirar** e quantos **mirando**. Com isso e a curva de dano do Sym.gg, cada arma ganha um perfil de curto, médio e longo alcance. Código: `src/battlefield6/stats/ranges.ts`.

**1. O alcance da arma mirando** vem do **alcance efetivo**: a maior distância (até 150 m) em que a arma ainda abate com o mesmo número de tiros (STK) que de perto.

| Alcance efetivo | Alcance da arma | Exemplos |
|---|---|---|
| Menos de 15 m (ou escopeta) | Curto | Submetralhadoras, escopetas, carabinas (perdem dano aos 9 m) |
| 15 a 49 m | Médio | Fuzis de assalto e metralhadoras (perdem dano aos 21 m) |
| 50 m ou mais | Longo | DMRs, rifles de precisão, MK 24, M277, M250 |

Sem dados do Sym.gg, vale o tipo: escopetas, submetralhadoras e pistolas são curto; DMRs e rifles de precisão, longo; o resto, médio.

**2. A parcela de cada alcance.** Kills sem mirar contam como **curto**; kills mirando, no **alcance da arma**:

```
curto = kills sem mirar ÷ (sem mirar + mirando)          (+ os mirando, se a arma for de curto)
alcance da arma += kills mirando ÷ (sem mirar + mirando)
```

Sem kills na janela, tudo fica no alcance da arma. O **tempo equipado** se divide entre os alcances na mesma proporção.

**3. O uso em cada alcance.**

```
uso no alcance = tempo da arma no alcance ÷ tempo de todas as armas nesse alcance
```

**4. A melhor arma de cada alcance.** Mesma fórmula da nota geral, com o uso no alcance no lugar do uso total:

```
nota bruta no alcance = ln(uso no alcance em %) + 4 × (KPM ajustado ÷ KPM médio − 1)
```

- Esticada de 0 a 99 entre as armas do alcance.
- Só entram armas que já têm nota na janela **e** pelo menos **20% do uso** naquele alcance; uma arma pode ter nota em mais de um alcance.
- O KPM é o da arma toda: o perfil não separa os kills por distância.
- Ao lado, o TTK na distância do alcance: **10 m** (curto), **35 m** (médio) e **75 m** (longo).

**Exemplo**: fuzil de assalto (alcance efetivo de 20 m, então médio) com 100 kills, 30 sem mirar e 70 mirando, e 500 minutos de uso.

| | Curto | Médio | Longo |
|---|---|---|---|
| Parcela do uso da arma | 30% | 70% | 0% |
| Minutos da arma | 150 | 350 | 0 |
| Minutos de todas as armas no alcance | 3.000 | 7.000 | 2.000 |
| Uso no alcance | 150 ÷ 3.000 = **5%** | 350 ÷ 7.000 = **5%** | 0% |
| Entra no ranking do alcance? | Sim (30% ≥ 20%) | Sim | Não |

### Índices de hipfire, precisão e controle

Da ficha do Sym.gg, sem acessórios. Cada índice vai de **0 a 100** pela posição da arma entre todas: 100 é a melhor, 0 a pior, empates contam meia posição.

| Índice | Valor medido (menor é melhor) |
|---|---|
| Hipfire | Dispersão sem mirar depois de 5 tiros: a inicial + 4 × o aumento por tiro |
| Precisão | Dispersão mirando depois de 5 tiros: a inicial + 4 × o aumento por tiro |
| Controle | Recuo de um tiro mirando × (1 + variação lateral ÷ 100) |

```
índice = 100 × (armas piores + empates ÷ 2) ÷ (armas − 1)
```

### TTK e dano por distância (Sym.gg)

O Sym.gg dá pontos (distância, dano). Entre dois pontos, o dano muda em linha reta; dois pontos na mesma distância são uma queda; depois do último, vale o último dano.

```
balas para abater (STK) = arredondar para cima (100 ÷ dano)
TTK = (balas − 1) × 60.000 ÷ cadência (RPM), em milissegundos
```

- Tempo para abater um soldado com 100 de vida, todos os tiros no corpo. A primeira bala sai na hora; as outras, no ritmo da cadência.
- A página da arma mostra o **STK** (shots to kill) em cada distância.
- Danos arredondados como 33,4 (um terço) ainda contam 3 balas.
- Escopetas não têm TTK: o dano depende de quantos chumbos acertam.
- TTK 0 aparece como "1 tiro".

**Exemplo**: M433, 831 RPM, dano 25 até 21 m, 20 até 75 m e depois 16,7.

| Distância | Dano | Balas | TTK |
|---|---|---|---|
| 10 m | 25 | 4 | 3 × 60.000 ÷ 830,8 = **217 ms** |
| 30 m | 20 | 5 | 4 × 72,2 = **289 ms** |
| 100 m | 16,7 | 6 | 5 × 72,2 = **361 ms** |

A tabela mostra o TTK a 10 m; a página da arma, de 0 a 150 m.

### Builds recomendadas (Pick 100)

Cada arma tem até 2 builds de no máximo 100 pontos: a principal, para o alcance em que a arma é usada, e uma alternativa. Os pesos de cada atributo (recuo, mira, hipfire, velocidade da bala, pente, mobilidade) vêm de como a arma é usada de verdade. Cada acessório vale a soma dos seus efeitos, em níveis do jogo, vezes esses pesos. A build é a combinação de maior valor que cabe em 100 pontos, achada de forma exata. Passo a passo e exemplos: [Builds recomendadas](BUILDS.md).

### A ordem

Primeiro as armas com nota, da maior para a menor; depois as sem nota, pelos minutos de uso. Clicando nos títulos, a tabela é ordenada pelas colunas, como no Dota 2.
