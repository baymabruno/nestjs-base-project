# Produção

O site e a API rodam no Cloud Run (Google Cloud, projeto `game-meta`), e o banco fica no Supabase. Para economizar, **não há jobs no Cloud Run**: as migrations rodam da sua máquina no deploy (bloco abaixo), e a coleta dos dados roda em outro servidor (veja [Coleta](#coleta)). Os valores vêm do `.env.production`, que fica fora do git.

- Site: https://dota-metrics-web-56065436086.us-east1.run.app
- API: https://dota-metrics-api-56065436086.us-east1.run.app

## Publicar

Na raiz do projeto, rode `./setup.sh deploy`. Leva uns 10 minutos. O comando confere o `gcloud` e o `.env.production`, avisa se há mudanças fora de commit (elas também vão para produção), pede confirmação e roda os passos abaixo. Para atualizar só os dados de produção, sem publicar, use `./setup.sh import` ([Coleta](#coleta)).

Os passos, para rodar à mão se precisar:

```bash
TAG=$(git rev-parse --short HEAD)
IMAGES=us-east1-docker.pkg.dev/game-meta/dota-metrics
SECRETS=DATABASE_URL=DATABASE_URL:latest,DIRECT_URL=DIRECT_URL:latest,JWT_PRIVATE_KEY=JWT_PRIVATE_KEY:latest,INGESTION_TOKEN=INGESTION_TOKEN:latest,STRATZ_API_TOKEN=STRATZ_API_TOKEN:latest
ENV=APP_ENVIRONMENT=production,THROTTLE_LIMIT=1000
ENV=$ENV,JWT_PUBLIC_KEY=$(grep '^JWT_PUBLIC_KEY=' .env.production | cut -d= -f2- | tr -d '"')
ENV=$ENV,DATABASE_CA_CERT=$(grep '^DATABASE_CA_CERT=' .env.production | cut -d= -f2- | tr -d '"')
ENV=$ENV,SITE_URL=https://dota-metrics-web-56065436086.us-east1.run.app

# imagens
gcloud builds submit --config docker/cloudbuild.yaml --substitutions _API_IMAGE=$IMAGES/api:$TAG,_WEB_IMAGE=$IMAGES/web:$TAG,_GIT_SHA=$TAG

# banco: as migrations rodam da sua máquina (ou do servidor de coleta), no
# banco de produção do .env.production; não há job no Cloud Run
docker compose -f docker-compose.dev.yml run --rm --no-deps node sh -c 'set -a; . ./.env.production; set +a; npx prisma migrate deploy'

# API (INGESTION_RUN_ENABLED=false: a chamada das rotas de coleta não dispara nada aqui)
gcloud run deploy dota-metrics-api --image $IMAGES/api:$TAG --command node --args dist/main.js --allow-unauthenticated --max-instances 2 --set-env-vars $ENV,INGESTION_RUN_ENABLED=false --set-secrets $SECRETS

# site
gcloud run deploy dota-metrics-web --image $IMAGES/web:$TAG --allow-unauthenticated --max-instances 1 --set-env-vars HOSTNAME=0.0.0.0,API_URL=https://dota-metrics-api-56065436086.us-east1.run.app --set-secrets INGESTION_TOKEN=INGESTION_TOKEN:latest
```

## Coleta

Por enquanto, a coleta **não roda no Google Cloud**: não há jobs no Cloud Run, e a API de lá não recebe o `INGESTION_JOB`. Os jobs continuam no projeto e rodam em outro servidor, com uma cópia do projeto e um `.env` apontando para o banco de produção (`DATABASE_URL`, `DIRECT_URL`, `DATABASE_CA_CERT`), com o mesmo `INGESTION_TOKEN` e com `SITE_URL=https://dota-metrics-web-56065436086.us-east1.run.app`.

Nesse servidor, a cron roda o programa de coleta de cada jogo, que faz uma coleta e termina:

```bash
# Dota 2, a cada 15 minutos (INGESTION_MINUTES: o intervalo da cron, a parcela da cota do OpenDota)
INGESTION_GAME=dota2 INGESTION_MINUTES=15 node dist/ingest.js
# Battlefield 6, a cada hora (roda até BF6_MAX_SECONDS, 55 minutos)
INGESTION_GAME=battlefield-6 node dist/ingest.js
```

Com o projeto em Docker nesse servidor, o mesmo é `./setup.sh backfill prod` e `GAME=battlefield-6 ./setup.sh backfill prod`. Da sua máquina, `./setup.sh import` roda as migrations e uma coleta de cada jogo no banco do `.env.production`, sem servidor de coleta (`./setup.sh import dota2` ou `./setup.sh import battlefield-6` para um só). Uma coleta que encontra a anterior do mesmo jogo ainda rodando termina sem fazer nada. Se o servidor ficar ligado o tempo todo, o worker (`WORKER_ENABLED="true"`) também serve: ele coleta os dois jogos no próprio ritmo, e aí a cron não é necessária. Use um dos dois.

- **Dota 2:** a cada 15 minutos.
- **Battlefield 6:** a cada hora. Cada coleta roda por até 55 minutos (`BF6_MAX_SECONDS=3300`), verificando 1 perfil por segundo, cerca de 3.200 por coleta e 78 mil por dia: quase toda a cota da GameTools. A conta está em [Battlefield 6](BATTLEFIELD-6.md#8-capacidade-e-operação).

No fim de cada coleta, o servidor limpa o cache do site de produção (`SITE_URL`, com o `INGESTION_TOKEN`), e o site passa a mostrar os números novos.

**Na API do Cloud Run, as rotas de coleta não disparam nada.** Ela é publicada com `INGESTION_RUN_ENABLED=false`, e `/api/v1/<jogo>/ingestion/run` responde `404` sem iniciar coleta nem pegar a trava do jogo. Uma chamada por engano não gera custo nem atrapalha o servidor de coleta. As rotas de status (`/api/v1/<jogo>/ingestion/status`), da lista inicial e da limpeza do cache continuam valendo lá. No servidor de coleta, a chave fica com o padrão (`true`).

**Se o job `dota-metrics-ingest` já existir no projeto**, apague-o com `gcloud run jobs delete dota-metrics-ingest`. Publique a API de novo (bloco acima) para ela perder o `INGESTION_JOB` e ganhar o `INGESTION_RUN_ENABLED=false`.

**A rota antiga mudou:** `/api/v1/ingestion/run` passou a ser `/api/v1/dota2/ingestion/run`. Uma cron que ainda chame a antiga recebe `404`.

### Lista inicial de jogadores do Battlefield 6

A amostra do Battlefield 6 cresce sozinha pelos donos de servidores do Portal, pela varredura de prefixos e pelos jogadores buscados no site. Para acelerar, mande jogadores escolhidos (de leaderboards, streamers, clãs) por ids, nomes exatos (no PC, o nome da conta EA) ou prefixos para a varredura, até 10 mil de cada por chamada:

```bash
curl -X POST -H "Authorization: Bearer <INGESTION_TOKEN>" -H "Content-Type: application/json" \
  -d '{"names": ["JackFrags"], "ids": [{"id": "247598934"}], "prefixes": ["sniper"], "platform": "pc"}' \
  https://dota-metrics-api-56065436086.us-east1.run.app/api/v1/battlefield-6/ingestion/players
```

A resposta diz quantos entraram em cada fila. Os ids vão direto para a fila de atualização. Os nomes são procurados pelas próximas coletas (`BF6_SEED_NAMES_PER_RUN` por coleta), e os nomes não achados aparecem no status.

No fim, a coleta limpa o cache do site, que passa a mostrar as estatísticas novas na próxima visita. Por isso o site roda numa instância só: o cache fica dentro dela.

Se uma coleta rodou sem o `SITE_URL` (pela sua máquina, por exemplo), limpe o cache do site de produção:

```bash
curl -H "Authorization: Bearer $(grep '^INGESTION_TOKEN=' .env.production | cut -d= -f2- | tr -d '"')" \
  https://dota-metrics-api-56065436086.us-east1.run.app/api/v1/ingestion/clear-cache
```

Responde `200` quando o site limpou o cache.

## Trocar um segredo

Mude o valor no `.env.production`, rode o comando abaixo (aqui, para a `DATABASE_URL`) e publique de novo:

```bash
grep '^DATABASE_URL=' .env.production | cut -d= -f2- | tr -d '"\n' | gcloud secrets versions add DATABASE_URL --data-file -
```

## Logs

https://console.cloud.google.com/run?project=game-meta, no serviço, aba **Registros**. Os logs da coleta ficam no servidor onde ela roda.

## Começar do zero num projeto novo

Crie o projeto em https://console.cloud.google.com/projectcreate, ative o faturamento e rode uma vez (troque `game-meta` pelo ID do projeto, aqui e no bloco de publicar):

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

Num projeto novo, os endereços do site e da API mudam: eles levam o número do projeto, que aparece no console.
