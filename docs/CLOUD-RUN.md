# Produção

O site e a API rodam no Cloud Run (Google Cloud, projeto `game-meta`), e o banco fica no Supabase. Os valores vêm do `.env.production`, que fica fora do git.

- Site: https://dota-metrics-web-56065436086.us-east1.run.app
- API: https://dota-metrics-api-56065436086.us-east1.run.app

## Publicar

Na raiz do projeto, cole o bloco inteiro. Leva uns 10 minutos.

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

# banco
gcloud run jobs deploy dota-metrics-migrate --image $IMAGES/api:$TAG --command prisma --args migrate,deploy --max-retries 0 --set-env-vars $ENV --set-secrets $SECRETS
gcloud run jobs execute dota-metrics-migrate --wait

# coleta
gcloud run jobs deploy dota-metrics-ingest --image $IMAGES/api:$TAG --command node --args dist/ingest.js --max-retries 0 --task-timeout 900 --memory 1Gi --set-env-vars $ENV --set-secrets $SECRETS

# API
gcloud run deploy dota-metrics-api --image $IMAGES/api:$TAG --command node --args dist/main.js --allow-unauthenticated --max-instances 2 --set-env-vars $ENV,INGESTION_JOB=projects/game-meta/locations/us-east1/jobs/dota-metrics-ingest --set-secrets $SECRETS

# site
gcloud run deploy dota-metrics-web --image $IMAGES/web:$TAG --allow-unauthenticated --max-instances 1 --set-env-vars HOSTNAME=0.0.0.0,API_URL=https://dota-metrics-api-56065436086.us-east1.run.app --set-secrets INGESTION_TOKEN=INGESTION_TOKEN:latest
```

## Coleta

A coleta só roda quando alguém chama esta rota. Para manter os dados em dia, chame a cada 15 minutos pela sua cron:

```
GET https://dota-metrics-api-56065436086.us-east1.run.app/api/v1/ingestion/run?minutes=15
Authorization: Bearer <INGESTION_TOKEN>
```

Responde `200` quando a coleta começa e `202` quando a anterior ainda está rodando. Ajuste `minutes` ao intervalo da cron (por exemplo, `60` para uma vez por hora).

No fim, a coleta limpa o cache do site, que passa a mostrar as estatísticas novas na próxima visita. Por isso o site roda numa instância só: o cache fica dentro dela.

Depois de atualizar o banco de produção pela sua máquina (`./setup.sh backfill`), limpe o cache do site de produção:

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

https://console.cloud.google.com/run?project=game-meta, no serviço ou job, aba **Registros**.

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
