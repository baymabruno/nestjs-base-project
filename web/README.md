# Game Metrics: site

Site do Game Metrics (Dota 2 e Battlefield 6) em [Next.js](https://nextjs.org) 16. Ele lê a API do projeto (`API_URL`) no servidor e guarda as respostas em cache por 15 minutos, o mesmo intervalo do recálculo das estatísticas.

Roda em Docker com o resto do sistema. Como subir, os endereços e os testes estão no [guia de desenvolvimento](../docs/DESENVOLVIMENTO.md). A nota e o tier estão no [README](../README.md#site) do projeto.

| Página | Descrição |
|---|---|
| `/` | Escolha do jogo |
| `/dota2/meta` | Os heróis do momento, com busca pelo nome. Top heróis por função (dados do STRATZ, com nota e tier) e todos os heróis do patch atual na mesma tabela, com ou sem função escolhida (Carry, Mid, Offlane, Support e Hard Support): nota e tier, win rate, pick rate e win rate por duração (públicas das últimas 24 horas e profissionais do patch atual), com filtros de fonte, rank, amostra mínima e função |
| `/dota2/heroes/<nome>` (por exemplo, `/dota2/heroes/pudge`) | Um herói, com os filtros de fonte, rank e amostra mínima: funções clicáveis (win rate, partidas e nota em cada posição; ao escolher uma, resumo, talentos e itens passam a ser da função), resumo, habilidades e talentos, itens iniciais e finais, tempo de compra × win rate e confrontos (bom contra, fraco contra e melhores aliados) |
| `/battlefield-6` | O meta das armas nas últimas 24 horas ou 7 dias (`?window=24h`): abas de período e de tipo, top armas e tabela ordenável (nota e tier, uso, pick rate, KPM, precisão, headshot, RPM, TTK a 10 m e minutos; as armas sem nota no fim), com a busca de jogador |
| `/battlefield-6/weapons/<nome>` (por exemplo, `/battlefield-6/weapons/m433`) | Uma arma: o meta dela na janela, os atributos do Sym.gg e o dano e o TTK por distância |
| `/battlefield-6/players?name=` | Resultado da busca de jogador: leva ao perfil, que entra na amostra da coleta |
| `/battlefield-6/players/<id>` | Um jogador: com que frequência é verificado, as armas dos últimos 7 dias e o total da conta |

Os endereços antigos `/meta` e `/heroes/<nome>` redirecionam para os de `/dota2` (`next.config.ts`).
