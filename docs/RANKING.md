# Como funciona o ranking

Como o site decide a ordem dos heróis e calcula a nota de cada um. A ideia é a mesma do [Dota2ProTracker](https://dota2protracker.com/meta): um herói forte ganha muito **e** é muito disputado no draft.

## 1. De onde vêm os dados

| Dado | Fonte | Período |
|---|---|---|
| Partidas, vitórias e escolhas de cada herói | Partidas públicas Immortal do [OpenDota](https://www.opendota.com) | Últimas 24 horas |
| Banimentos | O draft das mesmas partidas (só as que já tiveram os detalhes buscados) | Últimas 24 horas |
| Heróis por função (Carry, Mid...) | [STRATZ](https://stratz.com), partidas ranqueadas Immortal | Últimas 24 horas completas |

"Immortal" é a partida com rank médio 75 ou mais. O OpenDota não informa médias acima de 75, então elas incluem Divine 5 e Immortal: é o mais perto dos 7000+ MMR do Dota2ProTracker.

## 2. Os números de cada herói

- **Partidas:** em quantas partidas o herói jogou.
- **Win rate:** vitórias ÷ partidas.
- **Pick rate:** partidas do herói ÷ total de partidas.
- **Contestação:** em quantas partidas o herói foi **escolhido ou banido**. É a prioridade dele no draft: pick rate + taxa de banimento.

A taxa de banimento só entra quando há pelo menos **50 partidas com o draft conhecido** nas últimas 24 horas. Com menos, a amostra é pequena demais, e a contestação fica igual à pick rate.

## 3. A nota (0 a 99)

```
nota = 6,26 × (win rate ajustada − 50) + 26,5 × ln(contestação) − 47,3
```

Com a win rate e a contestação em %. A conta fica em `src/stats/score.ts`.

**Win rate ajustada.** Um herói com poucas partidas pode ter win rate alta por sorte. Por isso, a win rate conta como se o herói tivesse **mais 1.000 partidas com 50%**:

```
win rate ajustada − 50 = (win rate − 50) × partidas ÷ (partidas + 1.000)
```

Com milhares de partidas, quase nada muda. Com poucas centenas, a vantagem encolhe muito:

| Herói | Partidas | Win rate | Vale na conta |
|---|---|---|---|
| A | 5.000 | 54% | +3,3 pontos acima de 50% |
| B | 300 | 60% | +2,3 pontos acima de 50% |

Mesmo com 60%, o herói B fica atrás.

**Contestação.** Ela entra pelo logaritmo (`ln`): cada ponto vale mais quando a contestação é baixa e menos quando ela já é alta. Passar de 10% para 20% pesa mais do que passar de 60% para 70%.

**Peso de cada parte.** Cada ponto de win rate acima de 50% vale cerca de **6 pontos** de nota. A contestação dá a maior parte da nota dos heróis muito disputados.

**Exemplo:** Bounty Hunter, com 7.428 partidas, 55,7% de win rate e 47,9% de contestação.

| Parte | Conta | Resultado |
|---|---|---|
| Win rate ajustada | (55,7 − 50) × 7.428 ÷ 8.428 | 5,0 |
| Peso da win rate | 6,26 × 5,0 | 31,4 |
| Peso da contestação | 26,5 × ln(47,9) | 102,5 |
| Nota | 31,4 + 102,5 − 47,3 | **86,7 → 87** |

No Dota2ProTracker, o mesmo herói tinha nota 86.

**De onde vêm os números da fórmula.** Foram calibrados com 13 heróis da tabela do Dota2ProTracker (7000+ MMR). A fórmula reproduz a nota deles com diferença média de 2 pontos. Um teste (`src/stats/score.spec.ts`) guarda esses heróis e falha se a fórmula se afastar deles.

**Limites.** A nota fica sempre entre 0 e 99.

## 4. O tier

| Tier | Nota |
|---|---|
| S | 80 ou mais |
| A | 61 a 79 |
| B | 50 a 60 |
| C | 35 a 49 |
| D | abaixo de 35 |

## 5. A ordem da tabela

A tabela começa ordenada pela nota, da maior para a menor. No empate, vem primeiro o herói com mais partidas.

Ao clicar no título de uma coluna, a tabela passa a ser ordenada por ela: o primeiro clique ordena do maior para o menor, o segundo inverte e o terceiro tira a coluna da ordenação.

## 6. As abas de função

Em Carry, Mid, Offlane, Support e Hard Support, os números vêm do STRATZ e são só da função escolhida.

- **Contestação na função:** pick rate na função + taxa de banimento do herói × parcela das partidas dele nessa função. O banimento acontece antes de se saber a função, então ele é dividido pela frequência com que o herói joga em cada uma.
- **Nota da função:** a mesma fórmula, depois esticada entre os heróis da função: o melhor fica com 99 e o pior com 0. O Dota2ProTracker faz o mesmo; na Carry dele, o primeiro aparece com 100.

Por isso, a nota de uma função compara os heróis **dentro** dela, e não se compara com a nota da tabela de todos os heróis.

## 7. Os top heróis

| Aba | Cartões | Nota mostrada |
|---|---|---|
| Todas | O melhor herói de cada função, mais o próximo melhor de qualquer função (sem repetir herói) | A nota geral do herói, a mesma da tabela abaixo |
| Uma função | Os 6 melhores da função | A nota da função |

Na aba "Todas", a nota geral é usada porque a nota da função é esticada: o melhor de cada função sempre teria 99.

## 8. Quando os números mudam

A coleta roda pela rota de coleta ou pelo `./setup.sh backfill` (veja [Produção](CLOUD-RUN.md#coleta)). A cada rodada, ela:

1. apaga as partidas com mais de 24 horas;
2. busca as partidas novas e os detalhes (com o draft);
3. a cada 6 horas, atualiza os dados por função do STRATZ;
4. recalcula as notas;
5. limpa o cache do site, que passa a mostrar os números novos.
