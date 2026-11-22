# Configuração

As variáveis ficam no `.env`, que o `./setup.sh install dev` cria a partir do `.env.example`, onde cada uma está explicada. Se faltar uma variável ou alguma for inválida, a aplicação não sobe e o log diz qual.

Depois de mudar o `.env`, rode `./setup.sh restart dev`. Se mudou uma porta, `./setup.sh start dev`.

## As que mais importam

| Variável | Para que serve |
|---|---|
| `DATABASE_URL` | Endereço do banco |
| `DIRECT_URL` | Endereço do banco para as migrations, quando a `DATABASE_URL` passa por um pooler (como no Supabase) |
| `DATABASE_CA_CERT` | Certificado do banco, para conectar com segurança ao Supabase |
| `JWT_PRIVATE_KEY` e `JWT_PUBLIC_KEY` | Chaves do login da API (o `setup.sh` gera) |
| `INGESTION_TOKEN` | Senha das rotas de coleta dos dois jogos e da limpeza do cache do site (mínimo de 32 caracteres). Vazio desliga todas |
| `INGESTION_RUN_ENABLED` | `false` faz as rotas que disparam coleta responderem 404 sem iniciar nada, como na API do Cloud Run ([Coleta](CLOUD-RUN.md#coleta)). Padrão `true` |
| `SITE_URL` | Endereço do site do jogo, cujo cache a API limpa no fim de cada coleta. Aceita uma lista separada por vírgula, para um servidor que coleta os dois jogos |
| `GAME` | Jogo do container: `dota2` ou `battlefield-6`. O Docker Compose e o deploy definem em cada container de API e de site. Vazio: o mesmo processo serve os dois jogos |
| `STRATZ_API_TOKEN` | Token do STRATZ (grátis em https://stratz.com/api). Sem ele, não há dados por função |
| `APP_ENVIRONMENT` | `production` em produção: logs em JSON e sem usuários de demonstração |
| `THROTTLE_LIMIT` | Requisições por minuto de cada IP. Em produção, `1000`: todas as páginas do site chegam à API pelo mesmo endereço |
| `PUBLIC_WINDOW_HOURS` | Horas de partidas públicas nas estatísticas (padrão 24) |
| `PUBLIC_MIN_RANK_TIER` | Rank médio mínimo das partidas públicas. O padrão, 75, guarda só as Immortal |
| `BF6_REFRESH_HOURS` | Battlefield 6: horas entre as verificações de um jogador ativo (padrão 24). Os parados são verificados toda semana ou todo mês |
| `BF6_META_MIN_PLAYERS` e `BF6_META_MIN_MINUTES` | Battlefield 6: jogadores e minutos que uma arma precisa na janela para ganhar nota (padrão 20 e 300) |

As variáveis de cada coleta (`INGESTION_MINUTES`, `INGESTION_MAX_SECONDS`, `DETAILS_PER_MINUTE`, `BF6_MAX_SECONDS`, `BF6_PLAYERS_PER_RUN`, `BF6_SEED_NAMES_PER_RUN`, `BF6_DICTIONARY_SCAN`, `BF6_DISCOVER_SERVER_OWNERS`), com os padrões, estão em [Comandos](COMANDOS.md#variáveis-da-coleta). O `INGESTION_MAX_SECONDS` vale para o Dota 2, e o `BF6_MAX_SECONDS` para o Battlefield 6.

As portas só valem em desenvolvimento: `PORT`, `WEB_PORT`, `BATTLEFIELD6_PORT`, `BATTLEFIELD6_WEB_PORT`, `POSTGRES_PORT`, `METABASE_PORT`, `DEBUG_PORT` e `BATTLEFIELD6_DEBUG_PORT` ([Endereços](DESENVOLVIMENTO.md#endereços)).

## Em produção

No Cloud Run, os valores vêm do `.env.production` (fora do git). Os secretos vão para o Secret Manager; os demais, como variáveis comuns. Veja [Produção](CLOUD-RUN.md).
