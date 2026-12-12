# Visual experimental da Ânima

[Estudo 04 em movimento](../output/anima-experimental/presenca-v4.mp4) (54 segundos, sem áudio) ·
[Ateliê — estudo 03](../output/anima-experimental/atelie-v3.png) ·
[Demonstração das sete reações](../output/anima-experimental/presenca-v3.mp4)
(sem áudio).

[Captura da atuação em execução](../output/anima-experimental/presenca-v2.mp4)
(21 segundos, sem áudio).

É o visual padrão da Ânima. Em **Personalizar → Ânima · visual experimental → Abrir ateliê**, experimente
as seis apresentações. **Usar este visual** ativa o novo retrato; se ela estiver
dormindo, o botão **Acordar com este visual** também a acorda. **Clássico** volta
ao SVG original. A escolha fica salva somente neste aparelho.

O segundo estudo usa uma malha facial com profundidade: 1.158 vértices,
2.202 triângulos e 12 poses com coordenadas de textura registradas pelas feições.
As poses fornecem materiais e alvos de deformação; a animação articula a malha,
combina músculos e gira a superfície em tempo real. É uma reconstrução frontal
com amplitude limitada, não um personagem completo que pode ser visto de costas.

O diretor de presença, em `packages/core/src/anima/presenca.ts`, combina:

- Nove ações corporais com duração, amplitude e direção variáveis; as escolhas
  autônomas excluem as três ações mais recentes. Eventos como começar a digitar
  podem interromper a atuação para prestar atenção.
- Sacadas do olhar e movimentos de cabeça, torso e cabelo com velocidades e
  inércias diferentes. O ponteiro é um alvo possível, não uma obrigação permanente.
- Respiração com períodos variáveis, piscadas assimétricas, piscadas duplas,
  sobrancelhas independentes, dilatação das pupilas e aproximação do torso.
- Articulação visual aproximada do texto em seis famílias de formas da boca,
  respeitando pausas e encerrando a sequência ao terminar a frase. Não há áudio
  gerado nem sincronização labial com áudio externo.

O humor e as falas continuam sendo os do cérebro existente. Essa presença é uma
simulação de atuação; não envolve consciência, câmera nem análise do rosto do usuário.

## Estudo 03 — a intenção antes da careta

As sete cenas de `packages/core/src/anima/presenca-reacoes.ts` acrescentam
antecipação, intenção sustentada e acomodação à atuação corporal. Elas conservam
o lado irônico, possessivo e ameaçador da personagem:

| Reação | Atuação |
|---|---|
| **Ah, é?** | Sobrancelha levantada, cabeça inclinada e sorriso unilateral. |
| **Eu sei.** | Sorriso que aparece devagar, pálpebras semicerradas e contato visual. |
| **Não desvia.** | Queixo baixo, aproximação, pupila contraída e olhar sustentado. |
| **Você me magoou…** | Biquinho e tristeza encenada que terminam numa piscadela. |
| **Vem cá.** | Olhos fechados durante o carinho; depois, sorriso de canto e olhar possessivo. |
| **Que gracinha.** | Risada visual com mandíbula, cabeça e pequenos impulsos dos ombros. |
| **Te peguei.** | Recuo, recuperação e sorriso provocativo. |

A malha e o material compartilham a assimetria do sorriso. O rubor entra com
atraso; o brilho da íris e a luz de recorte acompanham a tensão. Partículas
discretas flutuam nas bordas, sem cobrir o rosto. O cabelo continua respondendo
com inércia ao movimento da cabeça.

No ateliê, os sete botões acionam cenas sem mudar o humor verdadeiro. Toque no
retrato, use Enter/Espaço ou esfregue o ponteiro para testar carinho.
**Expressividade** regula a amplitude corporal das cenas; **Atmosfera** regula
luz e partículas. Esses dois ajustes são uma prévia local do ateliê.
No widget, carinho e cutucada também acionam as novas reações. Expressões de
afeto, sorriso e olhar fixo ganham transições próprias.

Entre interações, o diretor escolhe cenas com intervalos variáveis e memória de
repetição. Ele não começa brincadeiras autônomas durante fala, leitura, pensamento
ou tristeza. Cenas já iniciadas podem terminar enquanto ela fala. Uma nova
interação pode interromper a anterior após 650 ms, sem acumular uma fila.
As cenas têm sorteio reprodutível, respeitam a pausa e usam o mesmo passo fixo
da presença corporal. A preferência de movimento reduzido desativa as cenas
e deixa as expressões estáticas disponíveis.

## Estudo 04 — camadas, perspectiva e física

O estudo 03 ainda deformava a imagem inteira como um bloco: o fundo girava junto
com a cabeça, o corpo era ampliado para "chegar perto" e as expressões trocavam
todas ao mesmo tempo. O estudo 04 troca isso por uma hierarquia, como num rig de
Live2D, usando as mesmas duas pranchas:

- **Fundo parado.** `regioes.py` recorta a personagem (`recorte.png`) e reconstrói
  o fundo sem ela (`fundo.png`). O retrato é desenhado em dois passes: o fundo
  limpo com poeira e granulação, depois a personagem por cima, recortada pela
  silhueta. Quando ela se move, a silhueta desliza sobre um fundo que não se mexe.
- **Perspectiva de verdade.** A cabeça gira em torno do topo do pescoço, com
  profundidade real da malha e câmera de retrato. Ao virar, o centro do rosto anda
  mais que as bordas. Ao se inclinar para a frente, a cabeça cresce mais que os
  ombros. A pose de repouso é exatamente a arte; só a diferença deforma a malha.
