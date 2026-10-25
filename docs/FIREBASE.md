# Produção no Firebase

Guia para subir o ambiente de produção num projeto do Firebase: o site e a API rodam no Cloud Run (os containers do Google, no mesmo projeto), o Firebase Hosting entrega o site no endereço `https://<projeto>.web.app`, e o banco é externo (o Supabase, veja [Banco gerenciado](PRODUCAO.md#antes-do-deploy)). A coleta é iniciada pela rota `GET /api/v1/ingestion/run`, chamada por um agendador, que dispara um job do Cloud Run, já que o Cloud Run não mantém o worker ligado.

```
navegador ──▶ Firebase Hosting ──▶ site (Cloud Run) ──▶ API (Cloud Run) ──▶ Supabase
                                   agendador ──GET /ingestion/run──┘ (dispara o job dota-metrics-ingest)
```

| Peça | Onde | Observação |
|---|---|---|
| Site (Next.js) | Cloud Run `dota-metrics-web` | Imagem `docker/DockerfileWeb`; o Hosting encaminha todas as páginas para ele |
| API (NestJS) | Cloud Run `dota-metrics-api` | Imagem `docker/Dockerfile`, com `node dist/main.js` (sem PM2 e sem o worker) |
| Migrations | Job do Cloud Run `dota-metrics-migrate` | Executado a cada deploy, antes da API, pela `DIRECT_URL` |
| Coleta | Job do Cloud Run `dota-metrics-ingest` | Disparado pela rota `GET /api/v1/ingestion/run`; roda uma rodada (`node dist/ingest.js`) e termina |
| Segredos | Secret Manager | `DATABASE_URL`, `DIRECT_URL`, `JWT_PRIVATE_KEY`, `INGESTION_TOKEN` e `STRATZ_API_TOKEN` |
| Imagens | Artifact Registry `dota-metrics` | Geradas no Cloud Build (amd64), sem precisar do Docker local |

Tudo fica na região `us-east1`, perto do Supabase (`us-east-2`, Ohio) e recomendada pelo Firebase para o Hosting.

## 1. Criar o projeto (no navegador)

1. Em https://console.firebase.google.com, clique em **Adicionar projeto**, dê um nome (por exemplo, `dota-metrics`) e anote o **ID do projeto**, que aparece abaixo do nome (por exemplo, `dota-metrics-1a2b3`). O Google Analytics é opcional.
2. Em **Configurações do projeto > Uso e faturamento > Detalhes e configurações**, mude para o plano **Blaze**. O Cloud Run e o Secret Manager exigem uma conta de faturamento, mesmo dentro da cota gratuita.
3. Crie um alerta de orçamento (o console sugere ao ativar o Blaze, ou em https://console.cloud.google.com/billing > **Orçamentos e alertas**), por exemplo de US$ 5, para ser avisado de qualquer cobrança.

**Custo esperado:** com pouco acesso, o uso deve ficar dentro das cotas gratuitas mensais do Cloud Run, do Cloud Build, do Artifact Registry e do Secret Manager, ou em centavos (as imagens no Artifact Registry podem passar um pouco da cota de armazenamento). Confira os valores atuais em https://cloud.google.com/run/pricing.

## 2. Instalar as ferramentas e entrar na conta

Na sua máquina, instale o Google Cloud CLI e o Firebase CLI:

```bash
brew install --cask google-cloud-sdk
brew install firebase-cli
```

Use o Homebrew também para o Firebase CLI: o instalador `curl -sL https://firebase.tools | bash` baixa um binário só para Intel, que num Mac Apple Silicon falha com `bad CPU type in executable`.

Entre com a mesma conta Google do projeto:

```bash
gcloud auth login
firebase login
```

## 3. Revisar o `.env.production`

O script lê as configurações do `.env.production`, na raiz do projeto (fora do git). Confira:

- `DATABASE_URL`, `DIRECT_URL` e `DATABASE_CA_CERT`: as conexões do Supabase (veja [Configuração](CONFIGURACAO.md));
- `JWT_PRIVATE_KEY` e `JWT_PUBLIC_KEY`: um par exclusivo da produção;
- `INGESTION_TOKEN`: obrigatório, porque a coleta depende da rota;
- `STRATZ_API_TOKEN`: os dados por função, talentos e itens por função;
- `APP_ENVIRONMENT="production"` e `SWAGGER="false"`.

As variáveis do Docker Compose (`POSTGRES_*`, `COMPOSE_PROFILES`, `WORKER_ENABLED`, portas e limites) são ignoradas.

## 4. Publicar

Na raiz do projeto, com o ID do projeto:

```bash
./docker/cloud-run-deploy.sh dota-metrics
```

O script:

1. confere se as traduções do site estão em dia com o português (veja [Traduções](DESENVOLVIMENTO.md#traduções)); se não estiverem, para e indica o comando;
2. ativa as APIs do Cloud Run, Artifact Registry, Cloud Build, Secret Manager e Firebase Hosting (na primeira vez);
3. cria o repositório de imagens e gera as imagens da API e do site no Cloud Build (alguns minutos);
4. guarda os segredos no Secret Manager (uma versão nova só quando o valor muda) e dá acesso a eles aos serviços;
5. aplica as migrations pelo job `dota-metrics-migrate`;
6. publica a API e o site no Cloud Run e o Hosting no Firebase;
7. mostra os endereços do site, da API e da coleta.

Para publicar uma versão nova, rode o mesmo comando. A API e o site começam com zero instâncias (sem custo parado) e sobem no primeiro acesso, o que leva alguns segundos.

## 5. Agendar a coleta

No seu sistema de rotinas, crie uma chamada a cada 15 minutos (o endereço da API aparece no fim do deploy):

```
GET https://dota-metrics-api-<...>.us-east1.run.app/api/v1/ingestion/run?minutes=15
Authorization: Bearer <INGESTION_TOKEN>
```

A rota responde na hora: `200` quando dispara o job do Cloud Run `dota-metrics-ingest`, ou `202` quando a rodada anterior ainda está em andamento (sem disparar outra). O job faz a rodada num container próprio (de 1 a 4 minutos) e termina. Para acompanhar, use `GET .../api/v1/ingestion/status`, com o mesmo cabeçalho, ou a aba **Jobs** do Cloud Run, com o histórico e os logs de cada execução. Veja as respostas possíveis em [Coleta e estatísticas](../README.md#coleta-e-estatísticas) no README.

Na primeira vez, para não esperar a coleta encher o banco, carregue as partidas passadas (as públicas das últimas 24 horas e as profissionais do patch) a partir da sua máquina, com o Docker e o `.env.production`:

```bash
docker compose build node
docker run --rm -v "$PWD/.env.production:/var/www/html/.env:ro" dota-metrics node dist/backfill.js
```

O comando usa a imagem de produção local e lê o `.env.production` montado como `.env`. Ele usa no máximo metade da cota diária do OpenDota e avisa se o período ficou incompleto.

## Operação

- **Logs:** em https://console.cloud.google.com/run, abra o serviço e a aba **Registros**.
- **Variáveis:** altere o `.env.production` e rode o deploy de novo. Uma mudança feita direto no console do Cloud Run é desfeita no próximo deploy.
- **Domínio próprio:** em **Hosting > Adicionar domínio personalizado**, no console do Firebase.
- **Limites:** cada serviço sobe até 2 instâncias (`--max-instances`), o que limita o custo num pico de acesso. A trava da coleta funciona mesmo com várias instâncias da API.
