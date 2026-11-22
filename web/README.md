# Game Metrics: site

Site do Game Metrics (Dota 2 e Battlefield 6) em [Next.js](https://nextjs.org) 16. Ele lê a API do projeto (`API_URL`) no servidor e guarda as respostas em cache por 15 minutos, o mesmo intervalo do recálculo das estatísticas.

Roda em Docker com o resto do sistema: como subir, endereços e testes no [guia de desenvolvimento](../docs/DESENVOLVIMENTO.md). A nota, o tier e os períodos estão em [Os cálculos](../docs/CALCULOS.md).

| Página | Descrição |
|---|---|
| `/` | Escolha do jogo |
| `/dota2/meta` | Os heróis do momento, com busca pelo nome, sempre numa função (Carry por padrão; abas Carry, Mid, Offlane, Support e Hard Support) e num período do STRATZ (abas último dia, 7 ou 14 dias). Top heróis da função e tabela com todos os heróis que jogaram nela: nota e tier (só com mais de 100 partidas; os outros com "–", no fim), partidas, win rate, pick rate, contestação e win rate por duração (partidas públicas Immortal das últimas 24 horas, OpenDota). A função e o período ficam no caminho (`/dota2/meta/mid/7d`; o padrão, Carry e último dia, fica de fora) e seguem nos links para os heróis |
| `/dota2/heroes/<nome>[/<função>][/<período>]` (por exemplo, `/dota2/heroes/pudge/support/7d`) | Um herói, com as mesmas abas de período: funções clicáveis (win rate, partidas, posição e nota em cada uma; abre na mais jogada, e ao escolher uma, fase de rotas, talentos e itens passam a ser dela), win rate por duração, fase de rotas, combates (melhor e pior contra, com quem), itens por fase, habilidades e talentos |
| `/battlefield-6[/<janela>][/<alcance>][/<tipo>]` (por exemplo, `/battlefield-6/24h/short/smgs`) | O meta das armas na base atual (padrão), nas últimas 24 horas (`24h`) ou 7 dias (`7d`), por alcance (`short`, `medium`, `long`) e tipo (`assault-rifles`, `carbines`, `smgs`, `lmgs`, `dmrs`, `snipers`, `shotguns`, `pistols`): abas de período, alcance e tipo, top armas e tabela ordenável (nota e tier, uso, pick rate, KPM, precisão, headshot, RPM, TTK a 10 m e minutos; as armas sem nota no fim), com a busca de jogador |
| `/battlefield-6/weapons/<nome>[/<janela>]` (por exemplo, `/battlefield-6/weapons/m433/7d`) | Uma arma: o meta dela na janela, os atributos do Sym.gg e o dano e o TTK por distância |
| `/battlefield-6/players?name=` | Resultado da busca de jogador: leva ao perfil, que entra na amostra da coleta |
| `/battlefield-6/players/<id>` | Um jogador: com que frequência é verificado, as armas dos últimos 7 dias e o total da conta |

URLs amigáveis: os filtros ficam no caminho, em qualquer ordem; um segmento desconhecido responde 404. Os endereços antigos redirecionam para os novos (308): os filtros em query string (`?role=`, `?period=`, `?window=`, `?range=`, `?type=`) e `/meta` e `/heroes/<nome>` (`next.config.ts`). A busca de jogador continua com `?name=`.
