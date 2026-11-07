# Configuração

As variáveis ficam no `.env`, que o `./setup.sh install dev` cria a partir do `.env.example`. O `.env.example` explica cada uma. Se faltar alguma variável ou houver uma inválida, a aplicação não sobe e o log diz qual é.

Depois de mudar o `.env`, rode `./setup.sh restart dev`. Se mudou uma porta, rode `./setup.sh start dev`.

## As que mais importam

| Variável | Para que serve |
|---|---|
| `DATABASE_URL` | Endereço do banco |
| `DIRECT_URL` | Endereço do banco para as migrations, quando a `DATABASE_URL` passa por um pooler (como no Supabase) |
| `DATABASE_CA_CERT` | Certificado do banco, para conectar com segurança ao Supabase |
| `JWT_PRIVATE_KEY` e `JWT_PUBLIC_KEY` | Chaves do login da API (o `setup.sh` gera) |
| `INGESTION_TOKEN` | Senha das rotas de coleta dos dois jogos e da limpeza do cache do site (mínimo de 32 caracteres). Vazio desliga todas |
| `INGESTION_RUN_ENABLED` | `false` faz as rotas que disparam coleta responderem 404 sem iniciar nada. É assim na API do Cloud Run, enquanto a coleta roda em outro servidor (padrão `true`) |
| `SITE_URL` | Endereço do site. No fim de cada coleta, a API limpa o cache dele |
| `STRATZ_API_TOKEN` | Token do STRATZ (grátis em https://stratz.com/api). Sem ele, não há dados por função |
| `APP_ENVIRONMENT` | `production` em produção: logs em JSON e sem usuários de demonstração |
| `THROTTLE_LIMIT` | Requisições por minuto de cada IP. Em produção, use `1000`, porque todas as páginas do site chegam à API pelo mesmo endereço |
| `PUBLIC_WINDOW_HOURS` | Horas de partidas públicas nas estatísticas (padrão 24) |
| `PUBLIC_MIN_RANK_TIER` | Rank médio mínimo das partidas públicas. O padrão, 75, guarda só as Immortal |
| `BF6_MAX_SECONDS` | Battlefield 6: duração máxima de uma coleta, em segundos (padrão 3300, 55 minutos, para a cron de hora em hora). O `INGESTION_MAX_SECONDS` vale para o Dota 2 |
| `BF6_PLAYERS_PER_RUN` | Battlefield 6: perfis verificados por coleta, 1 por segundo (padrão 3600). A coleta também para em `INGESTION_MAX_SECONDS` |
| `BF6_REFRESH_HOURS` | Battlefield 6: horas entre as verificações de um jogador ativo (padrão 24). Os parados são verificados toda semana ou todo mês |
| `BF6_META_MIN_PLAYERS` e `BF6_META_MIN_MINUTES` | Battlefield 6: jogadores e minutos que uma arma precisa na janela para ganhar nota (padrão 20 e 300) |
| `BF6_DISCOVER_SERVER_OWNERS` e `BF6_DICTIONARY_SCAN` | Battlefield 6: `true` põe na amostra, a cada coleta, os donos dos servidores do Portal e os nomes da varredura de prefixos (padrão) |

As portas (`PORT`, `WEB_PORT`, `POSTGRES_PORT`, `METABASE_PORT`) só valem em desenvolvimento.

## Em produção

No Cloud Run, os valores vêm do `.env.production` (fora do git). Os secretos vão para o Secret Manager, e os demais vão como variáveis comuns. Veja [Produção](CLOUD-RUN.md).
