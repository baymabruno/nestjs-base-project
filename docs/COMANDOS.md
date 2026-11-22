# Comandos

Todos no `setup.sh`, na raiz. Sem argumentos, ele mostra a ajuda.

| Comando | Para quê | Onde age |
|---|---|---|
| [`./setup.sh local`](#setupsh-local) | Subir a aplicação na sua máquina | Containers locais; migrations no banco do `.env` |
| [`./setup.sh deploy`](#setupsh-deploy) | Publicar a API e o site | Produção (Google Cloud e banco) |
| [`./setup.sh import [jogo] [período]`](#setupsh-import-jogo-período) | Atualizar os dados de produção | Produção (banco e cache do site) |
| [`./setup.sh backfill [jogo] [dev\|prod]`](#setupsh-backfill-jogo) | Rodar uma coleta nos containers | O banco do `.env` |
| [Outros](#outros-comandos) | `install`, `start`, `stop`, `restart`, `logs`, `status`, `metabase`, `rename` | Local |

O `[jogo]` é `all` (padrão: primeiro o Dota 2, depois o Battlefield 6), `dota2` ou `battlefield-6`.

## Antes de começar

| Precisa de | `local` | `deploy` | `import` |
|---|---|---|---|
| Docker ligado | Sim | Sim | Sim |
| `.env` (o `local` cria na primeira vez) | Sim | – | – |
| `.env.production` (segredos de produção; nunca vai para o Git nem para o Cloud Build) | – | Sim | Sim |
| `gcloud` instalado e logado (`gcloud auth login`) | – | Sim | – |

Detalhes em [Configuração](CONFIGURACAO.md) e [Produção](CLOUD-RUN.md).

> **Atenção:** o banco é o do `DATABASE_URL` do `.env`, e **hoje ele aponta para o banco de produção**. O `local` roda as migrations em produção, e o `backfill` atualiza os dados de produção.

---

## `./setup.sh local`

Sobe em Docker o site e a API de cada jogo e o PostgreSQL.

1. Sem `.env` (primeira vez), **instala**: confere os requisitos, cria o `.env` com chaves novas, gera a imagem e sobe os containers (= `./setup.sh install`).
2. Com `.env`, só **sobe** os containers, sem gerar a imagem (= `./setup.sh start`).
3. Espera a API responder no `/health`.
4. Aplica as migrations pendentes no banco do `.env`.
5. Mostra os [endereços](DESENVOLVIMENTO.md#endereços).

---

## `./setup.sh deploy`

Publica a API e o site de cada jogo no Cloud Run. Leva uns 10 minutos.

> **Produção está desligada desde 22/11/2026.** Não rode este comando ([Produção](CLOUD-RUN.md)).

1. Confere o Docker, o `.env.production` e o login do `gcloud`.
2. Marca a versão com o commit atual (`git rev-parse --short HEAD`).
3. **Avisa** se há mudanças fora de commit: o Cloud Build recebe a pasta como está, e elas vão para produção com a marca do último commit.
4. **Pede confirmação**: só segue com `s` (ou `y`).
5. Gera as imagens da API e do site no **Cloud Build** e as guarda no Artifact Registry (as mesmas para os dois jogos).
6. Roda as **migrations daqui** no banco do `.env.production` (sem job no Cloud Run, para não gerar custo). Elas rodam antes da API nova, que já pode usar as tabelas novas.
7. Publica a **API** de cada jogo (`dota-metrics-api-dota2`, `dota-metrics-api-battlefield6`) com `INGESTION_RUN_ENABLED=false` ([Coleta](CLOUD-RUN.md#coleta)).
8. Publica o **site** de cada jogo (`dota-metrics-web-dota2`, `dota-metrics-web-battlefield6`), que começa com o cache vazio.

**Se falhar no meio:**

| Parou em | Situação | O que fazer |
|---|---|---|
| Imagens | Nada mudou em produção | Corrija e rode de novo |
| Migrations | As imagens existem; a produção segue na versão anterior | Corrija e rode de novo (as aplicadas não rodam outra vez) |
| API ou site | O banco já está atualizado; um serviço pode estar na versão anterior | Rode de novo (o Cloud Build gera as imagens outra vez) |

Os passos à mão estão em [Produção](CLOUD-RUN.md#publicar).

---

## `./setup.sh import [jogo] [período]`

Atualiza os dados de produção da sua máquina, sem servidor de coleta. Exemplos: `./setup.sh import`, `./setup.sh import dota2 3d`.

1. Confere o Docker, o `.env.production`, as [variáveis](#variáveis-da-coleta) do terminal e o [período](#período-só-dota-2).
2. Mostra as variáveis recebidas e **pede confirmação**.
3. Roda as **migrations** no banco de produção. Algumas trazem dados, como as builds do Battlefield 6.
4. Compila o programa de coleta (`prisma generate` e `nest build`) no container de cada coleta.
5. Roda **uma coleta de cada jogo** com o `.env.production` e, por cima, as variáveis do terminal. É o programa da cron do servidor de coleta (`node dist/ingest.js`).
6. No fim de cada coleta, limpa o **cache do site de produção do jogo** (`dota-metrics-web-<jogo>`, o mesmo endereço do `deploy`; não usa o `SITE_URL` do `.env.production`).

Nada roda sozinho em produção: o `import` é sempre manual. Com a produção desligada, os sites estão fora do ar: aparece um aviso de "cache não limpo", e os dados são gravados mesmo assim.

### Período (só Dota 2)

Quantos dias completos (UTC) dos dados por função do STRATZ buscar de novo. Serve para refazer só os dias de uma importação que falhou. Vale no `import` e na rota `GET /api/v1/dota2/ingestion/run?period=3d` ([Coleta](CLOUD-RUN.md#coleta)).

| Período | Dias buscados | Exemplo |
|---|---|---|
| Sem período | `STRATZ_DAYS` (padrão 14) | `./setup.sh import dota2` |
| `1d` a `14d` | Os últimos N | `./setup.sh import dota2 3d` |
| `1h` a `336h` | Arredondado para cima em dias (`36h` = 2) | `./setup.sh import dota2 36h` |

- Os dias buscados substituem os gravados; os outros ficam.
- **Toda coleta do Dota 2 apaga os dias com mais de 14 dias** antes do último e os dias incompletos. O dia em andamento nunca entra.
- Inválido (`15d`, `0d`, `3x`): o `import` para antes de qualquer passo; a rota responde `400`.
- Battlefield 6 não busca o passado: `./setup.sh import battlefield-6 3d` para com um aviso, e a rota dele não tem `period`. Em `./setup.sh import 3d`, o período vale só para o Dota 2.
- Itens, rotas e talentos são semanais no STRATZ e não usam o período ([Quando os números mudam](CALCULOS.md#quando-os-números-mudam)).

---

## `./setup.sh backfill [jogo]`

Roda uma coleta no banco do `.env` (hoje, o de produção), no container da API de cada jogo, que precisa estar no ar (`./setup.sh local`). O ambiente vem depois do jogo: `dev` (padrão) ou `prod` (`./setup.sh backfill dota2 prod` usa o `docker-compose.yml`).

1. Confere se o container está rodando: `dota-metrics-dota2` ou `dota-metrics-battlefield6`.
2. Roda nele a coleta (`node dist/ingest.js`, o mesmo programa da rota e do servidor de coleta), com as [variáveis](#variáveis-da-coleta) do terminal.
3. Limpa o cache do site do jogo (http://localhost:3002 no Dota 2, http://localhost:3003 no Battlefield 6).

Não roda migrations: elas rodam quando os containers sobem (`local`, `start` ou `install`). Sem os containers, use o [`import`](#setupsh-import-jogo-período).

---

## Variáveis da coleta

Valem no `import` e no `backfill`. Os valores vêm do `.env.production` (`import`) ou do `.env` (`backfill`); os padrões abaixo valem quando o arquivo não define. Para mudar uma execução, escreva a variável antes do comando, que mostra as que recebeu. Só estas são aceitas, com números ou `true`/`false`; outro valor para o comando antes de qualquer passo.

| Jogo | Variável | Padrão | O que faz |
|---|---|---|---|
| Dota 2 | `INGESTION_MINUTES` | `15` | Minutos até a próxima coleta: a parte da cota diária do OpenDota que esta pode gastar. Maior busca mais partidas agora |
| Dota 2 | `INGESTION_MAX_SECONDS` | `240` | Tempo máximo; ao acabar, para de buscar detalhes e recalcula as estatísticas. A coleta leva de 1 a 4 minutos |
| Dota 2 | `DETAILS_PER_MINUTE` | `30` | Partidas detalhadas por minuto, no máximo |
| Battlefield 6 | `BF6_MAX_SECONDS` | `3300` | Tempo máximo (55 minutos, para a cron de hora em hora) |
| Battlefield 6 | `BF6_PLAYERS_PER_RUN` | `3600` | Perfis verificados, no máximo (cerca de 1 por segundo) |
| Battlefield 6 | `BF6_SEED_NAMES_PER_RUN` | `100` | Nomes da lista inicial procurados |
| Battlefield 6 | `BF6_DICTIONARY_SCAN` | `true` | `false` pula a varredura de prefixos de nomes da EA |
| Battlefield 6 | `BF6_DISCOVER_SERVER_OWNERS` | `true` | `false` não põe na amostra os donos dos servidores do Portal |

```bash
# Dota 2 com mais tempo e mais cota do OpenDota
INGESTION_MAX_SECONDS=600 INGESTION_MINUTES=60 ./setup.sh import dota2

# Battlefield 6 rápido: 10 minutos, sem a varredura de prefixos
BF6_MAX_SECONDS=600 BF6_DICTIONARY_SCAN=false ./setup.sh import battlefield-6

# os dois jogos, o Battlefield 6 com 20 minutos (troque import por backfill para os containers)
BF6_MAX_SECONDS=1200 ./setup.sh import
```

**Bom saber:**

- Uma trava por jogo no banco: se outra coleta do mesmo jogo estiver rodando, esta termina sem fazer nada.
- A cota da GameTools (1 requisição por segundo) é do sistema todo: duas coletas do Battlefield 6 juntas não aceleram ([Controle de vazão](BATTLEFIELD-6.md#6-controle-de-vazão-e-erros)).
- Se a coleta de um jogo falhar, o comando para e diz qual. As migrations aplicadas continuam aplicadas.

---

## Outros comandos

O ambiente é o segundo argumento: `dev` (padrão, `docker-compose.dev.yml`) ou `prod` (`docker-compose.yml`). Ex.: `./setup.sh start dev`.

| Comando | O que faz |
|---|---|
| `./setup.sh install` | Instala do zero: `.env`, imagem e containers |
| `./setup.sh start` | Sobe os containers sem gerar a imagem |
| `./setup.sh stop` | Para e remove os containers |
| `./setup.sh restart` | Reinicia os containers |
| `./setup.sh logs` | Acompanha os logs |
| `./setup.sh status` | Mostra os containers e os processos |
| `./setup.sh metabase` | Sobe o Metabase com o painel de estatísticas (só em desenvolvimento) |
| `./setup.sh rename <novo-nome>` | Renomeia o projeto (pacote, containers, imagens, emissor do JWT...) para começar outro desta base. Os containers precisam estar parados |
