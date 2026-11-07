# Battlefield 6

Como o site monta o meta das armas: de onde vêm os dados, como os jogadores são descobertos e atualizados, e como as variações viram o ranking.

## 1. O problema

A [GameTools Network](https://api.gametools.network/docs) não tem um "meta global". Ela entrega **o perfil de um jogador por vez**, com os totais de cada arma desde que ele começou a jogar. A EA não tem API pública, e o Tracker.gg não abre a dele.

Daí saem três exigências:

1. **Descobrir jogadores.** Não existe uma lista de quem joga.
2. **Medir o desempenho recente.** O total da conta mistura anos de jogo. O que interessa é a **variação** entre duas verificações: o que o jogador fez nas últimas 24 horas ou 7 dias.
3. **Gastar bem a cota.** É cerca de uma requisição por segundo para o sistema inteiro.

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

Tudo roda dentro de cada coleta, que a cron do servidor de coleta dispara (`INGESTION_GAME=battlefield-6 node dist/ingest.js`, ou a rota `GET /api/v1/battlefield-6/ingestion/run` num servidor que a rode), sem processo sempre ligado. Por enquanto, esse servidor fica fora do Google Cloud (veja [Produção](CLOUD-RUN.md#coleta)). As filas são tabelas do Postgres, sem Redis nem worker permanente. Uma trava (`job_states`, `battlefield-6`) garante uma coleta por vez.

## 3. Modelo de dados

| Tabela | O que guarda |
|---|---|
| `bf6_players` | A amostra e a **fila de atualização**: id da conta EA, plataforma (PC, PSN ou XBOX), nome, `priority_tier`, `next_check_at`, `last_checked_at`, `last_active_at`, `total_kills_snapshot` e `weapon_totals` (os totais de cada arma na última verificação, a base da próxima variação) |
| `bf6_player_weapon_snapshots` | Cada arma cujos totais **mudaram** entre duas verificações: os totais na verificação (`taken_at`) e a variação desde a anterior (`period_start`): kills, headshots, tiros, acertos, tempo equipado e dano |
| `bf6_weapon_meta_summary` | O meta consolidado de cada arma em cada janela (`24h`, `7d`): pick rate, uso, KPM, KPM ajustado, precisão, headshot, se a amostra é suficiente, nota e tier. Reconstruída no fim de cada coleta |
| `bf6_discovery_tasks` | A **fila de descoberta**: prefixos a buscar e nomes a procurar, com tentativas e espera |
| `bf6_rate_limits` | A próxima vaga de requisição de cada API, para todos os processos |
| `bf6_seasons`, `bf6_weapons`, `bf6_weapon_specs` | Temporadas, catálogo de armas e atributos do Sym.gg |

**Por que snapshots esparsos, e não uma foto completa a cada verificação.** Uma foto completa tem umas 40 armas por jogador, e a maioria não muda de um dia para o outro. Guardar só as armas que mudaram, já com a variação calculada, deixa o histórico umas 8 vezes menor. A comparação continua a mesma (seção 6). O histórico é apagado depois de 8 dias e 6 horas (a janela mais longa, a folga e um dia), porque os totais de cada jogador ficam em `weapon_totals`.

## 4. Descoberta (a fila de descoberta)

A descoberta só põe jogadores na fila de atualização (tier `NEW`). As armas vêm na primeira verificação. As fontes:

| Fonte | Como funciona | Rende |
|---|---|---|
| **Donos de servidores** | Cada coleta lê os 100 servidores do Portal online (`/bf6/servers/`) e põe os donos na fila (`BF6_DISCOVER_SERVER_OWNERS`) | Poucos novos por coleta: os donos se repetem |
| **Varredura de prefixos** | Busca nomes no diretório da EA (`/bf2042/player/?name=`: as contas são as mesmas do BF6; a rota do BF6 não responde nada). Começa por ~170 termos comuns de gamertag (`dictionary.ts`). Uma página cheia (10 nomes) abre os 36 termos seguintes (o termo + cada letra e dígito), em largura | Pouco: veja abaixo |
| **Busca do site** | `GET /api/v1/battlefield-6/players/search?name=`: quem é buscado entra na amostra. A busca pelo nome exato já traz o perfil, que é gravado como a primeira verificação | Cresce com o uso do site |
| **Lista inicial** | `POST /api/v1/battlefield-6/ingestion/players`, com o token: ids (direto na fila de atualização), nomes exatos e prefixos (na fila de descoberta). Cada coleta procura até `BF6_SEED_NAMES_PER_RUN` nomes | Quanto a lista tiver |

**O limite real da varredura de prefixos.** A busca de nomes passa pela EA, que limita as buscas de **todos** os usuários da GameTools juntos. Em testes, 2 de 7 buscas passaram, mesmo com 30 segundos entre elas, e cada uma traz no máximo 10 nomes. Termos com menos de 4 letras não trazem nada. Por isso a varredura:

- tem vaga própria, uma busca por minuto (`BF6_SEARCH_INTERVAL_MS`), e corre ao lado das atualizações sem tomar a cota delas;
- não tenta de novo quando a EA recusa: a busca espera 10 minutos (`BF6_SEARCH_COOLDOWN_MS`), e o resto da coleta segue.

Ela rende dezenas de jogadores por hora, não milhares. Para chegar a dezenas de milhares de jogadores, a lista inicial e a busca do site pesam mais. O leaderboard do Tracker.gg não entra automaticamente: ele bloqueia acesso automatizado (Cloudflare), e os nomes de lá podem entrar pela lista inicial.

## 5. Atualização (a fila de atualização)

Cada coleta verifica os jogadores vencidos (`next_check_at` passado), na ordem dos tiers e depois do mais atrasado. Cada verificação é uma requisição, com os totais da conta toda (sem a separação por temporada, que deixa a resposta 4 vezes maior). Ela compara os totais com os da verificação anterior, grava as armas que mudaram e decide a próxima verificação (`refresh-policy.ts`):

| Situação | Tier | Próxima verificação |
|---|---|---|
| Primeira verificação (só a linha de base) | `DAILY` | 24 h |
| Os kills mudaram desde a anterior | `DAILY` | 24 h (`BF6_REFRESH_HOURS`) |
| Sem mudança, ativo há menos de 30 dias | `WEEKLY` | 7 dias |
| Sem mudança há 30 dias ou mais (ou nunca visto ativo em 7 dias) | `MONTHLY` | 30 dias |
| Não encontrado | (mantém) | 1, 2, 4, 8 dias; na 5ª vez seguida, `GONE`, sem novas verificações |
| Erro da API (não do jogador) | (mantém) | 1 hora |

Os intervalos variam ±10% ao acaso, para os jogadores descobertos juntos não vencerem todos ao mesmo tempo. Ao passar para `MONTHLY`, o jogador perde os totais por arma e guarda só o total de kills: a próxima variação dele cobriria um mês, fora das janelas, e isso economiza espaço. Quando ele volta, a primeira verificação refaz a linha de base.

**Uma variação que cobre mais de um dia não entra na janela de 24 horas.** Um jogador semanal que voltou a jogar mostra 7 dias de partidas de uma vez, e não dá para saber quais foram no último dia. Na verificação seguinte, ele já está no diário.

## 6. Controle de vazão e erros

- **Uma requisição por segundo no sistema inteiro** (`GAMETOOLS_REQUEST_INTERVAL_MS`). A vaga é reservada no banco (`bf6_rate_limits`) com um `UPDATE` atômico, então a API (a busca do site) e o job de coleta nunca usam a mesma vaga. O relógio de referência é o do banco.
- **Novas tentativas com espera exponencial**: 2 s, 4 s e 8 s, com até 30% a mais ao acaso, e no máximo 4 tentativas. Valem para 429, 5xx, timeout, conexão caída, corpo vazio e para a resposta 200 que diz "Received a 429 from EA". Num 429, o `Retry-After` é respeitado e a próxima vaga de **todos** os processos é empurrada para frente.
- **Disjuntor**: se o 429 ou a falha continuam depois das tentativas, a coleta para de verificar, e os jogadores ficam vencidos para a próxima.

## 7. O cálculo do meta (a agregação)

No fim de cada coleta, uma query por janela (`src/battlefield6/stats/meta-aggregation.service.ts`) reconstrói `bf6_weapon_meta_summary`:

1. **Variações da janela.** Entram as verificações dentro da janela (`taken_at`) cujo período começou dentro dela, com 6 horas de folga para as verificações diárias atrasadas (`period_start`). Nunca entra nada antes do início da temporada.
2. **Por jogador e arma**, as variações são somadas. Saem os valores impossíveis: mais tempo equipado que a janela, mais acertos que tiros, mais de 6 kills por minuto.
3. **Por arma**: jogadores (pelo menos 3 minutos com ela), kills, tiros, acertos, headshots, tempo e dano.
4. **Métricas**:
   - **pick rate**: jogadores da arma ÷ jogadores ativos na janela;
   - **uso**: tempo da arma ÷ tempo de todas as armas;
   - **KPM**;
   - **KPM ajustado**: como se a arma tivesse mais 5 horas no KPM médio;
   - **precisão**;
   - **headshot**.
5. **Amostra mínima**: a arma só ganha nota com pelo menos `BF6_META_MIN_PLAYERS` jogadores (20) e `BF6_META_MIN_MINUTES` minutos (300) na janela.
6. **Nota**: `ln(uso em %) + 4 × (KPM ajustado ÷ KPM médio − 1)`, esticada entre as armas com nota (a melhor fica com 99 e a pior com 0). O **tier** sai da nota, como no Dota 2: S a partir de 80, A de 61, B de 50, C de 35 e D abaixo.

**É a comparação com o snapshot de 24 h ou 7 dias atrás.** Para um jogador verificado nos momentos t₀ < t₁ < … < tₙ dentro da janela, a soma das variações é (total em t₁ − total em t₀) + (total em t₂ − total em t₁) + … = **total em tₙ − total em t₀**. Os termos do meio se cancelam. É a mesma conta de "snapshot atual menos snapshot do começo da janela", sem guardar uma foto completa a cada verificação. Escrita como comparação explícita, ficaria assim:

```sql
-- o mesmo resultado por jogador e arma, para a janela [inicio, fim]
SELECT s.player_id, s.weapon_id,
       SUM(s.d_kills)   AS kills,    -- = kills(agora) − kills(início da janela)
       SUM(s.d_seconds) AS seconds
FROM bf6_player_weapon_snapshots s
WHERE s.taken_at > :inicio AND s.taken_at <= :fim
  AND s.period_start >= :inicio - interval '6 hours'
GROUP BY s.player_id, s.weapon_id;
```

O peso (4) e as 5 horas de ajuste não foram calibrados com outro site, como no Dota 2. Quando a amostra crescer, vale comparar com os trackers de meta (int.gg, battlefinity.gg) e ajustar `score.ts`.

## 8. Capacidade e operação

A cota é de cerca de **86 mil requisições por dia**. O custo diário da fila de atualização é:

```
requisições por dia ≈ DAILY + WEEKLY ÷ 7 + MONTHLY ÷ 30 + novos
```

Por exemplo, 50 mil ativos + 70 mil semanais + 300 mil mensais = 50.000 + 10.000 + 10.000 = **70 mil por dia**, e sobram uns 10 mil para os novos. A amostra comporta centenas de milhares de jogadores, desde que a maioria fique nos tiers lentos.

Para usar essa cota, a coleta precisa rodar quase o tempo todo. Com a cron disparando **a cada hora** e `BF6_MAX_SECONDS=3300` (55 minutos), cada coleta faz cerca de 3.200 verificações, umas 78 mil por dia. Uma coleta que encontra a anterior ainda rodando termina sem fazer nada. Veja [Produção](CLOUD-RUN.md#coleta).

O andamento fica em `GET /api/v1/battlefield-6/ingestion/status`: as verificações, os ativos, o tamanho de cada tier e as tarefas pendentes da descoberta.

**Espaço no banco.** O histórico guarda umas 5 armas por jogador ativo por dia, durante 8 dias: 50 mil ativos dão cerca de 2 milhões de linhas (uns 200 MB com índices). Os totais por arma (`weapon_totals`, cerca de 1 KB comprimido) só ficam nos jogadores diários e semanais.
