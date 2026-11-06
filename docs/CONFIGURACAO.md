# Configuração

Referência de todas as variáveis de ambiente do Dota Metrics. Elas ficam no `.env`, criado a partir do `.env.example` pelo `./setup.sh install`, que também gera as chaves do JWT e a senha do banco. Os comentários do `.env.example` resumem cada variável.

Para a instalação e a operação de cada ambiente, veja os guias de [desenvolvimento](DESENVOLVIMENTO.md) e de [produção](PRODUCAO.md).

## Quem lê cada variável

| Leitor | Quando | Variáveis |
|---|---|---|
| Aplicação (API, worker e backfill) | Ao iniciar cada processo | A maioria. São validadas em `src/config/env.validation.ts`: com um valor inválido ou faltando, o processo não sobe e o log mostra qual variável está errada |
| Docker Compose | Ao criar os containers | Portas, limites de recursos, credenciais do PostgreSQL e o site |
| PM2 | Ao iniciar o container | `PM2_INSTANCES` |
| `setup.sh` | Ao executar os comandos | Lê e gera as credenciais (chaves do JWT, senhas do banco e do Metabase) |

### Aplicando uma alteração

| Ambiente | Variáveis da aplicação e do PM2 | Variáveis do Docker Compose |
|---|---|---|
| Desenvolvimento | `./setup.sh restart dev`. A aplicação lê o `.env` da pasta do projeto a cada início | `./setup.sh start dev`, que recria os containers alterados |
| Produção | `./setup.sh start prod`. O container recebe o `.env` só quando é criado, então o `restart` não aplica a mudança | `./setup.sh start prod` |

Para as variáveis do worker, em desenvolvimento, basta reiniciar o worker:

```bash
docker exec dota-metrics pm2 restart worker
```

## Aplicação

| Variável | Padrão | Descrição |
|---|---|---|
| `APP_ENVIRONMENT` | `develop` | Nome do ambiente. `production` ativa os logs em JSON e desativa os usuários de demonstração; qualquer outro valor (`develop`, `staging`...) os mantém. O `./setup.sh install prod` grava `production` |
| `PORT` | `3000` | Porta HTTP da API, dentro do container e na máquina. Também é a porta do health check do container de produção |
| `SWAGGER` | `false` | `true` publica a documentação da API em `/doc` e a especificação OpenAPI em `/doc-json`. O `.env.example` traz `true` para o desenvolvimento; em produção, mantenha `false` |
| `LOG_LEVEL` | `log` | Nível mínimo dos logs: `verbose`, `debug`, `log`, `warn`, `error` ou `fatal`. Cada nível inclui os mais graves. O `.env.example` traz `debug` para o desenvolvimento; `debug` e `verbose` geram muito volume em produção |
| `CORS_ORIGINS` | vazio | Origens que podem chamar a API pelo navegador (CORS), separadas por vírgula, por exemplo `https://app.example.com,https://admin.example.com`. Vazio permite qualquer origem |
| `TRUST_PROXY` | `false` | Proxies reversos autorizados a informar o IP do cliente (`X-Forwarded-For`): `false` (nenhum), `true` (qualquer um), o número de proxies na frente da aplicação (por exemplo `1` atrás de um nginx ou load balancer) ou uma lista de endereços e sub-redes. Sem ele, atrás de um proxy, todas as requisições parecem vir do proxy e dividem o mesmo limite. Só ative com um proxy de fato, porque o cabeçalho pode ser forjado por quem acessa a aplicação diretamente |
| `THROTTLE_TTL` | `60000` | Janela do limite de requisições por IP, em milissegundos |
| `THROTTLE_LIMIT` | `100` | Requisições permitidas por IP dentro da janela. O login tem um limite próprio, de 5 por minuto. Com mais de um processo no PM2, cada um conta separadamente, então o limite efetivo é multiplicado pelo número de processos |

## Site

| Variável | Padrão | Descrição |
|---|---|---|
| `WEB_PORT` | `3002` | Porta do site na máquina. O site chama a API pela rede do Docker Compose, então não precisa do endereço dela |
| `WEB_CPU_LIMIT` | `1` | Produção: limite de CPU do container do site |
| `WEB_MEMORY_LIMIT` | `512m` | Produção: limite de memória do container do site |

