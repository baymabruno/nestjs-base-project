# Battlefield 6

Como o site monta o meta das armas: de onde vêm os dados, como os jogadores são descobertos e atualizados, e como as variações viram o ranking. As fórmulas estão em [Os cálculos](CALCULOS.md#battlefield-6). As builds, em [Builds recomendadas](BUILDS.md).

## 1. O problema

A [GameTools Network](https://api.gametools.network/docs) não tem um "meta global": entrega **o perfil de um jogador por vez**, com os totais de cada arma desde o começo da conta. A EA não tem API pública, e o Tracker.gg não abre a dele. Daí:

1. **Descobrir jogadores.** Não existe uma lista de quem joga.
2. **Medir o desempenho recente.** O total mistura anos de jogo. Interessa a **variação** entre duas verificações (últimas 24 horas ou 7 dias).
3. **Gastar bem a cota**: cerca de uma requisição por segundo para o sistema inteiro.

## 2. Arquitetura

```
           ┌──────────── fila de descoberta (bf6_discovery_tasks) ───────────┐
 cron ───► │ donos de servidores │ varredura de prefixos │ nomes da lista inicial │
           └──────────┬──────────────────┬──────────────────────┬────────────┘
 busca do site ───────┴──────────────────┴──────────────────────┘
                      ▼  (só põe o jogador na fila, tier NEW)
           ┌──────────── fila de atualização (bf6_players) ──────────────────┐
           │ NEW → DAILY → WEEKLY → MONTHLY, por next_check_at                 │
           └──────────┬──────────────────────────────────────────────────────┘
                      ▼  1 req/s (limitador no banco, dividido por todos os processos)
           GameTools /bf6/stats/ ──► variações por arma (bf6_player_weapon_snapshots)
                      ▼  no fim de cada coleta
           query de agregação ──► bf6_weapon_meta_summary (24 h e 7 dias) ──► API e site
```

- Tudo roda dentro de cada coleta, sem processo sempre ligado. A cron do servidor de coleta dispara `INGESTION_GAME=battlefield-6 node dist/ingest.js` ou a rota `GET /api/v1/battlefield-6/ingestion/run`, num servidor que a rode. Por enquanto, esse servidor fica fora do Google Cloud ([Produção](CLOUD-RUN.md#coleta)).
- As filas são tabelas do Postgres, sem Redis nem worker permanente.
- Uma trava (`job_states`, `battlefield-6`) garante uma coleta por vez.

## 3. Modelo de dados

| Tabela | O que guarda |
|---|---|
| `bf6_players` | A amostra e a **fila de atualização**: id da conta EA, plataforma (PC, PSN ou XBOX), nome, `priority_tier`, `next_check_at`, `last_checked_at`, `last_active_at`, `total_kills_snapshot` e `weapon_totals` (os totais de cada arma na última verificação, base da próxima variação) |
| `bf6_player_weapon_snapshots` | Só as armas cujos totais **mudaram** entre duas verificações: os totais na verificação (`taken_at`) e a variação desde a anterior (`period_start`) de kills, headshots, tiros, acertos, tempo equipado e dano |
| `bf6_weapon_meta_summary` | O meta de cada arma por janela (`24h`, `7d`): pick rate, uso, KPM, KPM ajustado, precisão, headshot, se a amostra basta, nota e tier. Reconstruída no fim de cada coleta |
| `bf6_discovery_tasks` | A **fila de descoberta**: prefixos e nomes a procurar, com tentativas e espera |
| `bf6_rate_limits` | A próxima vaga de requisição de cada API, para todos os processos |
| `bf6_seasons`, `bf6_weapons`, `bf6_weapon_specs` | Temporadas, catálogo de armas e atributos do Sym.gg |

**Snapshots esparsos.** Uma foto completa teria umas 40 armas por jogador, e a maioria não muda de um dia para o outro. Guardar só as que mudaram, já com a variação, deixa o histórico umas 8 vezes menor, com a mesma comparação (seção 7). O histórico é apagado após 8 dias e 6 horas (janela mais longa + folga + um dia): os totais ficam em `weapon_totals`.

## 4. Descoberta (a fila de descoberta)

A descoberta só põe jogadores na fila de atualização (tier `NEW`). As armas vêm na primeira verificação.

| Fonte | Como funciona | Rende |
|---|---|---|
| **Donos de servidores** | Cada coleta lê os 100 servidores do Portal online (`/bf6/servers/`) e põe os donos na fila (`BF6_DISCOVER_SERVER_OWNERS`) | Poucos novos: os donos se repetem |
| **Varredura de prefixos** | Busca nomes no diretório da EA por `/bf2042/player/?name=` (as contas são as mesmas; a rota do BF6 não responde nada). Começa por ~170 termos comuns de gamertag (`dictionary.ts`). Uma página cheia (10 nomes) abre os 36 termos seguintes (termo + cada letra e dígito), em largura | Pouco (abaixo) |
| **Busca do site** | `GET /api/v1/battlefield-6/players/search?name=`: quem é buscado entra na amostra. A busca pelo nome exato já traz o perfil, gravado como primeira verificação | Cresce com o uso do site |
| **Lista inicial** | `POST /api/v1/battlefield-6/ingestion/players`, com o token: ids (direto na fila de atualização), nomes exatos e prefixos (na fila de descoberta). Cada coleta procura até `BF6_SEED_NAMES_PER_RUN` nomes | Quanto a lista tiver |

**O limite da varredura.** A busca de nomes passa pela EA, que limita **todos** os usuários da GameTools juntos. Em testes, 2 de 7 buscas passaram, mesmo com 30 segundos entre elas. Cada uma traz no máximo 10 nomes, e termos com menos de 4 letras não trazem nada. Por isso a varredura:

- tem vaga própria, uma busca por minuto (`BF6_SEARCH_INTERVAL_MS`), sem tomar a cota das atualizações;
- não tenta de novo quando a EA recusa: espera 10 minutos (`BF6_SEARCH_COOLDOWN_MS`), e a coleta segue.

Ela rende dezenas de jogadores por hora, não milhares. Para dezenas de milhares, pesam mais a lista inicial e a busca do site. O leaderboard do Tracker.gg bloqueia acesso automatizado (Cloudflare): os nomes de lá entram pela lista inicial.

## 5. Atualização (a fila de atualização)

Cada coleta verifica os jogadores vencidos (`next_check_at` passado), por tier e depois do mais atrasado. Cada verificação é uma requisição com os totais da conta toda (sem a separação por temporada, que deixa a resposta 4 vezes maior). Ela grava as armas que mudaram e decide a próxima verificação (`refresh-policy.ts`):

| Situação | Tier | Próxima verificação |
|---|---|---|
| Primeira verificação (só a linha de base) | `DAILY` | 24 h |
| Os kills mudaram | `DAILY` | 24 h (`BF6_REFRESH_HOURS`) |
| Sem mudança, ativo há menos de 30 dias | `WEEKLY` | 7 dias |
| Sem mudança há 30 dias ou mais (ou nunca visto ativo em 7 dias) | `MONTHLY` | 30 dias |
| Não encontrado | (mantém) | 1, 2, 4, 8 dias; na 5ª vez seguida, `GONE`, sem novas verificações |
| Erro da API (não do jogador) | (mantém) | 1 hora |

- Os intervalos variam ±10% ao acaso, para quem foi descoberto junto não vencer junto.
- No `MONTHLY`, o jogador perde os totais por arma e guarda só o total de kills: a próxima variação cobriria um mês, fora das janelas. Quando volta, a primeira verificação refaz a linha de base.
- Uma variação de mais de um dia não entra na janela de 24 horas (um semanal que voltou mostra 7 dias de uma vez). Na verificação seguinte, ele já está no diário.

## 6. Controle de vazão e erros

- **Uma requisição por segundo no sistema inteiro** (`GAMETOOLS_REQUEST_INTERVAL_MS`). A vaga é reservada no banco (`bf6_rate_limits`) com um `UPDATE` atômico: a API (busca do site) e a coleta nunca usam a mesma vaga. O relógio é o do banco.
- **Novas tentativas**: 2 s, 4 s e 8 s, com até 30% a mais ao acaso, no máximo 4 tentativas. Valem para 429, 5xx, timeout, conexão caída, corpo vazio e a resposta 200 com "Received a 429 from EA". Num 429, o `Retry-After` é respeitado e a próxima vaga de **todos** os processos é empurrada.
- **Disjuntor**: se o 429 ou a falha continuam após as tentativas, a coleta para de verificar, e os jogadores ficam vencidos para a próxima.

## 7. O cálculo do meta (a agregação)

No fim de cada coleta, uma query por janela (`src/battlefield6/stats/meta-aggregation.service.ts`, constantes em `score.ts`) reconstrói `bf6_weapon_meta_summary`. Ela soma as variações de cada jogador e arma dentro da janela. Pela soma telescópica, isso dá o mesmo que comparar o snapshot de agora com o do começo da janela (24 h ou 7 dias atrás), sem guardar uma foto completa a cada verificação.

As regras de entrada na janela, os descartes, as métricas, a amostra mínima (`BF6_META_MIN_PLAYERS`, `BF6_META_MIN_MINUTES`), a nota e o tier estão em [Os cálculos](CALCULOS.md#battlefield-6).

O peso do KPM (4) e as 5 horas de ajuste não foram calibrados com outro site. Quando a amostra crescer, vale comparar com trackers de meta (int.gg, battlefinity.gg) e ajustar `score.ts`.

## 8. Capacidade e operação

A cota é de cerca de **86 mil requisições por dia**. O custo diário da fila de atualização:

```
requisições por dia ≈ DAILY + WEEKLY ÷ 7 + MONTHLY ÷ 30 + novos
```

Exemplo: 50 mil ativos + 70 mil semanais + 300 mil mensais = 50.000 + 10.000 + 10.000 = **70 mil por dia**, sobrando uns 10 mil para os novos. A amostra comporta centenas de milhares de jogadores, se a maioria ficar nos tiers lentos.

Para usar a cota, a coleta roda quase o tempo todo: cron **a cada hora** e `BF6_MAX_SECONDS=3300` (55 minutos) dão cerca de 3.200 verificações por coleta, umas 78 mil por dia. Uma coleta que encontra a anterior rodando termina sem fazer nada ([Produção](CLOUD-RUN.md#coleta)).

O andamento fica em `GET /api/v1/battlefield-6/ingestion/status`: verificações, ativos, tamanho de cada tier e tarefas pendentes da descoberta.

**Espaço no banco.** O histórico guarda umas 5 armas por jogador ativo por dia, durante 8 dias: 50 mil ativos dão cerca de 2 milhões de linhas (uns 200 MB com índices). Os totais por arma (`weapon_totals`, cerca de 1 KB comprimido) só ficam nos jogadores diários e semanais.
