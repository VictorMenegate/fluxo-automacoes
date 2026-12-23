# Fluxo de Automações

Editor visual e motor de automações: desenhe o fluxo, ligue o gatilho e veja por onde cada item passou, com novas tentativas e retomada a partir da falha.

**[Abrir no navegador](https://victormenegate.github.io/projetos/fluxo-automacoes/)**, sem instalar nada. Feito com React, TypeScript, API REST em Node.js, SQL, testes automatizados, Docker e integração contínua.

![Mesa com um fluxo de pedidos: módulos ilustrados ligados por cabos coloridos, a quantidade de itens em cada cabo e a linha do tempo da última execução](docs/inicio.png)

A loja, as pessoas e os serviços são fictícios. Os nós HTTP falam com um simulador local; nenhum pedido sai do processo.

## O que faz

- **Mesa de ligação em SVG**: o desenho ocupa a tela e as outras telas abrem como folhas por cima dele, cada uma com a sua cor. Arraste nós, puxe ligações pelas portas, use zoom, desfazer e organização automática. Também funciona por toque e por teclado.
- **Gatilhos**: manual, agenda (cron de cinco campos, com fuso) e webhook assinado.
- **Nós**: filtro, condição, transformar, esperar, HTTP e gravar em lista.
- **Expressões** como `{{ soma(item.linhas, "centavos") }}`, com o resultado calculado ao digitar sobre o último item que chegou ao nó.
- **Novas tentativas** com espera que dobra, só para os itens que falharam, e uma saída de erro para o que não teve jeito.
- **Refazer da falha**: aproveita os nós que já terminaram, mesmo depois de corrigir o fluxo.
- **Histórico** com reprodução passo a passo sobre o desenho e a entrada e a saída de cada nó.
- **Serviços simulados** que podem funcionar, oscilar ou cair, para ver o fluxo reagir: o plugue aparece encaixado, frouxo ou fora da tomada.

![Execução que falhou: o caminho percorrido, a linha do tempo com as esperas entre tentativas e a entrada do nó](docs/execucao.png)

![Execuções em ordem, agrupadas por dia ao longo da fita de um gravador, com filtro por situação e por fluxo](docs/execucoes.png)

![Serviços simulados, cada um com o plugue encaixado, frouxo ou caído, e os últimos pedidos ao lado](docs/servicos.png)

Para experimentar: em Serviços, ponha `api.contabil.example` como “Funcionando”; em Execuções, abra a que falhou e use “Refazer da falha”.

## Como rodar

Precisa de Node 22.18 ou mais novo e pnpm.

```sh
pnpm install
pnpm build
pnpm start      # http://localhost:3000
```

Para desenvolver, `pnpm dev` abre a interface em http://localhost:5173 com a API na porta 3000. O banco é um arquivo SQLite (`app.db`), criado com dados de exemplo na primeira vez.

### Demo no navegador

`pnpm build:demo` gera `dist-demo/`, uma página estática em que a mesma API e o mesmo motor rodam dentro do navegador, sobre SQLite em WebAssembly. Recarregar a página volta aos dados de exemplo. Ali o webhook só recebe o teste enviado pela própria tela.

## Decisões técnicas

**O motor decide pelo estado gravado.** `proximo(grafo, estado, agora)` é uma função pura que responde: rode este nó, durma até tal hora ou acabou. Cada passo é gravado antes do seguinte, então começar, acordar de uma espera de dois dias e voltar de uma queda são o mesmo caminho. Uma execução em andamento fica presa a quem a pegou por 60 segundos; se o processo cair, outra passada retoma, e um resultado atrasado é descartado.

**Gravar é uma vez só; HTTP é ao menos uma vez.** A gravação na lista entra na mesma transação que marca o nó como pronto. Num pedido HTTP isso não existe: o processo pode cair depois de enviar e antes de anotar. Por isso cada pedido leva uma chave de idempotência feita de execução, nó, item e conteúdo. Ela se mantém nas novas tentativas e em “Refazer da falha”, e muda se o pedido mudar. O simulador respeita a chave; um serviço real precisaria fazer o mesmo.

**Expressões têm interpretador próprio.** Um leitor de símbolos, um analisador por precedência e uma árvore avaliada sobre dados JSON, sem `eval` nem `Function`. Só existem as variáveis e funções listadas, e campos herdados do protótipo são invisíveis. Não há conversão silenciosa: `"3" * 2` é erro com a posição, e condição precisa dar sim ou não. Nos corpos, o JSON é lido antes e os valores entram depois, então aspas num dado não alteram o documento; em endereços, o valor é codificado.

**Refazer compara o fluxo antigo com o atual.** Um nó é aproveitado se terminou, tem os mesmos parâmetros, recebe das mesmas ligações e tudo antes dele também foi aproveitado. Mover ou renomear não conta. Cada execução aponta para a versão do fluxo que rodou, e por isso o histórico continua certo depois de editar.

**Cron calculado no relógio do fuso.** A busca anda por dias e só converte para instante os horários que casam. Hora que não existe na virada do horário de verão não dispara; hora repetida dispara uma vez. Depois de uma parada longa, o fluxo roda uma vez e segue, em vez de soltar todos os horários perdidos.

O webhook confere HMAC-SHA256 de `momento.corpo`, aceita até 5 minutos de diferença e exige `idempotency-key`: a mesma chave devolve a mesma execução, e com outro corpo dá conflito.

O que ele não resolve:

- só existe integração simulada, e a latência do simulador é declarada, não esperada de fato;
- não tem login, e o segredo do webhook fica em texto no banco;
- cada fluxo tem um gatilho, até 500 itens por nó, e não há laços nem subfluxos;
- a espera entre tentativas não tem variação aleatória nem lê `Retry-After`;
- as execuções avançam uma por vez no mesmo processo, e o histórico não é apagado sozinho;
- com agenda de minuto em minuto, a hora repetida do fim do horário de verão fica sem disparos.

## Estrutura

```
src/core/     regras puras: expressões, cron, grafo, motor e assinatura
src/server/   esquema, executor, simulador, dados de exemplo e rotas (Hono + SQLite)
src/web/      mesa em SVG e folhas em React; a prévia usa o mesmo core da API
src/demo/     adaptador de banco para o navegador
tests/        regras e API
```

Os dados de exemplo não são escritos à mão: o próprio motor roda cinco dias num relógio acelerado, com um serviço que cai no meio.

## Testes

`pnpm check` roda tipos, testes e build. `CHROMIUM=/caminho/do/chromium pnpm captura` refaz as imagens de `docs/` e falha se houver erro no console ou rolagem lateral.

## Licença

MIT
