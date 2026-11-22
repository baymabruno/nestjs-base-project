# Produção

> **Produção está desligada desde 22/11/2026.** Nada deve ser publicado no Cloud Run (`./setup.sh deploy`, `gcloud run deploy`) até decidir voltar. O banco de produção continua em uso: os dados são atualizados pela sua máquina (`./setup.sh import` ou `./setup.sh backfill`, veja [Comandos](COMANDOS.md)).

Cada jogo tem uma API e um site no Cloud Run (Google Cloud, projeto `game-meta`), com as mesmas duas imagens: a variável `GAME` (`dota2` ou `battlefield-6`) diz o jogo de cada serviço. O banco, um só, fica no Supabase. Os valores vêm do `.env.production`, fora do git.

Para economizar, **não há jobs no Cloud Run**: as migrations rodam da sua máquina no deploy, e a coleta roda em outro servidor ([Coleta](#coleta)).

| Jogo | Site | API |
|---|---|---|
| Dota 2 | https://dota-metrics-web-dota2-56065436086.us-east1.run.app | https://dota-metrics-api-dota2-56065436086.us-east1.run.app |
| Battlefield 6 | https://dota-metrics-web-battlefield6-56065436086.us-east1.run.app | https://dota-metrics-api-battlefield6-56065436086.us-east1.run.app |

Os serviços antigos, com os dois jogos juntos, saem com `gcloud run services delete dota-metrics-api` e `gcloud run services delete dota-metrics-web`.

## Publicar

Rode `./setup.sh deploy` na raiz. O que ele faz e o que fazer se falhar estão em [Comandos](COMANDOS.md#setupsh-deploy). Para atualizar só os dados, sem publicar, use `./setup.sh import` ([Comandos](COMANDOS.md#setupsh-import-jogo-período)).

Os passos à mão:

```bash
TAG=$(git rev-parse --short HEAD)
IMAGES=us-east1-docker.pkg.dev/game-meta/dota-metrics
URL=56065436086.us-east1.run.app
SECRETS=DATABASE_URL=DATABASE_URL:latest,DIRECT_URL=DIRECT_URL:latest,JWT_PRIVATE_KEY=JWT_PRIVATE_KEY:latest,INGESTION_TOKEN=INGESTION_TOKEN:latest
ENV=APP_ENVIRONMENT=production,THROTTLE_LIMIT=1000
ENV=$ENV,JWT_PUBLIC_KEY=$(grep '^JWT_PUBLIC_KEY=' .env.production | cut -d= -f2- | tr -d '"')
ENV=$ENV,DATABASE_CA_CERT=$(grep '^DATABASE_CA_CERT=' .env.production | cut -d= -f2- | tr -d '"')

# imagens (as mesmas para os dois jogos)
gcloud builds submit --config docker/cloudbuild.yaml --substitutions _API_IMAGE=$IMAGES/api:$TAG,_WEB_IMAGE=$IMAGES/web:$TAG,_GIT_SHA=$TAG

# migrations, da sua máquina (ou do servidor de coleta), no banco do .env.production
docker compose -f docker-compose.dev.yml run --rm --no-deps api-dota2 sh -c 'set -a; . ./.env.production; set +a; npx prisma migrate deploy'

# Dota 2: API (INGESTION_RUN_ENABLED=false: as rotas de coleta não disparam nada) e site
gcloud run deploy dota-metrics-api-dota2 --image $IMAGES/api:$TAG --command node --args dist/main.js --allow-unauthenticated --max-instances 2 --set-env-vars $ENV,GAME=dota2,SITE_URL=https://dota-metrics-web-dota2-$URL,INGESTION_RUN_ENABLED=false --set-secrets $SECRETS,STRATZ_API_TOKEN=STRATZ_API_TOKEN:latest
gcloud run deploy dota-metrics-web-dota2 --image $IMAGES/web:$TAG --allow-unauthenticated --max-instances 1 --set-env-vars HOSTNAME=0.0.0.0,GAME=dota2,API_URL=https://dota-metrics-api-dota2-$URL --set-secrets INGESTION_TOKEN=INGESTION_TOKEN:latest

# Battlefield 6: o mesmo, sem o token do STRATZ
gcloud run deploy dota-metrics-api-battlefield6 --image $IMAGES/api:$TAG --command node --args dist/main.js --allow-unauthenticated --max-instances 2 --set-env-vars $ENV,GAME=battlefield-6,SITE_URL=https://dota-metrics-web-battlefield6-$URL,INGESTION_RUN_ENABLED=false --set-secrets $SECRETS
gcloud run deploy dota-metrics-web-battlefield6 --image $IMAGES/web:$TAG --allow-unauthenticated --max-instances 1 --set-env-vars HOSTNAME=0.0.0.0,GAME=battlefield-6,API_URL=https://dota-metrics-api-battlefield6-$URL --set-secrets INGESTION_TOKEN=INGESTION_TOKEN:latest
```

O site roda numa instância só porque o cache fica dentro dela.

## Coleta

Por enquanto, a coleta **não roda no Google Cloud**: a API de lá não recebe o `INGESTION_JOB`. Os jobs continuam no projeto e rodam em outro servidor, com uma cópia do projeto e um `.env` com:

- o banco de produção (`DATABASE_URL`, `DIRECT_URL`, `DATABASE_CA_CERT`);
- o mesmo `INGESTION_TOKEN`;
- os dois sites em `SITE_URL`, separados por vírgula: `SITE_URL=https://dota-metrics-web-dota2-56065436086.us-east1.run.app,https://dota-metrics-web-battlefield6-56065436086.us-east1.run.app`.

A cron desse servidor roda o programa de coleta de cada jogo, que faz uma coleta e termina:

```bash
# Dota 2, a cada 15 minutos (INGESTION_MINUTES: o intervalo da cron, a parcela da cota do OpenDota)
INGESTION_GAME=dota2 INGESTION_MINUTES=15 node dist/ingest.js
# Battlefield 6, a cada hora
INGESTION_GAME=battlefield-6 node dist/ingest.js
```

Cada coleta do Battlefield 6 roda até 55 minutos (`BF6_MAX_SECONDS=3300`), verificando 1 perfil por segundo: cerca de 3.200 por coleta e 78 mil por dia, quase toda a cota da GameTools. A conta está em [Battlefield 6](BATTLEFIELD-6.md#8-capacidade-e-operação).

Outras formas de coletar:

- Com o projeto em Docker no servidor: `./setup.sh backfill dota2 prod` e `./setup.sh backfill battlefield-6 prod` ([variáveis](COMANDOS.md#setupsh-backfill-jogo)).
- Da sua máquina, sem servidor de coleta: `./setup.sh import [jogo] [período]` ([Comandos](COMANDOS.md#setupsh-import-jogo-período)).
- **Dota 2 pela rota**, no lugar da cron: `GET /api/v1/dota2/ingestion/run`, com `Authorization: Bearer <INGESTION_TOKEN>`, numa API com `INGESTION_RUN_ENABLED` ligado. Ela responde na hora (`200` iniciou, `202` já havia uma em andamento) e a coleta segue em segundo plano; o resultado sai em `/api/v1/dota2/ingestion/status`. Parâmetros:

  | Parâmetro | Valores | Padrão |
  |---|---|---|
  | `minutes` | 1 a 60: parte da cota do OpenDota que a coleta pode gastar | 15 |
  | `period` | Dias do STRATZ (dados por função) buscados de novo, em horas ou dias: `1h` a `336h`, `1d` a `14d` (horas arredondadas para cima) | `14d` (`STRATZ_DAYS`) |

  Exemplo: `curl -H "Authorization: Bearer <INGESTION_TOKEN>" "https://<api-dota2>/api/v1/dota2/ingestion/run?period=3d"`. Um período inválido responde `400`. Como no `import`, os dias buscados substituem os gravados, os outros ficam, e os dias com mais de 14 dias são apagados. A rota do Battlefield 6 não tem `period`.
- Com o servidor ligado o tempo todo, o worker (`WORKER_ENABLED="true"`) coleta os dois jogos no próprio ritmo, sem cron. Use a cron ou o worker, não os dois.

Uma coleta que encontra a anterior do mesmo jogo ainda rodando termina sem fazer nada. No fim de cada coleta, o servidor limpa o cache dos sites de produção (`SITE_URL`, com o `INGESTION_TOKEN`), que passam a mostrar os números novos na próxima visita.

**Na API do Cloud Run, as rotas de coleta não disparam nada.** Com `INGESTION_RUN_ENABLED=false`, `/api/v1/<jogo>/ingestion/run` responde `404` sem iniciar coleta nem pegar a trava do jogo. Uma chamada por engano não gera custo nem atrapalha o servidor de coleta. As rotas de status (`/api/v1/<jogo>/ingestion/status`), da lista inicial e da limpeza do cache continuam valendo. No servidor de coleta, a chave fica no padrão (`true`).

**Se o job `dota-metrics-ingest` já existir no projeto**, apague-o com `gcloud run jobs delete dota-metrics-ingest`. Publique a API de novo ([Publicar](#publicar)) para ela perder o `INGESTION_JOB` e ganhar o `INGESTION_RUN_ENABLED=false`.

**A rota antiga mudou:** `/api/v1/ingestion/run` passou a ser `/api/v1/dota2/ingestion/run`. Uma cron que ainda chame a antiga recebe `404`.

### Limpar o cache à mão

Se uma coleta rodou sem o `SITE_URL` (da sua máquina, por exemplo), limpe o cache do site de produção pela API do jogo (aqui, o Dota 2). Responde `200` quando o site limpou o cache:

```bash
curl -H "Authorization: Bearer $(grep '^INGESTION_TOKEN=' .env.production | cut -d= -f2- | tr -d '"')" \
  https://dota-metrics-api-dota2-56065436086.us-east1.run.app/api/v1/ingestion/clear-cache
```

### Lista inicial de jogadores do Battlefield 6

A amostra cresce sozinha pelos donos de servidores do Portal, pela varredura de prefixos e pelos jogadores buscados no site. Para acelerar, mande jogadores escolhidos (de leaderboards, streamers, clãs) por ids, nomes exatos (no PC, o nome da conta EA) ou prefixos para a varredura, até 10 mil de cada por chamada:

```bash
curl -X POST -H "Authorization: Bearer <INGESTION_TOKEN>" -H "Content-Type: application/json" \
  -d '{"names": ["JackFrags"], "ids": [{"id": "247598934"}], "prefixes": ["sniper"], "platform": "pc"}' \
  https://dota-metrics-api-battlefield6-56065436086.us-east1.run.app/api/v1/battlefield-6/ingestion/players
```

A resposta diz quantos entraram em cada fila. Os ids vão direto para a fila de atualização. Os nomes são procurados pelas próximas coletas (`BF6_SEED_NAMES_PER_RUN` por coleta), e os não achados aparecem no status.

## Trocar um segredo

Mude o valor no `.env.production`, rode o comando abaixo (aqui, para a `DATABASE_URL`) e publique de novo:

```bash
grep '^DATABASE_URL=' .env.production | cut -d= -f2- | tr -d '"\n' | gcloud secrets versions add DATABASE_URL --data-file -
```

## Logs

https://console.cloud.google.com/run?project=game-meta, no serviço, aba **Registros**. Os logs da coleta ficam no servidor onde ela roda.

## Começar do zero num projeto novo

Crie o projeto em https://console.cloud.google.com/projectcreate, ative o faturamento e rode uma vez (troque `game-meta` pelo ID do projeto, aqui e em [Publicar](#publicar)):

```bash
gcloud auth login
gcloud config set project game-meta
gcloud config set run/region us-east1
gcloud services enable run.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com secretmanager.googleapis.com
gcloud artifacts repositories create dota-metrics --location us-east1 --repository-format docker
for NAME in DATABASE_URL DIRECT_URL JWT_PRIVATE_KEY INGESTION_TOKEN STRATZ_API_TOKEN; do
  grep "^$NAME=" .env.production | cut -d= -f2- | tr -d '"\n' | gcloud secrets create $NAME --data-file -
done
ACCOUNT=$(gcloud projects describe game-meta --format 'value(projectNumber)')-compute@developer.gserviceaccount.com
gcloud projects add-iam-policy-binding game-meta --member serviceAccount:$ACCOUNT --role roles/secretmanager.secretAccessor
gcloud projects add-iam-policy-binding game-meta --member serviceAccount:$ACCOUNT --role roles/run.developer
```

Num projeto novo, os endereços dos sites e das APIs mudam: levam o número do projeto, que aparece no console.
