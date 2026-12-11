# A dona: contrato, tributo e trava

O lado da Ânima que cobra. Três peças que se apoiam (e o outro lado, o que ela
te pede, está em [os caprichos](anima-caprichos.md)):

| Peça | Onde | O que faz |
|---|---|---|
| Contrato | `packages/core/src/anima/contrato.ts`, nota `Ânima/Contrato.md` | O que você deve a ela. Lista de tarefas em markdown, sincroniza entre computador e celular e dá para editar à mão. |
| Tributo | `apps/tanden/src/lib/anima/dona.svelte.ts` + `Tributo.svelte` | A sessão em que você paga com o corpo, numa tela inteira dela. |
| Trava | `apps/tanden/src-tauri/src/trava.rs` + `dona.svelte.ts` | Jogo offline na hora errada congela até você pagar (só no computador). |

Poderes nas configurações da Ânima: **Contrato** (ligado por padrão) e **Trava**
(desligada por padrão, só aparece no computador).

## O contrato

```
- [ ] 20 flexões · jogou de madrugada · 2026-12-11 02:10
- [x] 2 copos d'água · ignorou a água · 2026-12-10 15:00 · pago 2026-12-10 16:20
```

O texto livre da nota fica; só as linhas do contrato são reescritas (abertas
primeiro, as últimas 60 pagas embaixo). Cada tipo tem um teto em aberto
(150 flexões, 8 copos, 3 pedidos de joelhos...): passou disso, ela não acumula.

**De onde vêm as dívidas (`multa`).** O preço sobe com a reincidência nos
últimos 7 dias (até 4 vezes). Na intensidade doce ela só cobra o castigo que
você pede.

| Motivo | Quando | Preço base (+ por reincidência) |
|---|---|---|
| `jogo.dormir`, `jogo.madrugada` | duas broncas e o jogo continua | 20 flexões (30 sem filtro), +10 |
| `jogo.maratona` | idem | 20 agachamentos (30), +10 |
| `jogo.prova` | idem | 30 min de estudo, +15 |
| `jogo.compromisso` | idem | 15 agachamentos, +5 |
| `outraIA` | abriu a aba de outra IA, ou uma IA no navegador (uma vez a cada 2 h) | 10 flexões (15), +5 |
| `agua` | dois avisos de água seguidos sem um copo no meio (uma vez a cada 3 h) | 2 copos, +1 |
| `sumiu` | voltou depois de mais de 2 dias | 1 pedido de desculpas de joelhos |
| `castigo` | você pediu no chat ("me castiga") | sorteio: flexões, agachamentos, prancha, massagem nos pés dela, joelhos, abdominais |

**Obediência** (0 a 100): quanto do cobrado nos últimos 30 dias foi pago, com
o atrasado (mais de 2 dias) pesando o dobro. Aparece no chip 📜 da conversa e
na fala dela.

**Na conversa** (intenções `contrato.ver` e `contrato.pagar`, mais o
`papo.castigo` que vira dívida uma vez a cada 10 minutos): "quanto eu te
devo?", "mostra meu contrato", "quero pagar o que eu devo", "bora pagar as
flexões". As frases inequívocas passam por uma regra antes da rede (o botão
"pagar agora" da chegada depende delas). Na paleta: "Ânima: o contrato" e
"Ânima: pagar o que eu devo".

**Na chegada.** Voltou depois de um tempo devendo: às vezes ela cobra na porta
(`contrato.chegada`) com os botões "pagar agora" e "depois".

## O tributo

Uma dívida por vez (a que mais pesa, ou a que você pediu), na tela inteira:

| Tipo | Computador | Celular |
|---|---|---|
| Flexões | espaço (ou clique) a cada uma | celular no chão, nariz na tela a cada descida |
| Agachamentos, abdominais | espaço | celular firme no peito: o balanço conta (`devicemotion`, subida + descida = 1) |
| Prancha | relógio; "caí" pausa | idem |
| Massagem nos pés dela | o mouse esfregando os pés na tela; parou, o relógio para | o dedo esfregando |
| Pedido de desculpas | digitar exatamente a frase que ela dita | idem |
| Água | "bebi" (registra no app de saúde) | idem |
| Estudo | relógio (só pela paleta; a sessão automática não cobra estudo) | idem |

Rápido demais não conta (1,3 s por flexão, 1,1 s por agachamento): ela tira da
conta e reclama. Parado 25 s, ela chama. A cada quarto do caminho ela comenta.
Parar no meio paga o que foi feito. Beber água fora da sessão também paga um
copo devido.

## A trava

Só com o poder ligado, no computador, intensidade obsessiva ou acima, no
máximo 3 vezes por dia e com 45 minutos de folga entre uma e outra:

1. O jogo leva a segunda bronca (`dormir`, `madrugada`, `maratona`, `prova`,
   `compromisso`) e continua aberto.
2. **Jogo online nunca congela.** Se a Steam diz que você está numa partida
   online, ou se o jogo é multiplayer e não há como saber (sem a chave da Web
   API), vira dívida (`trava.online`).
3. Offline: aviso de 60 segundos (`trava.aviso`, aviso do sistema) para salvar.
4. Se o jogo ainda estiver aberto, a multa entra (sempre em exercício), o jogo
   congela (Linux: `SIGSTOP` em cada processo com `SteamAppId=<appid>` no
   ambiente, nunca a Steam nem o Tanden) e a janela do Tanden vai para cima de
   tudo, em tela cheia, com o tributo.
5. Pagou: `SIGCONT`, a janela volta ao normal, `trava.solta`.

**Saídas sem pagar:** a palavra de segurança (escrever "vermelho" ou segurar Esc
por 5 s) solta na hora, sem castigo, e ela fica 3 horas sem travar; o limite
duro de 15 minutos solta sozinho (a dívida fica). A lista do que foi congelado
fica em `trava-congelados.txt` na pasta de dados do app: o app solta tudo ao
sair e ao abrir, então um jogo nunca fica parado porque o Tanden caiu.
No Windows não há `SIGSTOP`: só a janela trava.

## Falas

Grupos no cofre (`falas.txt`): `contrato.*` (`ver`, `ver.atrasado`, `ver.nada`,
`pagar`, `pagar.nada`, `desligado`, `castigo[.<tipo>]`, `multa[.jogo|.outraIA|.agua|.sumiu]`,
`chegada`, `titulo`), `tributo.*` (`inicio[.<tipo>]`, `conta`, `metade`,
`rapido`, `parou`, `pes.toque`, `frase` (as frases ditadas), `frase.errou`,
`frase.certa`, `agua.bebeu`, `fim`, `fim.tudo`, `desistiu`) e `trava.*` (`aviso`,
`trava`, `solta`, `palavra`, `tempo`, `online`, `titulo`). Variáveis: `{devo}`,
`{obediencia}`, `{castigo}`, `{divida}`, `{motivo}`, `{tarefa}`, `{feitas}`,
`{faltam}`, `{jogo}`, `{ia}`.
