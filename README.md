# Game Metrics

O meta do momento em dois jogos, cada um num módulo próprio, com o mesmo banco e o mesmo site:

- **Dota 2:** win rate, pick rate, contestação e nota de cada herói, inspiradas no [Dota2ProTracker](https://dota2protracker.com/meta).
- **Battlefield 6:** pick rate, kills por minuto, precisão, headshot, TTK e nota de cada arma, pelo desempenho recente (24 horas ou 7 dias) de uma amostra de jogadores.

Guias:

- [Comandos](docs/COMANDOS.md): todos os comandos do `setup.sh` (`local`, `deploy`, `import`, `backfill`...)
- [Desenvolvimento](docs/DESENVOLVIMENTO.md): rodar na sua máquina, endereços locais e testes
- [Produção](docs/CLOUD-RUN.md): Google Cloud e coleta de produção
- [Configuração](docs/CONFIGURACAO.md): as variáveis do `.env`
- [Os cálculos](docs/CALCULOS.md): cada número dos dois jogos, com as fórmulas e exemplos
- [Builds recomendadas](docs/BUILDS.md): como o site monta a melhor build (Pick 100) de cada arma do Battlefield 6
- [Ranking do Dota 2](docs/RANKING.md): como a nota e a ordem dos heróis são calculadas
- [Battlefield 6](docs/BATTLEFIELD-6.md): a arquitetura da coleta (descoberta, filas, controle de vazão) e o cálculo do meta
- [Site](web/README.md): as páginas

## Comandos

Na raiz, com o Docker ligado:

| Comando | O que faz |
|---|---|
| `./setup.sh local` | Sobe tudo na sua máquina (na primeira vez, instala) |
| `./setup.sh deploy` | Publica no Cloud Run |
| `./setup.sh import [jogo]` | Atualiza os dados de produção daqui |

Detalhes e os outros comandos em [Comandos](docs/COMANDOS.md).

## Como funciona

1. A **coleta** de cada jogo busca os dados nas fontes dele:
   - **Dota 2:** partidas no [OpenDota](https://docs.opendota.com), públicas de alto rank e profissionais, e dados por função no [STRATZ](https://stratz.com/api).
   - **Battlefield 6:** perfis de uma amostra de jogadores na [GameTools Network](https://api.gametools.network/docs), verificados por prioridade (ativos todo dia, parados toda semana ou mês), e os atributos das armas no [Sym.gg](https://sym.gg). O meta é a variação entre as verificações.
2. Tudo fica no **PostgreSQL**. As tabelas do Battlefield 6 começam com `bf6_`.
3. A **API** (NestJS) entrega as estatísticas de cada jogo no seu prefixo (`/api/v1/dota2` e `/api/v1/battlefield-6`). O **site** (Next.js, em `web/`) as mostra em `/dota2` e `/battlefield-6`.

Em desenvolvimento, a coleta roda sozinha num processo próprio (o worker). Em produção, por enquanto, ela roda fora do Google Cloud, num servidor próprio, pela cron (veja [Produção](docs/CLOUD-RUN.md#coleta)).

## Site

As páginas estão no [README do site](web/README.md).

A **nota** vai de 0 a 99 nos dois jogos, e o **tier** vem dela: S a partir de 80, A de 61, B de 50, C de 35 e D abaixo. No Dota 2 ela combina a win rate e a contestação ([Ranking](docs/RANKING.md)). No Battlefield 6, o uso e os kills por minuto da janela ([Battlefield 6](docs/BATTLEFIELD-6.md#7-o-cálculo-do-meta-a-agregação)).

## API

As rotas ficam em `/api/v1`. As principais:

| Rota | O que entrega |
|---|---|
| `GET /dota2/meta/heroes` | Heróis da página de meta |
| `GET /dota2/meta/roles?position=1` | Heróis de uma função (1 a 5) |
| `GET /dota2/heroes/:id` | Um herói e os itens dele |
| `GET /battlefield-6/weapons?window=7d` | O meta das armas na janela (`24h` ou `7d`), com nota e tier |
| `GET /battlefield-6/weapons/:id` | Uma arma, com o dano e o TTK por distância |
| `GET /battlefield-6/players/search?name=` | Busca um jogador pelo nome exato e o põe na amostra |
| `GET /battlefield-6/players/:id` | Um jogador: as armas dos últimos 7 dias e o total |
| `GET /dota2/ingestion/run?period=3d` | Inicia a coleta do Dota 2; `period` (opcional, `1h` a `14d`) são os dias do STRATZ buscados de novo (exige o token, veja [Produção](docs/CLOUD-RUN.md#coleta)) |
| `GET /battlefield-6/ingestion/run` | Inicia a coleta do Battlefield 6 (exige o token) |
| `POST /battlefield-6/ingestion/players` | A lista inicial do Battlefield 6: ids, nomes e prefixos (exige o token) |
| `GET /ingestion/clear-cache` | Limpa o cache do site (exige o token) |
| `GET /health` | Se a API e o banco estão no ar (fora de `/api/v1`) |

A lista completa fica no Swagger de cada API, em desenvolvimento ([Endereços](docs/DESENVOLVIMENTO.md#endereços)).

## Pastas

```
src/         API e coleta (NestJS)
  dota2/         Dota 2: OpenDota, STRATZ, estatísticas e coleta
  battlefield6/  Battlefield 6: GameTools, Sym.gg, estatísticas e coleta
  ingestion/     o que as coletas dividem: trava, token, cache do site
web/         site (Next.js)
prisma/      banco: schema e migrations
test/        testes e2e
docker/      Dockerfiles e build do Google Cloud
docs/        guias
```

## Contato

[Bayma](https://testeemproducao.com.br/). Projeto de uso interno, sem licença de distribuição.
