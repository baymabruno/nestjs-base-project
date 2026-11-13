# Comandos

Os três comandos do dia a dia, todos no `setup.sh`, na raiz do projeto:

| Comando | Para quê | Onde age |
|---|---|---|
| `./setup.sh local` | Subir a aplicação na sua máquina | Só local |
| `./setup.sh deploy` | Publicar a API e o site | Produção (Google Cloud e banco) |
| `./setup.sh import [jogo]` | Atualizar os dados de produção | Produção (banco e cache do site) |

`./setup.sh` sem argumentos mostra a ajuda com todos os comandos.

## Antes de começar

| Precisa de | `local` | `deploy` | `import` |
|---|---|---|---|
| Docker ligado | Sim | Sim | Sim |
| `.env` (criado pelo `local` na primeira vez) | Sim | – | – |
| `.env.production` (configuração de produção) | – | Sim | Sim |
| `gcloud` instalado e logado (`gcloud auth login`) | – | Sim | – |

O `.env.production` guarda os segredos de produção e nunca vai para o Git nem para o Cloud Build. Os detalhes estão em [Configuração](CONFIGURACAO.md) e em [Produção](CLOUD-RUN.md).

---

## `./setup.sh local`

Sobe a aplicação inteira na sua máquina, em Docker: o site, a API e o PostgreSQL.

**O que faz:**

1. Se o `.env` não existe (primeira vez), **instala**: confere os requisitos, cria o `.env` com chaves novas, gera a imagem e sobe os containers. É o mesmo que `./setup.sh install`.
2. Se o `.env` já existe, só **sobe** os containers, sem gerar a imagem de novo. É o mesmo que `./setup.sh start`.
3. Espera a API responder no `/health`.
4. Aplica as migrations pendentes no banco do `.env`.
5. Mostra os endereços.

**Endereços:**

| | |
|---|---|
| Site | http://localhost:3002 |
| API | http://localhost:3000 |
| Swagger | http://localhost:3000/doc |
| Postgres | localhost:5432 |

**Depois:**

- `./setup.sh logs` acompanha os logs.
- `./setup.sh stop` para tudo.
- `./setup.sh restart` reinicia os containers.

> **Atenção:** o banco usado é o do `DATABASE_URL` do `.env`. Se ele apontar para o banco de produção, as migrations do passo 4 rodam em produção.

---

## `./setup.sh deploy`

Publica a versão atual da API e do site no Cloud Run. Leva uns 10 minutos.

**O que faz:**

1. Confere o Docker, o `.env.production` e o login do `gcloud`.
2. Usa como marca da versão o commit atual (`git rev-parse --short HEAD`).
3. Se houver mudanças fora de commit, **avisa**. O Cloud Build recebe a pasta como está, então essas mudanças também vão para produção, com a marca do último commit.
4. **Pede confirmação**. Só segue com `s` (ou `y`).
5. Gera as duas imagens (API e site) no **Cloud Build** e as guarda no Artifact Registry.
6. Roda as **migrations daqui** no banco de produção do `.env.production`. Não há job no Cloud Run, para não gerar custo.
7. Publica a **API** (`dota-metrics-api`) com `INGESTION_RUN_ENABLED=false`, para as rotas de coleta não dispararem nada em produção.
8. Publica o **site** (`dota-metrics-web`). A versão nova começa com o cache vazio.

**Ordem importa:** as migrations rodam antes da API nova, que já pode usar as tabelas e colunas novas.

**Se falhar no meio:**

| Parou em | Situação | O que fazer |
|---|---|---|
| Imagens | Nada mudou em produção | Corrija e rode de novo |
| Migrations | As imagens existem; a produção segue na versão anterior | Veja o erro, corrija e rode de novo (as migrations já aplicadas não rodam outra vez) |
| API ou site | O banco já está atualizado; um dos serviços pode estar na versão anterior | Rode de novo; o Cloud Build gera as imagens outra vez |

Os passos, para rodar à mão, estão em [Produção](CLOUD-RUN.md#publicar).

---

## `./setup.sh import [jogo]`

Atualiza os dados de produção a partir da sua máquina, sem servidor de coleta.

| Jogo | Comando |
|---|---|
| Os dois (padrão) | `./setup.sh import` ou `./setup.sh import all` |
| Só Dota 2 | `./setup.sh import dota2` |
| Só Battlefield 6 | `./setup.sh import battlefield-6` |

**O que faz:**

1. Confere o Docker e o `.env.production`.
2. **Pede confirmação**.
3. Roda as **migrations** no banco de produção. Algumas migrations também trazem dados, como as builds recomendadas do Battlefield 6.
4. Compila o programa de coleta (`npm run build`).
5. Roda **uma coleta de cada jogo** escolhido, com as variáveis do `.env.production`. É o mesmo programa que o servidor de coleta roda pela cron (`node dist/ingest.js`).
6. No fim de cada coleta, a própria coleta limpa o **cache do site** de produção (`SITE_URL` do `.env.production`), e o site passa a mostrar os números novos.

**Quanto tempo leva:**

| Jogo | Tempo |
|---|---|
| Dota 2 | 1 a 4 minutos |
| Battlefield 6 | Até 55 minutos (`BF6_MAX_SECONDS`, 3.300 segundos) |

Para uma coleta do Battlefield 6 mais curta, passe o tempo em segundos:

```bash
BF6_MAX_SECONDS=600 ./setup.sh import battlefield-6
```

**Bom saber:**

- Se outra coleta do mesmo jogo estiver rodando (no servidor de coleta, por exemplo), a coleta termina sem fazer nada. Cada jogo tem uma trava no banco.
- A coleta do Battlefield 6 divide a cota da GameTools com o servidor de coleta (1 requisição por segundo no sistema todo). Rodar as duas ao mesmo tempo não acelera nada.
- Se a coleta de um jogo falhar, o comando para e mostra qual jogo falhou. As migrations já aplicadas continuam aplicadas.
- Nada roda sozinho em produção: o `import` é sempre manual.

---

## Outros comandos

| Comando | O que faz |
|---|---|
| `./setup.sh install` | Instala do zero: `.env`, imagem e containers |
| `./setup.sh start` | Sobe os containers sem gerar a imagem |
| `./setup.sh stop` | Para e remove os containers |
| `./setup.sh restart` | Reinicia os containers |
| `./setup.sh logs` | Acompanha os logs |
| `./setup.sh status` | Mostra os containers e os processos |
| `./setup.sh metabase` | Sobe o Metabase com o painel de estatísticas (só em desenvolvimento) |
| `./setup.sh backfill` | Uma coleta no container que está rodando, no banco do `.env` (`GAME=battlefield-6` para o Battlefield 6) |