O endereço da API usado pelo site (`API_URL`) é definido nos arquivos do Docker Compose (`http://node:<PORT>`) e lido em tempo de execução, então a mesma imagem serve para qualquer ambiente.

## Processos e containers

| Variável | Padrão | Descrição |
|---|---|---|
| `DEBUG_PORT` | `9229` | Desenvolvimento: porta do debugger do Node.js na máquina |
| `PM2_INSTANCES` | `1` | Produção: número de processos da API no cluster do PM2, um número ou `max` (um por núcleo de CPU). O worker sempre roda em um único processo |
| `CPU_LIMIT` | `1` | Produção: limite de CPU do container da aplicação |
| `MEMORY_LIMIT` | `1g` | Produção: limite de memória do container da aplicação. Cada processo do PM2 é reiniciado ao passar de 512MB |

## Autenticação (JWT RS256)

| Variável | Padrão | Descrição |
|---|---|---|
| `JWT_PRIVATE_KEY` | obrigatória na API (o worker e o backfill não usam) | Chave privada RSA (no mínimo 2048 bits), em PEM codificado em base64 numa única linha. Assina os tokens. O `setup.sh` gera o par; para gerar manualmente, veja o [guia de produção](PRODUCAO.md#antes-do-deploy) |
| `JWT_PUBLIC_KEY` | obrigatória na API (o worker e o backfill não usam) | Chave pública do mesmo par, no mesmo formato. Valida os tokens e é publicada em `/.well-known/jwks.json` para outros serviços. A aplicação não sobe se ela não corresponder à chave privada. Trocar o par invalida todos os tokens emitidos |
| `JWT_ISSUER` | `dota-metrics` | Emissor (`iss`) gravado nos tokens e exigido na validação. Trocar invalida os tokens emitidos |
| `JWT_AUDIENCE` | `dota-metrics` | Público (`aud`) gravado nos tokens e exigido na validação. Trocar invalida os tokens emitidos |
| `JWT_EXPIRES_IN` | `900` | Validade do access token, em segundos (15 minutos). Mantenha curta: o cliente renova a sessão com o refresh token |
| `JWT_REFRESH_EXPIRES_IN` | `604800` | Validade do refresh token, em segundos (7 dias) |

## Observabilidade

| Variável | Padrão | Descrição |
|---|---|---|
| `OBSERVE_APP_KEY` | vazio | Chave do [@nestjs/observe](https://observe.nestjs.com), que envia traces, erros e logs. A observabilidade só é ativada com a chave e o segredo preenchidos; enquanto estiverem vazios, nenhum dado sai da aplicação |
| `OBSERVE_APP_SECRET` | vazio | Segredo do @nestjs/observe |
| `OBSERVE_SERVICE_ID` | `dota-metrics` | Nome deste serviço no painel do @nestjs/observe |

## API do OpenDota

Sem chave de API, o OpenDota permite 60 requisições por minuto e 3.000 por dia, contadas por IP e divididas entre o worker e o backfill. Veja [Coleta e estatísticas](../README.md#coleta-e-estatísticas) no README.

| Variável | Padrão | Descrição |
|---|---|---|
| `OPENDOTA_API_URL` | `https://api.opendota.com/api` | Endereço da API |
| `OPENDOTA_API_KEY` | vazio | Chave de API (plano pago do OpenDota), com limites maiores. Opcional |
| `OPENDOTA_REQUEST_INTERVAL_MS` | `1100` | Intervalo mínimo entre duas requisições do mesmo processo, em milissegundos; `1100` fica um pouco abaixo de 60 por minuto. Além disso, o cliente espera um minuto quando a API informa 10 requisições ou menos restantes no minuto, ou recusa uma requisição (429) |
| `OPENDOTA_DAILY_RESERVE` | `150` | Requisições do dia guardadas para as listas de partidas. A busca de detalhes para quando as requisições restantes chegam a esse valor, e o backfill usa no máximo metade do que sobra acima dele |

## Coleta pela API (sem o worker)

| Variável | Padrão | Descrição |
|---|---|---|
| `INGESTION_TOKEN` | vazio | Segredo das rotas `GET /api/v1/ingestion/run` e `/status`, que iniciam uma rodada da coleta para um agendador externo e mostram a última (veja "Coleta pela API" em [Coleta e estatísticas](../README.md#coleta-e-estatísticas) no README). Com pelo menos 32 caracteres, por exemplo `openssl rand -hex 32`. Vazio, a rota fica desligada e responde 404. É um segredo: fica só no `.env` e no agendador |
| `INGESTION_MAX_SECONDS` | `240` | Tempo máximo de cada rodada, de `30` a `3600` segundos: ao atingi-lo, a busca de detalhes para e a rodada termina com o recálculo das estatísticas. Mantenha abaixo do tempo limite da requisição no agendador e na hospedagem |
| `INGESTION_JOB` | vazio | Job do Cloud Run que roda a rodada iniciada pela rota, no formato `projects/<projeto>/locations/<região>/jobs/<job>`. No Cloud Run, vai na API (veja [Produção no Google Cloud](CLOUD-RUN.md)). Vazio, a API roda a rodada no próprio processo, em segundo plano (Docker Compose) |
| `WORKER_ENABLED` | `true` | Só em produção: `"false"` não sobe o processo do worker no PM2, e a coleta fica com a rota `GET /api/v1/ingestion/run`, chamada pelo agendador. Use um ou outro, não os dois |

## API do STRATZ

Fonte dos heróis por função (posições 1 a 5) da página de meta. Veja [Coleta e estatísticas](../README.md#coleta-e-estatísticas) no README.

| Variável | Padrão | Descrição |
|---|---|---|
| `STRATZ_API_URL` | `https://api.stratz.com/graphql` | Endereço da API GraphQL |
| `STRATZ_API_TOKEN` | vazio | Token da API, gratuito em https://stratz.com/api (login pela Steam). Sem ele, os dados por função não são coletados e a página de meta os mostra como indisponíveis. É um segredo: fica só no `.env` |
| `STRATZ_INTERVAL_HOURS` | `6` | Horas entre as consultas. Cada consulta faz algumas dezenas de requisições (até 50 combinações de herói e posição por requisição): os heróis por função do último dia completo, os talentos e os itens por função da última semana e os nomes das habilidades |

## Coleta de partidas (worker)

| Variável | Padrão | Descrição |
|---|---|---|
| `PUBLIC_WINDOW_HOURS` | `24` | Horas de partidas públicas nas estatísticas, de `1` a `168`. As mais antigas são apagadas a cada hora (e quando o worker sobe), deixando o banco só com o que é usado. As profissionais, bem menos numerosas, contam no patch atual inteiro, e as de patches anteriores são apagadas. Também é o período das públicas no `./setup.sh backfill` |
| `PRO_MATCHES_INTERVAL_MINUTES` | `15` | Minutos entre as consultas das partidas profissionais mais recentes. Cada consulta custa uma requisição e traz até 100 partidas |
| `PUBLIC_MATCHES_INTERVAL_MINUTES` | `5` | Minutos entre as consultas das partidas públicas mais recentes. Cada consulta custa uma requisição e traz até 100 partidas; com `5`, são 288 requisições por dia |
| `PUBLIC_MIN_RANK_TIER` | `70` | Rank médio mínimo das partidas públicas, de `10` a `80`. A dezena é a medalha (1 Herald, 2 Guardian, 3 Crusader, 4 Archon, 5 Legend, 6 Ancient, 7 Divine, 8 Immortal) e a unidade, as estrelas. Valores menores trazem mais partidas, mas menos representativas do meta de alto nível. Vale também para o backfill |
| `DETAILS_PER_MINUTE` | `30` | Máximo de detalhes de partidas (itens e ordem de compra) buscados por minuto, uma requisição cada. O worker distribui a cota do dia até a meia-noite (UTC) e nunca passa desse valor |
| `STATS_INTERVAL_MINUTES` | `15` | Minutos entre os recálculos das estatísticas do patch atual, as que a API e o Metabase mostram |

## Banco de dados (PostgreSQL)

| Variável | Padrão | Descrição |
|---|---|---|
| `COMPOSE_PROFILES` | `local-db` | Só em produção: `"local-db"` sobe o container do PostgreSQL do `docker-compose.yml` (o `setup.sh` preenche ao usar o banco local). Vazio, não há banco local, e a `DATABASE_URL` aponta para um banco externo, como o Supabase. O Docker Compose lê essa variável do `.env` |
| `POSTGRES_USER` | `dota` | Usuário do container do PostgreSQL, com acesso total ao banco. É usado pela aplicação e pelo Metabase para guardar os próprios dados |
| `POSTGRES_PASSWORD` | gerada | Senha do usuário. O `setup.sh` gera uma senha aleatória ao criar o `.env` |
| `POSTGRES_DB` | `dota_metrics` | Nome do banco da aplicação. Os testes usam bancos próprios, com este nome mais o projeto de testes (por exemplo `dota_metrics_e2e`) |
| `DATABASE_URL` | gerada | Conexão usada pela aplicação e pelo Prisma: `postgresql://usuario:senha@postgres:5432/banco`, com o mesmo usuário, senha e banco acima (`postgres` é o serviço do Docker Compose). Gerada pelo `setup.sh` |
| `DIRECT_URL` | vazio | Conexão usada só pelas migrations, quando a `DATABASE_URL` passa por um pooler em modo de transação, que não as suporta. No Supabase, a `DATABASE_URL` é o **Transaction pooler** (porta `6543`, com `?pgbouncer=true`) e a `DIRECT_URL` é o **Session pooler** (porta `5432`, com `?sslmode=require`). Vazia, as migrations usam a `DATABASE_URL` |
| `DATABASE_CA_CERT` | vazio | Certificado (PEM, em base64 numa única linha) da autoridade que assina o certificado do banco. Preenchido, a aplicação só se conecta por TLS, verificando o servidor com ele. No Supabase, é o certificado raiz em **Database > Settings > SSL Configuration**; converta com `openssl base64 -A -in prod-ca-2021.crt`. Não é um segredo |
| `POSTGRES_PORT` | `5432` | Desenvolvimento: porta do PostgreSQL na máquina, para clientes de banco como DBeaver ou psql. Em produção, o banco não fica exposto |
| `POSTGRES_CPU_LIMIT` | `1` | Produção: limite de CPU do container do PostgreSQL |
| `POSTGRES_MEMORY_LIMIT` | `1g` | Produção: limite de memória do container do PostgreSQL |

> **As credenciais valem a partir da criação do banco.** O PostgreSQL é criado com `POSTGRES_USER`, `POSTGRES_PASSWORD` e `POSTGRES_DB` na primeira vez que sobe, e os dados ficam no volume `postgres-data`. Alterar essas variáveis depois não muda o usuário existente: para trocar a senha, execute `ALTER USER` no banco e atualize `POSTGRES_PASSWORD` e `DATABASE_URL` juntas.

## Metabase (desenvolvimento)

Usadas pelo `./setup.sh metabase`. Veja [Metabase](DESENVOLVIMENTO.md#metabase) no guia de desenvolvimento.

| Variável | Padrão | Descrição |
|---|---|---|
| `METABASE_PORT` | `3001` | Porta do Metabase na máquina |
| `METABASE_ADMIN_EMAIL` | gerado | E-mail do administrador do Metabase, criado na primeira execução (`admin@dota-metrics.local`) |
| `METABASE_ADMIN_PASSWORD` | gerada | Senha do administrador. Nas execuções seguintes, o comando entra no Metabase com esse e-mail e essa senha; para trocar a senha, altere no Metabase e aqui |
| `METABASE_READER_PASSWORD` | gerada | Senha do `metabase_reader`, o usuário somente leitura que o Metabase usa para consultar o banco. Ao executar o comando de novo, um valor novo é aplicado ao usuário e à conexão do Metabase |

## Variáveis definidas fora do `.env`

Não precisam ser configuradas: as imagens e o PM2 as definem.

| Variável | Onde | Descrição |
|---|---|---|
| `NODE_ENV` | `docker/Dockerfile` e `ecosystem.config.cjs` | `production` na imagem de produção |
| `TZ` | Dockerfiles e ecosystems do PM2 | Fuso horário `America/Sao_Paulo`, usado nos logs e nos horários das tarefas diárias |
| `OBSERVE_SERVICE_VERSION` | `docker/Dockerfile` | Commit da imagem, informado como versão ao @nestjs/observe |
| `PRISMA_HIDE_UPDATE_MESSAGE` | Dockerfiles | Esconde o aviso de atualização do Prisma |
