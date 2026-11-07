# Desenvolvimento

Tudo roda em Docker. Você só precisa do Docker instalado.

## Subir

```bash
./setup.sh install dev
```

Na primeira vez, o comando cria o `.env`, gera as imagens e sobe a API, o worker de coleta, o site e o banco. Nas próximas, use `./setup.sh start dev`.

| Comando | O que faz |
|---|---|
| `./setup.sh start dev` | Sobe sem gerar as imagens de novo |
| `./setup.sh stop dev` | Para tudo |
| `./setup.sh logs dev` | Mostra os logs |
| `./setup.sh backfill` | Roda uma coleta, igual à rota de coleta: limpa as partidas antigas, busca as novas e recalcula as estatísticas, no banco do `.env` (com tudo no ar) |
| `./setup.sh metabase` | Sobe o Metabase, com painéis do banco |

## Endereços

| Endereço | O que é |
|---|---|
| http://localhost:3002 | Site |
| http://localhost:3000/doc | API (Swagger) |
| http://localhost:3001 | Metabase (depois do `./setup.sh metabase`; login no `.env`) |
| `localhost:5432` | Banco (usuário e senha no `.env`) |

Para abrir o site no celular, use o IP da máquina na rede, por exemplo http://192.168.0.10:3002.

## Site

O site fica em `web/` e recarrega sozinho ao salvar um arquivo. Antes de mexer nele, leia o `web/AGENTS.md`: o Next.js 16 mudou várias APIs.

## Banco

Depois de mudar o `prisma/schema.prisma`, crie a migration:

```bash
docker-compose --file docker-compose.dev.yml exec node npm run migrate:dev -- --name descricao-da-mudanca
```

## Testes

```bash
docker-compose --file docker-compose.dev.yml exec node npm run test              # unitários
docker-compose --file docker-compose.dev.yml exec node npm run test:integration  # com o banco
docker-compose --file docker-compose.dev.yml exec node npm run test:e2e          # rotas
docker-compose --file docker-compose.dev.yml exec node npm run lint
docker exec dota-metrics-web npm test                                            # site
```

Os testes usam bancos próprios e não consomem a cota do OpenDota.

## Problemas comuns

- **O editor mostra "Cannot find module".** Rode `./setup.sh install dev` de novo, que atualiza o `node_modules` da pasta.
- **Uma dependência nova não é encontrada.** Recrie os containers: `docker-compose --file docker-compose.dev.yml up -d --build -V`.
- **O site mostra dados antigos.** Ele guarda as respostas da API e só as troca no fim de cada coleta (ou depois de 15 minutos). Para limpar na hora: `docker exec dota-metrics-web rm -rf .next/dev/cache/fetch-cache && docker restart dota-metrics-web`.
- **"port is already allocated".** Outra aplicação usa a porta. Mude a porta no `.env` (`PORT`, `WEB_PORT` ou `POSTGRES_PORT`).
- **"Config validation error".** Falta ou está errada alguma variável do `.env`. A mensagem diz qual.
