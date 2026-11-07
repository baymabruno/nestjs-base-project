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
| `INGESTION_TOKEN` | Senha da rota de coleta e da limpeza do cache do site (mínimo de 32 caracteres). Vazio desliga as duas |
| `SITE_URL` | Endereço do site. No fim de cada coleta, a API limpa o cache dele |
| `STRATZ_API_TOKEN` | Token do STRATZ (grátis em https://stratz.com/api). Sem ele, não há dados por função |
| `APP_ENVIRONMENT` | `production` em produção: logs em JSON e sem usuários de demonstração |
| `THROTTLE_LIMIT` | Requisições por minuto de cada IP. Em produção, use `1000`, porque todas as páginas do site chegam à API pelo mesmo endereço |
| `PUBLIC_WINDOW_HOURS` | Horas de partidas públicas nas estatísticas (padrão 24) |
| `PUBLIC_MIN_RANK_TIER` | Rank médio mínimo das partidas públicas. O padrão, 75, guarda só as Immortal |

As portas (`PORT`, `WEB_PORT`, `POSTGRES_PORT`, `METABASE_PORT`) só valem em desenvolvimento.

## Em produção

No Cloud Run, os valores vêm do `.env.production` (fora do git). Os secretos vão para o Secret Manager, e os demais vão como variáveis comuns. Veja [Produção](CLOUD-RUN.md).
