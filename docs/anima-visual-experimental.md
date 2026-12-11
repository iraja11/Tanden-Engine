# Visual experimental da Ânima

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
