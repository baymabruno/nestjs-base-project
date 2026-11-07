# Changelog

As mudanças de cada versão do Dota Metrics. O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/), e as versões seguem o [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [Não lançado]

### Adicionado

- Contestação (escolhido ou banido) na página de meta, como prioridade no draft, e a nota passa a usar a contestação no lugar da pick rate, como a nota do Dota2ProTracker. Os banimentos vêm do draft dos detalhes de cada partida (`picks_bans`), guardados em `matches.bans`, com as tabelas `hero_ban_stats` e `ban_sample_stats`.
- Ao fim de cada coleta (worker, rota, job do Cloud Run e `./setup.sh backfill`), depois de recalcular as estatísticas, a API limpa o cache do site (`POST <SITE_URL>/api/revalidate`, com o `INGESTION_TOKEN`), e a próxima visita já mostra os dados novos. No Cloud Run, o site não conseguia renovar o cache sozinho, porque a renovação em segundo plano é cortada depois da resposta. Nova variável `SITE_URL`; o site roda numa instância só, onde fica o cache. A rota `GET /api/v1/ingestion/clear-cache`, com o mesmo token, limpa o cache do site sem rodar uma coleta, por exemplo depois de atualizar o banco de produção pela sua máquina.

### Alterado

- O `./setup.sh backfill` passa a rodar uma coleta igual à da rota `GET /api/v1/ingestion/run` (`node dist/ingest.js`, o mesmo programa do job do Cloud Run): limpa as partidas fora do período, busca as novas, os dados do STRATZ e os detalhes e recalcula as estatísticas, no banco do `.env`. Sai o backfill antigo (`src/backfill.ts`, `BackfillService` e `npm run backfill`), que buscava as partidas do período para trás.
- O ambiente de desenvolvimento respeita o `WORKER_ENABLED`: com `"false"`, sobe só a API, sem o worker (por exemplo, apontando para o banco de produção).
- Documentação mais curta: o README passa a explicar só o Dota Metrics (saem as seções herdadas do projeto base, como JWT, validação e rastreamento), os guias de desenvolvimento, configuração e produção ficam só com o essencial, e sai o `docs/PRODUCAO.md` (servidor próprio com Docker Compose e PM2), já que a produção é o Cloud Run.
- A produção fica só no Google Cloud: sai o Firebase Hosting (`firebase.json` e `.firebaserc`), e o site passa a ser aberto direto pelo endereço do Cloud Run. Sai também o `docker/cloud-run-deploy.sh`: o guia `docs/CLOUD-RUN.md`, mais curto, traz os comandos do `gcloud` para cada passo, e os segredos passam a ter o nome da variável (por exemplo, `DATABASE_URL`). A chave pública do JWT e o certificado do banco, que não são secretos, saem do Secret Manager e viram variáveis comuns: ficam 5 segredos, dentro da cota grátis.
- Os heróis por função mostram sempre todos os heróis, sem o mínimo de 100 partidas na função; a nota e a posição na faixa de funções da página do herói passam a comparar todos os heróis da função.
- A nota vai de 0 a 99: o melhor herói, que teria 100, aparece como 99, e a nota sempre tem 2 dígitos, sem quebrar o layout.
- Na tabela de heróis, a nota e o tier ficam numa tag colada antes da foto do herói, com a altura da imagem, a cor do tier e a mesma largura para todas as notas, no lugar da coluna Nota.
- As colunas da tabela de heróis têm largura fixa, no computador e no telefone: ordenar ou trocar de página não muda mais o tamanho delas, e a seta da ordenação fica ao lado do título, sem ocupar largura.
- A rota de coleta também inicia a rodada com o método `HEAD`, usado por alguns agendadores: antes, o `HEAD` respondia 204 sem fazer nada, e a coleta não acontecia.
- A rota de coleta passa a ser `GET /api/v1/ingestion/run`: ela responde na hora (`200` quando inicia a rodada, `202` quando a anterior ainda está em andamento, sem iniciar outra) e a rodada segue em segundo plano, no próprio processo (Docker Compose) ou no job do Cloud Run `dota-metrics-ingest` (`INGESTION_JOB`, `src/ingest.ts`). A rota `GET /api/v1/ingestion/status` mostra a última rodada (`job_states.last_result`), e um `token=` enviado por engano na URL fica escondido nos logs.
- O site mostra só as partidas públicas (as profissionais terão uma página própria) e abre com todos os ranks (Immortal é o mais próximo da aba "Pubs 7000+ MMR" do Dota2ProTracker). O único filtro é o de rank, com as medalhas de Divine e Immortal; saem os filtros de partidas e de amostra mínima.
- A tabela de heróis da página de meta tem paginação de 15 em 15 heróis, compacta no telefone (primeira, última e as páginas vizinhas), e uma busca pelo nome do herói, com o filtro de rank ao lado. No telefone, a tabela mostra só a imagem de cada herói (o nome fica para leitores de tela e como dica do link). A barra de páginas tem sempre 7 posições, para os botões não mudarem de lugar, e no telefone usa só as setas.
- Em desenvolvimento, o site pode ser aberto pelo IP da máquina na rede local (por exemplo, pelo telefone): os endereços de rede local entram em `allowedDevOrigins`, e o JavaScript da página deixa de ser bloqueado.
- Nas partidas coletadas, "Immortal" passa a ser o rank médio 75 ou mais: o OpenDota limita a média a 75, e o filtro Immortal não encontrava nenhuma partida pública.

## [0.1.0] - 2026-10-25

Primeira versão em produção: o site no Firebase Hosting (https://dota-metrics.web.app), a API e o site no Cloud Run, o banco no Supabase e a coleta pela rota `POST /api/v1/ingestion/run`, chamada por um agendador.

### Adicionado

- O health check espera até 3 segundos pelo banco, já que um banco remoto (como o Supabase) pode passar de 1 segundo.
- Produção no Firebase: `docker/cloud-run-deploy.sh` gera as imagens no Cloud Build, guarda os segredos no Secret Manager, aplica as migrations num job e publica a API e o site no Cloud Run, com o Firebase Hosting na frente (`firebase.json`); guia em `docs/FIREBASE.md`. O site ganha um `robots.txt`, que também mantém a pasta `web/public` no repositório (a imagem do site a copia).
- A produção sobe com `docker compose up -d --build`: o PostgreSQL local passa a ser o perfil `local-db` (`COMPOSE_PROFILES`, que o `setup.sh` preenche e acrescenta aos `.env` antigos com banco local), e o worker pode ser desligado com `WORKER_ENABLED="false"`, quando a coleta fica com a rota.
- Suporte a um PostgreSQL gerenciado, como o Supabase: `DIRECT_URL` para as migrations (quando a `DATABASE_URL` usa um pooler em modo de transação), `DATABASE_CA_CERT` para conectar por TLS verificando o servidor e transações com tempo maior, para os bancos remotos. Os testes passam a fixar `APP_ENVIRONMENT` e nunca aplicam migrations pela `DIRECT_URL`.
- Rota `POST /api/v1/ingestion/run`, que faz uma rodada da coleta (o trabalho do worker) para um agendador externo, protegida por `INGESTION_TOKEN` e limitada a `INGESTION_MAX_SECONDS`. Uma trava no banco (tabela `job_states`) garante uma rodada por vez, e as partidas públicas são coletadas desde a última gravada.
- O `.env` de produção criado pelo `setup.sh` passa a ter `THROTTLE_LIMIT="1000"`, porque todas as páginas do site chegam à API pelo mesmo endereço (o container do site).
- O worker e o backfill deixam de exigir as chaves JWT, que só a API usa; e, com o banco vazio, as estatísticas do STRATZ esperam o cadastro dos heróis.
- Projeto criado a partir do [nestjs-base-project](https://github.com/baymabruno/nestjs-base-project) v1.0.0.
- PostgreSQL 18 no Docker Compose e no CI, com Prisma 7 e migrations versionadas; o `/health` verifica o banco.
- Cliente da API do OpenDota, com fila de requisições, controle da cota diária e validação das respostas.
- Cadastro de heróis, itens e patches, e gravação das partidas profissionais e públicas de alto rank, com os itens finais e a ordem de compra.
- Worker de coleta em um processo separado do PM2: listas de partidas, detalhes com a cota distribuída ao longo do dia, estatísticas e limpeza a cada hora: as partidas públicas contam nas últimas 24 horas (`PUBLIC_WINDOW_HOURS`) e as profissionais, no patch atual inteiro; as demais são apagadas.
- Estatísticas do patch atual e as rotas `GET /api/v1/meta`, `GET /api/v1/heroes` e `GET /api/v1/heroes/:heroId`.
- Testes de integração com bancos de teste próprios, criados e migrados automaticamente.
- Comando `./setup.sh backfill` para carregar as partidas que faltam no período das estatísticas (públicas das últimas 24 horas e profissionais do patch atual), que continua de onde parou e usa no máximo metade da cota diária. A busca de detalhes divide as requisições entre profissionais e públicas.
- O cliente do OpenDota respeita o limite por minuto pelo cabeçalho `x-rate-limit-remaining-minute` e espera um minuto após um 429, sem considerar a cota diária esgotada.
- Referência de todas as variáveis de ambiente (`docs/CONFIGURACAO.md`) e um comentário para cada uma no `.env.example`, que deixa de trazer as variáveis de e-mail, não usadas.
- Site em Next.js 16 (`web/`), com a página de meta: win rate, win rate ajustada pelo intervalo de Wilson, pick rate e win rate por duração, com filtros de fonte, rank e amostra mínima. Roda nos ambientes de desenvolvimento e produção, com a própria verificação no CI.
- Rota `GET /api/v1/meta/heroes` e a tabela `hero_daily_stats`, recalculada pelo worker.
- Página do herói no site (`/heroes/<nome>`), com resumo, itens iniciais e finais, win rate pelo tempo de compra de cada item e matchups; rotas `GET /api/v1/heroes/:heroId/matchups` e `GET /api/v1/heroes/:heroId/item-timings`, e as tabelas `hero_matchup_stats` e `hero_item_timing_stats`. A rota `GET /api/v1/heroes/:heroId` passa a informar `itemMatches`, a base do uso de cada item.
- Heróis por função na página de meta (abas Carry, Mid, Offlane, Support e Hard Support), com nota de 0 a 100 e tier, a partir dos dados de posição da API do STRATZ (`STRATZ_API_TOKEN`) do último dia completo; rota `GET /api/v1/meta/roles` e tabela `hero_position_daily_stats`. Ao escolher uma função, a tabela de heróis passa a ser a da função, e os cartões mostram os 6 de maior nota, do maior para o menor win rate.
- Ordenação por várias colunas na tabela de heróis da página de meta (maior para menor, menor para maior e sem ordenação, desempatando na ordem dos cliques), com testes do site (Vitest) no CI; o `@types/node` do site passa a acompanhar o Node.js 26.
- Habilidades e talentos na página do herói: as sequências mais comuns dos 10 primeiros níveis (partidas com detalhes) e a árvore de talentos com a escolha e a win rate de cada opção (STRATZ); rota `GET /api/v1/heroes/:heroId/abilities`. A sincronização dos dados do jogo passa a incluir as habilidades e as árvores de talentos, sem bloquear a coleta quando falham.
- Funções do herói no topo da página do herói (todas e as posições 1 a 5, com win rate, partidas, nota, tier, parcela das partidas e a função mais jogada); rota `GET /api/v1/heroes/:heroId/roles`. Cada função é clicável, a página abre na mais jogada, e cada uma mostra o resumo, os talentos, os itens iniciais e o tempo de compra do herói na função (STRATZ); rota `GET /api/v1/heroes/:heroId/role-items` e as tabelas `hero_role_item_timings` e `hero_role_starting_items`.
- Itens da página do herói pela função escolhida (STRATZ, com `matchLimit` menor para trazer também os itens menos comuns), só com itens finais (`items.is_final`) no lugar do corte de 1.000 de ouro, ordenados pelo minuto médio da compra.
- Filtros de fonte, rank e amostra mínima também na página do herói, num componente compartilhado com a página de meta; a amostra mínima começa em "Todas".
- Nota e tier também na tabela de todos os heróis (rota `GET /api/v1/meta/heroes`), que passa a ser a ordem padrão; com uma função escolhida, a tabela mantém as mesmas colunas.
- Metabase no ambiente de desenvolvimento (`./setup.sh metabase`), com um usuário somente leitura no banco e o painel Dota Metrics criado automaticamente.
