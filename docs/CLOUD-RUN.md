# Produção no Google Cloud

O site e a API rodam no Cloud Run, e o banco fica no Supabase. A coleta de partidas roda num job do Cloud Run, iniciado pela sua cron.

Rode todos os comandos na raiz do projeto.

## Primeira vez

**1. Projeto.** Crie o projeto em https://console.cloud.google.com/projectcreate e ative o faturamento em https://console.cloud.google.com/billing. Com pouco acesso, o custo fica na cota gratuita ou em centavos.

**2. Ferramenta.** Instale o `gcloud` e entre com a conta dona do projeto. `PROJECT` é o ID do projeto (aparece no console, abaixo do nome):

```bash
brew install --cask google-cloud-sdk
gcloud auth login
PROJECT=game-meta
gcloud config set project $PROJECT
gcloud config set run/region us-east1
```

**3. Serviços do Google.**

```bash
gcloud services enable run.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com secretmanager.googleapis.com
gcloud artifacts repositories create dota-metrics --location us-east1 --repository-format docker
```

**4. Segredos.** Os valores vêm do `.env.production` (fora do git). São 5, dentro da cota grátis do Secret Manager (6 versões):

```bash
for NAME in DATABASE_URL DIRECT_URL JWT_PRIVATE_KEY INGESTION_TOKEN STRATZ_API_TOKEN; do
  grep "^$NAME=" .env.production | cut -d= -f2- | tr -d '"\n' | gcloud secrets create $NAME --data-file -
done
```

**5. Permissões.** Os serviços leem os segredos, e a API inicia o job de coleta:

```bash
ACCOUNT=$(gcloud projects describe $PROJECT --format 'value(projectNumber)')-compute@developer.gserviceaccount.com
gcloud projects add-iam-policy-binding $PROJECT --member serviceAccount:$ACCOUNT --role roles/secretmanager.secretAccessor
gcloud projects add-iam-policy-binding $PROJECT --member serviceAccount:$ACCOUNT --role roles/run.developer
```

## Publicar uma versão

Faça isto toda vez, inclusive na primeira.

**1. Variáveis do terminal:**

```bash
PROJECT=game-meta
NUMBER=$(gcloud projects describe $PROJECT --format 'value(projectNumber)')
TAG=$(git rev-parse --short HEAD)
IMAGES=us-east1-docker.pkg.dev/$PROJECT/dota-metrics
SECRETS=DATABASE_URL=DATABASE_URL:latest,DIRECT_URL=DIRECT_URL:latest,JWT_PRIVATE_KEY=JWT_PRIVATE_KEY:latest,INGESTION_TOKEN=INGESTION_TOKEN:latest,STRATZ_API_TOKEN=STRATZ_API_TOKEN:latest
ENV=APP_ENVIRONMENT=production,THROTTLE_LIMIT=1000
ENV=$ENV,JWT_PUBLIC_KEY=$(grep '^JWT_PUBLIC_KEY=' .env.production | cut -d= -f2- | tr -d '"')
ENV=$ENV,DATABASE_CA_CERT=$(grep '^DATABASE_CA_CERT=' .env.production | cut -d= -f2- | tr -d '"')
```

A chave pública do JWT e o certificado do banco não são secretos, então vão como variáveis comuns.

**2. Imagens** (alguns minutos):

```bash
gcloud builds submit --config docker/cloudbuild.yaml --substitutions _API_IMAGE=$IMAGES/api:$TAG,_WEB_IMAGE=$IMAGES/web:$TAG,_GIT_SHA=$TAG
```

**3. Migrations do banco:**

```bash
gcloud run jobs deploy dota-metrics-migrate --image $IMAGES/api:$TAG --command prisma --args migrate,deploy --max-retries 0 --set-env-vars $ENV --set-secrets $SECRETS
gcloud run jobs execute dota-metrics-migrate --wait
```

**4. Job de coleta:**

```bash
gcloud run jobs deploy dota-metrics-ingest --image $IMAGES/api:$TAG --command node --args dist/ingest.js --max-retries 0 --task-timeout 900 --memory 1Gi --set-env-vars $ENV --set-secrets $SECRETS
```

**5. API:**

```bash
gcloud run deploy dota-metrics-api --image $IMAGES/api:$TAG --command node --args dist/main.js --allow-unauthenticated --max-instances 2 --set-env-vars $ENV,INGESTION_JOB=projects/$PROJECT/locations/us-east1/jobs/dota-metrics-ingest --set-secrets $SECRETS
```

**6. Site:**

```bash
gcloud run deploy dota-metrics-web --image $IMAGES/web:$TAG --allow-unauthenticated --max-instances 2 --set-env-vars HOSTNAME=0.0.0.0,API_URL=https://dota-metrics-api-$NUMBER.us-east1.run.app
```

Pronto. O site fica em `https://dota-metrics-web-<NUMBER>.us-east1.run.app`, e a API em `https://dota-metrics-api-<NUMBER>.us-east1.run.app`.

## Coleta

Na sua cron, chame a cada 15 minutos:

```
GET https://dota-metrics-api-<NUMBER>.us-east1.run.app/api/v1/ingestion/run?minutes=15
Authorization: Bearer <INGESTION_TOKEN>
```

A resposta é `200` quando a coleta começa e `202` quando a anterior ainda está rodando. Para ver a última coleta, use `/api/v1/ingestion/status`, com o mesmo cabeçalho.

## Dia a dia

- **Logs:** https://console.cloud.google.com/run, no serviço ou job, aba **Registros**.
- **Trocar um segredo:** mude o `.env.production` e rode o comando abaixo, depois publique de novo.

  ```bash
  grep "^DATABASE_URL=" .env.production | cut -d= -f2- | tr -d '"\n' | gcloud secrets versions add DATABASE_URL --data-file -
  ```

- **Domínio próprio:** em https://console.cloud.google.com/run/domains, aponte o domínio para o `dota-metrics-web`.