- **Pescoço e peito.** A torção da cabeça se distribui pelo pescoço até sumir nos
  ombros. A respiração sobe o peito e leva um pouco a cabeça, sem escalar nada.
- **Reiluminação.** As normais da malha são recalculadas a cada quadro. A luz
  pintada fica, e só a mudança de orientação clareia ou escurece: o lado que vira
  para a luz acende e o outro cai na sombra.
- **Mechas com física.** Quatro mechas laterais e a franja são cadeias de Verlet
  com casamento de forma (`presenca-fisica.ts`). As raízes seguem o crânio e as
  pontas ficam para trás, passam do ponto e assentam. Com a cabeça inclinada, a
  ponta tende de novo à vertical, pela gravidade. Rigidezes ligeiramente
  diferentes evitam que as mechas balancem em fase.
- **Expressão por região.** A emoção chega primeiro aos olhos (mola firme) e uns
  110 ms depois à boca (mola mais solta, que passa um pouco do alvo). Toda troca
  forte ganha um acento: uma piscada que esconde a troca dos olhos e um pequeno
  movimento de cabeça próprio da emoção (queixo que sobe no riso, que desce na
  raiva).
- **Micromovimento sem período.** Ruído de gradiente em duas oitavas, no lugar de
  senos, para a cabeça, o olhar (deriva de fixação), as sobrancelhas e o corpo.
  O olhar fixo aquieta o corpo. A pálpebra de cima acompanha o olhar para baixo, e
  grandes mudanças de olhar costumam vir com uma piscada.
- **Pálpebras que descem.** A piscada e o olhar semicerrado não dissolvem mais
  uma foto de olho fechado sobre um olho esmagado. Cada pálpebra é uma curva
  (cantos e arcos tirados da malha): a de cima desce trazendo a pele e os cílios da
  arte de olhos fechados, com sombra sobre o globo, e a de baixo sobe ao encontro.
  O olho por baixo continua inteiro e vai sendo coberto. Em 100% o resultado é
  exatamente a arte de olhos fechados. Vale para piscadas, piscadelas, o carinho
  de olhos fechados e o olhar de pálpebra baixa, inclusive com emoção aplicada.
- **Fala.** Coarticulação: no fim de cada sílaba a boca já começa a próxima forma.
  Algumas tônicas levam um aceno curto, e o fim da frase assenta a cabeça.

Tudo continua determinístico, com passo fixo de 1/120 s e a mesma atuação a 30 ou
60 quadros por segundo. Os testes estão em `packages/core/test/anima-presenca-fisica.test.ts`.

O shader também deixou de depender de comportamento indefinido: `pow` com base
negativa (a lágrima) e gaussianas que estouravam em `mediump`/fp16 apagavam o
retrato em GPUs de verdade (NVIDIA por Vulkan, por exemplo).

As próximas melhorias dependem de arte nova (resolução, pálpebras
intermediárias, ângulos da cabeça, camadas). A lista e os prompts estão em
[experimental/ARTE.md](../apps/tanden/src/lib/anima/experimental/ARTE.md#estudo-04--artes-pedidas).

## Experimentar

O ateliê permite testar expressões e movimento sem alterar o humor real.
**Ao vivo** acompanha a expressão atual e mantém a atuação autônoma. O campo
**Dê uma frase a ela** permite observar a atenção durante a digitação e testar
a articulação. O widget, a conversa, o espelho das
cenas e as notificações usam o visual escolhido. O widget continua aceitando
carinho, arrasto, toque longo e duplo clique; Enter ou Espaço abre a conversa.

A animação é limitada a cerca de 30 quadros por segundo; o diretor integra a
física em passos fixos para manter a mesma atuação em diferentes taxas de quadros.
Widget e conversa compartilham a atuação; o ateliê tem um diretor separado.
A animação para com a aba oculta,
o retrato fora da área visível ou a preferência de movimento reduzido/parado.
Sem WebGL, o atlas continua exibindo as expressões; se o arquivo falhar, o SVG
clássico aparece. As imagens são incluídas no app e funcionam offline.

Arte e prompt: [experimental/ARTE.md](../apps/tanden/src/lib/anima/experimental/ARTE.md).
O ateliê é aberto por um diálogo nativo, com foco contido e fechamento por Esc.

## Preparação da malha

`scripts/anima-visual/rig.mjs` aplica o
[Face Landmarker do MediaPipe](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker?tab=Web)
somente às imagens geradas, alinha as poses e triangula a superfície. O modelo
de visão e o WASM **não** são distribuídos no app e não rodam durante o uso.
O JSON resultante já está incluído; não é necessário prepará-lo para compilar.

Para refazer, instale em uma pasta de ferramentas separada
`@mediapipe/tasks-vision@1.3.0`, `delaunator` e Playwright, baixe o
[modelo oficial](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task)
como `face_landmarker.task` nessa pasta e execute, a partir da raiz:

```bash
node scripts/anima-visual/rig.mjs /pasta/ferramentas /caminho/playwright/index.mjs /caminho/chromium
```

O roteiro gera `apps/tanden/src/lib/anima/experimental/face-rig.json` usando
`expressoes.png` e `articulacao.png` como entrada.

Depois, rode `scripts/anima-visual/regioes.py` (numpy, scipy e pillow). Ele
gera `recorte.png` e `fundo.png`, acrescenta vértices na silhueta, no cabelo e no
corpo, refaz a triangulação e grava as regiões por vértice no `face-rig.json`
(versão 3). Pode ser executado de novo sem acumular vértices.
