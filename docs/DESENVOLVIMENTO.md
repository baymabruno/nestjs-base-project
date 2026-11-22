# Desenvolvimento

Tudo roda em Docker. Você só precisa do Docker instalado.

## Subir

```bash
./setup.sh local
```

Na primeira vez, cria o `.env`, gera as imagens e sobe a API, o worker de coleta, o site e o banco (o mesmo que `./setup.sh install dev`). Nas próximas, só sobe (o mesmo que `./setup.sh start dev`). Os outros comandos (`stop`, `logs`, `backfill`, `metabase`...) estão em [Comandos](COMANDOS.md).

> O `.env` hoje aponta para o banco de produção ([Comandos](COMANDOS.md#antes-de-começar)).

## Endereços

| Endereço | O que é |
|---|---|
| http://localhost:3002 | Site do Dota 2 |
| http://localhost:3003 | Site do Battlefield 6 |
| http://localhost:3000 | API do Dota 2 (Swagger em `/doc`, com `SWAGGER="true"` no `.env`) |
| http://localhost:3010 | API do Battlefield 6 (Swagger em `/doc`, com `SWAGGER="true"` no `.env`) |
| http://localhost:3001 | Metabase (depois do `./setup.sh metabase`; login no `.env`) |
| `localhost:5432` | Banco (usuário e senha no `.env`) |
| `localhost:9229` e `localhost:9230` | Debug da API do Dota 2 e do Battlefield 6 |

As portas mudam no `.env` ([Configuração](CONFIGURACAO.md)). Para abrir o site no celular, use o IP da máquina na rede, por exemplo http://192.168.0.10:3002.

Cada jogo tem o seu container de API (`api-dota2`, `api-battlefield6`) e de site (`web-dota2`, `web-battlefield6`), com o mesmo código e a mesma imagem: a variável `GAME` (`dota2` ou `battlefield-6`) diz qual jogo cada um serve. A API carrega só os módulos do jogo (`src/config/games.ts`). O site manda `/` para a página do jogo e responde 404 nas páginas do outro (`web/src/proxy.ts`). O banco é um só. Sem `GAME` (fora do Docker e nos testes), o mesmo processo serve os dois jogos.

## Site

O site fica em `web/` e recarrega sozinho ao salvar um arquivo. Antes de mexer nele, leia o `web/AGENTS.md`: o Next.js 16 mudou várias APIs. As páginas estão no [README do site](../web/README.md).

## Banco

Depois de mudar o `prisma/schema.prisma`, crie a migration:

```bash
docker-compose --file docker-compose.dev.yml exec api-dota2 npm run migrate:dev -- --name descricao-da-mudanca
```

## Testes

```bash
docker-compose --file docker-compose.dev.yml exec api-dota2 npm run test              # unitários
docker-compose --file docker-compose.dev.yml exec api-dota2 npm run test:integration  # com o banco
docker-compose --file docker-compose.dev.yml exec api-dota2 npm run test:e2e          # rotas
docker-compose --file docker-compose.dev.yml exec api-dota2 npm run lint
docker exec dota-metrics-web-dota2 npm test                                           # site
```

Os testes usam bancos próprios e não consomem a cota do OpenDota. Os do site testam a lógica sem navegador, como a ordenação da tabela.

## Problemas comuns

- **O editor mostra "Cannot find module".** Rode `./setup.sh install dev` de novo: ele atualiza o `node_modules` da pasta.
- **Uma dependência nova não é encontrada.** Recrie os containers: `docker-compose --file docker-compose.dev.yml up -d --build -V`.
- **O site mostra dados antigos.** Ele guarda as respostas da API e só as troca no fim de cada coleta (ou depois de 15 minutos). Para limpar na hora: `docker exec dota-metrics-web-dota2 rm -rf .next/dev/cache/fetch-cache && docker restart dota-metrics-web-dota2` (no Battlefield 6, `dota-metrics-web-battlefield6`).
- **"port is already allocated".** Outra aplicação usa a porta. Mude a porta no `.env` (`PORT`, `WEB_PORT`, `BATTLEFIELD6_PORT`, `BATTLEFIELD6_WEB_PORT`, `DEBUG_PORT`, `BATTLEFIELD6_DEBUG_PORT`, `POSTGRES_PORT` ou `METABASE_PORT`).
- **"Config validation error".** Falta ou está errada alguma variável do `.env`. A mensagem diz qual.
