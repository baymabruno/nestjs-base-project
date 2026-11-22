# Comandos

Todos no `setup.sh`, na raiz do projeto. `./setup.sh` sem argumentos mostra a ajuda.

| Comando | Para quê | Onde age |
|---|---|---|
| [`./setup.sh local`](#setupsh-local) | Subir a aplicação na sua máquina | Containers locais; as migrations rodam no banco do `.env` ([Antes de começar](#antes-de-começar)) |
| [`./setup.sh deploy`](#setupsh-deploy) | Publicar a API e o site | Produção (Google Cloud e banco) |
| [`./setup.sh import [jogo] [período]`](#setupsh-import-jogo-período) | Atualizar os dados de produção | Produção (banco e cache do site) |
| [`./setup.sh backfill [jogo] [dev\|prod]`](#setupsh-backfill-jogo) | Rodar uma coleta nos containers | O banco do `.env` |
| [Outros](#outros-comandos) | `install`, `start`, `stop`, `restart`, `logs`, `status`, `metabase`, `rename` | Local |

## Antes de começar

| Precisa de | `local` | `deploy` | `import` |
|---|---|---|---|
| Docker ligado | Sim | Sim | Sim |
| `.env` (criado pelo `local` na primeira vez) | Sim | – | – |
| `.env.production` (configuração de produção) | – | Sim | Sim |
| `gcloud` instalado e logado (`gcloud auth login`) | – | Sim | – |

O `.env.production` guarda os segredos de produção e nunca vai para o Git nem para o Cloud Build. Detalhes em [Configuração](CONFIGURACAO.md) e [Produção](CLOUD-RUN.md).

> **Atenção:** o banco é o do `DATABASE_URL` do `.env`, e **hoje ele aponta para o banco de produção**. Então o `local` roda as migrations em produção, e o `backfill` atualiza os dados de produção.

---

## `./setup.sh local`

Sobe a aplicação inteira em Docker: o site e a API de cada jogo e o PostgreSQL.

1. Sem `.env` (primeira vez), **instala**: confere os requisitos, cria o `.env` com chaves novas, gera a imagem e sobe os containers (o mesmo que `./setup.sh install`).
2. Com `.env`, só **sobe** os containers, sem gerar a imagem (o mesmo que `./setup.sh start`).
3. Espera a API responder no `/health`.
4. Aplica as migrations pendentes no banco do `.env`.
5. Mostra os [endereços](DESENVOLVIMENTO.md#endereços).

Depois: `./setup.sh logs`, `stop` e `restart` ([Outros comandos](#outros-comandos)).

---

## `./setup.sh deploy`

Publica a versão atual da API e do site de cada jogo no Cloud Run. Leva uns 10 minutos.

> **Produção está desligada desde 22/11/2026.** Não rode este comando até decidir voltar a publicar.

1. Confere o Docker, o `.env.production` e o login do `gcloud`.
2. Marca a versão com o commit atual (`git rev-parse --short HEAD`).
3. **Avisa** se há mudanças fora de commit. O Cloud Build recebe a pasta como está: elas também vão para produção, com a marca do último commit.
4. **Pede confirmação**. Só segue com `s` (ou `y`).
5. Gera as duas imagens (API e site) no **Cloud Build** e as guarda no Artifact Registry. Os dois jogos usam as mesmas imagens, com o jogo na variável `GAME`.
6. Roda as **migrations daqui** no banco do `.env.production`. Não há job no Cloud Run, para não gerar custo.
7. Publica a **API** de cada jogo (`dota-metrics-api-dota2`, `dota-metrics-api-battlefield6`) com `INGESTION_RUN_ENABLED=false`: as rotas de coleta não disparam nada em produção ([Coleta](CLOUD-RUN.md#coleta)).
8. Publica o **site** de cada jogo (`dota-metrics-web-dota2`, `dota-metrics-web-battlefield6`). A versão nova começa com o cache vazio.

As migrations rodam antes da API nova, que já pode usar as tabelas e colunas novas.

**Se falhar no meio:**

| Parou em | Situação | O que fazer |
|---|---|---|
| Imagens | Nada mudou em produção | Corrija e rode de novo |
| Migrations | As imagens existem; a produção segue na versão anterior | Corrija o erro e rode de novo (as migrations aplicadas não rodam outra vez) |
| API ou site | O banco já está atualizado; um dos serviços pode estar na versão anterior | Rode de novo; o Cloud Build gera as imagens outra vez |

Os passos à mão estão em [Produção](CLOUD-RUN.md#publicar).

---

## `./setup.sh import [jogo] [período]`

Atualiza os dados de produção a partir da sua máquina, sem servidor de coleta.

| Jogo | Comando |
|---|---|
| Os dois (padrão): primeiro o Dota 2, depois o Battlefield 6 | `./setup.sh import` ou `./setup.sh import all` |
| Só Dota 2 | `./setup.sh import dota2` |
| Só Battlefield 6 | `./setup.sh import battlefield-6` |

**Período (só Dota 2):** quantos dias completos dos dados por função do STRATZ buscar de novo, em horas ou dias. Use quando uma importação falhou, para refazer só os dias afetados.

| Período | Dias buscados | Exemplo |
|---|---|---|
| Sem período (padrão) | Os últimos 14 | `./setup.sh import dota2` |
| Em dias (`1d` a `14d`) | Os últimos N | `./setup.sh import dota2 3d` |
| Em horas (`1h` a `336h`) | Arredondado para cima em dias: `36h` vira 2 | `./setup.sh import dota2 36h` |

- Os dias buscados substituem os gravados; os outros ficam como estavam.
- **Toda importação do Dota 2 apaga os dias com mais de 14 dias** antes do último, e os dias ainda incompletos.
- O dia em andamento nunca entra: os dias são completos, em UTC.
- O período não vale para o Battlefield 6, que não tem como buscar o passado: `./setup.sh import battlefield-6 3d` para com um aviso. Em `./setup.sh import 3d` (os dois jogos), o período vale só para o Dota 2.
- Um período inválido (`15d`, `0d`, `3x`) para o comando antes de qualquer passo.
- A rota de coleta do Dota 2 aceita o mesmo período: `GET /api/v1/dota2/ingestion/run?period=3d` ([Produção](CLOUD-RUN.md#coleta)).
- Itens, rotas e talentos são semanais no STRATZ e não usam o período: a coleta usa a semana mais recente que o STRATZ já calculou.

1. Confere o Docker, o `.env.production` e as [variáveis](#variáveis-da-coleta) passadas no terminal.
2. Mostra as variáveis recebidas e **pede confirmação**.
3. Roda as **migrations** no banco de produção. Algumas também trazem dados, como as builds recomendadas do Battlefield 6.
4. Compila o programa de coleta (`prisma generate` e `nest build`), no container de cada coleta.
5. Roda **uma coleta de cada jogo** escolhido, com o `.env.production` e, por cima, as variáveis do terminal. É o mesmo programa da cron do servidor de coleta (`node dist/ingest.js`).
6. No fim de cada coleta, ela limpa o **cache do site** de produção (`SITE_URL` do `.env.production`), que passa a mostrar os números novos.

Nada roda sozinho em produção: o `import` é sempre manual.

Enquanto a produção está desligada, o `SITE_URL` do `.env.production` aponta para um site fora do ar. No fim de cada coleta aparece um aviso de "cache não limpo": os dados são gravados mesmo assim.

---

## `./setup.sh backfill [jogo]`

Roda uma coleta no banco do `DATABASE_URL` do `.env` (hoje, o de produção). Cada jogo roda no container da API dele, que precisa estar no ar (`./setup.sh local`).

| Jogo | Comando |
|---|---|
| Os dois (padrão): primeiro o Dota 2, depois o Battlefield 6 | `./setup.sh backfill` ou `./setup.sh backfill all` |
| Só Dota 2 | `./setup.sh backfill dota2` |
| Só Battlefield 6 | `./setup.sh backfill battlefield-6` |

O ambiente vem depois do jogo (`dev`, o padrão, ou `prod`): `./setup.sh backfill dota2 prod` roda nos containers do `docker-compose.yml`.

1. Confere se o container da API de cada jogo está rodando: `dota-metrics-dota2` ou `dota-metrics-battlefield6`.
2. Roda a coleta nele (`node dist/ingest.js`), o mesmo programa da rota de coleta e do servidor de coleta. Repassa ao container as [variáveis](#variáveis-da-coleta) do terminal.
3. No fim, limpa o **cache do site do jogo** (http://localhost:3002 no Dota 2, http://localhost:3003 no Battlefield 6).

O `backfill` não roda migrations: elas rodam quando os containers sobem (`local`, `start` ou `install`), no mesmo banco. Sem os containers no ar, use o [`import`](#setupsh-import-jogo-período), que usa o `.env.production` e roda as migrations.

---

## Variáveis da coleta

Valem para o `import` e o `backfill`. Cada coleta usa os valores do `.env.production` (`import`) ou do `.env` (`backfill`). Os padrões abaixo valem quando o arquivo não define a variável. Para mudar uma execução só, escreva a variável antes do comando. O comando mostra as que recebeu. Só estas são aceitas, e só com números ou `true`/`false`: um valor diferente para o comando antes de qualquer passo.

**Dota 2:**

| Variável | Padrão | O que faz |
|---|---|---|
| `INGESTION_MINUTES` | `15` | Minutos até a próxima coleta: a parte da cota diária do OpenDota que esta coleta pode gastar. Maior busca mais partidas agora |
| `INGESTION_MAX_SECONDS` | `240` | Tempo máximo da coleta, em segundos. Ao acabar, ela para de buscar detalhes de partidas e recalcula as estatísticas |
| `DETAILS_PER_MINUTE` | `30` | Partidas detalhadas por minuto, no máximo |

**Battlefield 6:**

| Variável | Padrão | O que faz |
|---|---|---|
| `BF6_MAX_SECONDS` | `3300` | Tempo máximo da coleta, em segundos (55 minutos, para a cron de hora em hora) |
| `BF6_PLAYERS_PER_RUN` | `3600` | Perfis verificados, no máximo (cerca de 1 por segundo) |
| `BF6_SEED_NAMES_PER_RUN` | `100` | Nomes da lista inicial procurados nesta coleta |
| `BF6_DICTIONARY_SCAN` | `true` | `false` pula a varredura de prefixos de nomes da EA |
| `BF6_DISCOVER_SERVER_OWNERS` | `true` | `false` não põe na amostra os donos dos servidores do Portal |

**Tempo:** Dota 2, 1 a 4 minutos (`INGESTION_MAX_SECONDS`). Battlefield 6, até 55 minutos (`BF6_MAX_SECONDS`).

**Exemplos** (troque `import` por `backfill` para rodar nos containers):

```bash
# Dota 2 com mais tempo e uma parte maior da cota do OpenDota
INGESTION_MAX_SECONDS=600 INGESTION_MINUTES=60 ./setup.sh import dota2

# Battlefield 6 rápido: 10 minutos, sem a varredura de prefixos
BF6_MAX_SECONDS=600 BF6_DICTIONARY_SCAN=false ./setup.sh import battlefield-6

# os dois jogos, o Battlefield 6 com 20 minutos
BF6_MAX_SECONDS=1200 ./setup.sh import
```

**Bom saber:**

- Cada jogo tem uma trava no banco: se outra coleta do mesmo jogo estiver rodando (no servidor de coleta, por exemplo), esta termina sem fazer nada.
- A cota da GameTools é de 1 requisição por segundo no sistema todo, dividida com o servidor de coleta. Duas coletas do Battlefield 6 ao mesmo tempo não aceleram nada.
- Se a coleta de um jogo falhar, o comando para e mostra qual foi. As migrations já aplicadas continuam aplicadas.

---

## Outros comandos

O ambiente é o segundo argumento: `dev` (padrão, `docker-compose.dev.yml`) ou `prod` (`docker-compose.yml`). Exemplo: `./setup.sh start dev`.

| Comando | O que faz |
|---|---|
| `./setup.sh install` | Instala do zero: `.env`, imagem e containers |
| `./setup.sh start` | Sobe os containers sem gerar a imagem |
| `./setup.sh stop` | Para e remove os containers |
| `./setup.sh restart` | Reinicia os containers |
| `./setup.sh logs` | Acompanha os logs |
| `./setup.sh status` | Mostra os containers e os processos |
| `./setup.sh metabase` | Sobe o Metabase com o painel de estatísticas (só em desenvolvimento) |
| `./setup.sh rename <novo-nome>` | Renomeia o projeto (pacote, containers, imagens, emissor do JWT...) para começar outro a partir desta base. Os containers precisam estar parados |
