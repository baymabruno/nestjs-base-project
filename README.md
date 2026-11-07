# Dota Metrics

Estatísticas do meta de Dota 2: win rate, pick rate, contestação e nota de cada herói, inspiradas no [Dota2ProTracker](https://dota2protracker.com/meta).

- [Desenvolvimento](docs/DESENVOLVIMENTO.md): rodar na sua máquina
- [Produção](docs/CLOUD-RUN.md): publicar no Google Cloud
- [Configuração](docs/CONFIGURACAO.md): as variáveis do `.env`
- [Ranking](docs/RANKING.md): como a nota e a ordem dos heróis são calculadas

## Como funciona

1. A **coleta** busca partidas no [OpenDota](https://docs.opendota.com) (públicas de alto rank e profissionais) e dados por função no [STRATZ](https://stratz.com/api).
2. As partidas ficam no **PostgreSQL**: as públicas Immortal das últimas 24 horas (como os 7000+ MMR do Dota2ProTracker) e as profissionais do patch atual.
3. As **estatísticas** são recalculadas a cada 15 minutos.
4. A **API** (NestJS) entrega as estatísticas, e o **site** (Next.js, em `web/`) as mostra.

Em desenvolvimento, a coleta roda sozinha num processo próprio (o worker). Em produção, ela roda quando a sua cron chama a rota de coleta.

## Site

- **`/meta`**: os heróis do momento, com busca pelo nome e abas por função (Carry, Mid, Offlane, Support e Hard Support).
- **`/heroes/<nome>`** (por exemplo, `/heroes/pudge`): o herói em cada função, habilidades, talentos, itens e confrontos.

A **nota** vai de 0 a 99 e segue a escala do Dota2ProTracker: ela combina a win rate e a contestação (escolhido ou banido) do herói. O **tier** vem da nota: S a partir de 80, A de 61, B de 50, C de 35 e D abaixo. O cálculo completo, com um exemplo, está em [Ranking](docs/RANKING.md).

## API

As rotas ficam em `/api/v1`. As principais:

| Rota | O que entrega |
|---|---|
| `GET /meta/heroes` | Heróis da página de meta |
| `GET /meta/roles?position=1` | Heróis de uma função (1 a 5) |
| `GET /heroes/:id` | Um herói e os itens dele |
| `GET /ingestion/run` | Inicia a coleta (exige o token, veja [Produção](docs/CLOUD-RUN.md#coleta)) |
| `GET /ingestion/clear-cache` | Limpa o cache do site (exige o token) |
| `GET /health` | Se a API e o banco estão no ar (fora de `/api/v1`) |

A lista completa fica no Swagger: http://localhost:3000/doc, em desenvolvimento.

## Pastas

```
src/         API e coleta (NestJS)
web/         site (Next.js)
prisma/      banco: schema e migrations
test/        testes e2e
docker/      Dockerfiles e build do Google Cloud
docs/        guias
```

## Contato

[Bayma](https://testeemproducao.com.br/). Projeto de uso interno, sem licença de distribuição.
