# Ânima experimental

Atlas criado com a ferramenta integrada `image_gen` (skill `imagegen`).
Arquivo: `expressoes.png`, 1536 × 1024, seis células de 512 × 512.
Ordem: atenta, cúmplice, riso, severa, triste, olhos fechados.

Referências visuais inspecionadas: `images`, `295a8eg1iuua1.png` e
`Captura_de_tela_20261211_001502.png`, na raiz do repositório. A personagem
gerada é uma interpretação original da identidade gótica/cibernética da Ânima.
O atlas é local; o modo funciona sem rede e não muda as falas ou o cérebro.

## Segundo estudo: articulação

`articulacao.png` foi criado com a ferramenta integrada `image_gen`, usando
`expressoes.png` como referência de identidade. São seis poses de boca:
A, O, E, M/P, F e repouso entreaberto. Os dois arquivos alimentam a preparação
da malha em `scripts/anima-visual/rig.mjs`; não são uma sequência de animação.

Prompt da articulação:

> Use case: identity-preserve. Asset: auxiliary articulation atlas for the SAME adult gothic cybernetic woman in the provided 3x2 portrait atlas. Replace the six expressions with speech articulation poses, maintaining exact character identity, makeup, black lipstick, piercings, tattoos, hair, burgundy lace, camera, light, and near-black background. Use the TOP LEFT neutral portrait as identity and framing reference for ALL six new cells. Maintain 1536x1024 canvas, exact 3 columns x 2 rows of 512px square cells, no gutters. NO head movement, no camera movement, no changes to eyes or brows, only mouth and jaw muscles change. Every cell has aligned eyes, nose and top of head. Sequence top row left to right: 1 mouth open saying AH, lips parted vertically, realistic upper teeth and dark mouth interior; 2 saying OH with a small rounded lip opening; 3 saying EE with horizontally stretched parted lips and upper teeth. Bottom row left to right: 4 lips pressed together saying M or P; 5 upper teeth lightly touching lower lip saying F; 6 relaxed slightly parted lips with small opening, neutral breathing. Anatomy must be natural and photorealistic with intricate believable lip texture and tongue deep inside mouth where visible. No captions, no watermarks, no labels. This is a reusable facial rig texture atlas, keep everything outside the lower face identical across the grid.

## Prompt usado

Use case: stylized-concept.
 Asset type: production facial-expression atlas for an animated desktop companion named Ânima. Generate a single 1536x1024 landscape image divided into EXACTLY 3 columns and 2 rows of equal 512x512 square portrait cells, no gutters, no borders, no text.
 Subject: the SAME original adult gothic cybernetic woman, about 32 years old, in every cell. Mature commanding yet nurturing presence, mischievous and slightly unhinged charisma. Long glossy jet black hair, straight blunt bangs, pale skin with believable pores, sculpted cheekbones, elaborate black wing eyeliner, black lipstick, silver bridge and septum piercings, ornamental black neck and collarbone tattoos, burgundy lace top, subtle cybernetic facial seams and one softly glowing rose-red iris. High-end semi-realistic 3D game character portrait, beautiful cinematic rendering, tactile lace, individual hair strands and jewelry highlights, not a flat illustration.
 Composition: identical fixed camera and pose in all six cells: front-facing head and upper chest, centered face with eyes at 43 percent of cell height, crown at 8 percent, chin at 67 percent, shoulders fill lower quarter. Both eyes visible. No hands. Pure near-black burgundy studio background with soft rose rimlight and cool silver key light. SAME head shape, hair silhouette, framing, anatomy, clothing and lighting across cells. Only facial muscles change.
 Cell order left-to-right top-to-bottom: 1. composed attentive expression, slightly raised eyebrow, lips closed; 2. affectionate knowing asymmetric smirk, softened eyes, lips closed; 3. uninhibited delighted wicked grin showing teeth, eyebrows lifted; 4. stern possessive glare, brows lowered, lips pressed; 5. vulnerable melancholy, lowered mouth corners, moist eyes; 6. SAME as cell 1 but both eyes naturally closed for blinking.
 No labels, no captions, no watermark. Keep exact grid alignment.

## Estudo 04 — artes pedidas

O estudo 04 tira o máximo das duas pranchas atuais com recorte, fundo limpo,
perspectiva, pescoço, respiração e física das mechas. O que ainda limita a
atuação é a arte. Em ordem de ganho:

| # | Arquivo | Para quê |
|---|---|---|
| 1 | `expressoes@2x.png`, `articulacao@2x.png` (3072 × 2048, células de 1024) | Nitidez: o ateliê mostra o retrato a ~1040 px reais, e as células de 512 aparecem ampliadas. |
| 2 | `palpebras.png` (3 × 2) | A pálpebra que desce já é procedural; esta prancha traz o que ela não inventa: o olho fechado sorrindo e os olhares laterais com a pálpebra acompanhando. |
| 3 | `angulos.png` (3 × 2) | Virar a cabeça de verdade (o lado de lá do rosto, a orelha, o nariz de perfil), como os parâmetros de ângulo do Live2D. |
| 4 | `camadas/*.png` | Cabelo de trás, corpo, rosto sem franja e franja separados: as mechas passam a balançar sem arrastar a pele e a renda. |
| 5 | `iris.png` | Íris que realmente se move dentro do olho, sem deslocar pixels das pálpebras. |
| 6 | `expressoes-2.png` (3 × 2) | Mais repertório: surpresa, desdém, sedução, riso de olhos fechados, pensativa e choro contido. |

Regras para todas, iguais às do atlas original: **a mesma personagem original de
`expressoes.png`** (use a célula 1 como referência de identidade, enquadramento e
luz), câmera fixa, olhos, nariz e topo da cabeça nos mesmos pixels da célula 1,
mesmo fundo vinho quase preto, grade exata sem bordas, sem texto e sem marca d'água.
Onde houver recorte, use fundo verde chapado `#00FF00` (o gerador raramente
entrega alfa de verdade) e nada verde na personagem.

### 1. Atlas em alta resolução

> Use case: identity-preserve upscale. Recreate the provided 1536x1024 3x2 facial-expression atlas at 3072x2048 (six 1024x1024 cells, no gutters), keeping every cell's expression, framing, pixel alignment of eyes/nose/crown, lighting, hair silhouette and background identical. Add true detail (skin pores, lash strands, lace threads, jewelry highlights, individual hair strands) instead of sharpening. No text, no watermark.

Faça o mesmo com `articulacao.png`.

### 2. Pálpebras intermediárias

> Use case: identity-preserve. Asset: eyelid states atlas for the SAME adult gothic cybernetic woman of the provided atlas (top-left cell is the identity, framing and light reference). 1536x1024, exact 3 columns x 2 rows of 512px cells, no gutters. NO head, mouth, brow or camera movement; only eyelids and eyes change. Top row: 1 eyelids 35% closed, relaxed; 2 eyelids 70% closed, lashes lowered; 3 smiling closed eyes with lower lids raised and crow's feet, mouth unchanged. Bottom row: 4 eyes looking far left; 5 eyes looking far right; 6 eyes looking down as if reading, upper lids following the gaze. Same makeup, wing eyeliner, glowing rose-red right iris. No text.

### 3. Ângulos da cabeça

> Use case: identity-preserve. Asset: head-angle atlas for the SAME adult gothic cybernetic woman (top-left cell of the provided atlas is the identity reference). 1536x1024, exact 3 columns x 2 rows of 512px cells, no gutters. Neutral composed expression, lips closed, eyes looking at the camera in every cell. Shoulders, torso, lace top and background stay EXACTLY fixed; only head and neck rotate, as one rigid skull with natural neck twist. Hair falls naturally with gravity for each angle. Top row: 1 head turned 20 degrees to her right; 2 straight front (identical to reference); 3 head turned 20 degrees to her left. Bottom row: 4 chin raised 12 degrees; 5 chin lowered 12 degrees; 6 head tilted 12 degrees toward her right shoulder. Same camera, same lens, same lighting direction (cool silver key light from upper left, rose rim light). Photoreal high-end 3D character rendering. No text.

### 4. Camadas

Cinco imagens 1024 × 1024 alinhadas pixel a pixel com a célula 1 ampliada para 1024:

> Use case: layer separation for 2D rigging (Live2D style). Using the provided portrait as the exact pixel-aligned reference (same size, same position), output ONLY the requested layer on a flat pure #00FF00 chroma background, and paint plausible hidden parts so the layer is complete:
> (a) `fundo`: the empty studio background with the woman removed entirely;
> (b) `cabelo-tras`: only the hair that sits behind the head and shoulders, including the hidden part behind the neck;
> (c) `corpo`: neck, shoulders, chest, tattoos and lace top, with no hair over them (paint the skin and lace under the hair);
> (d) `rosto`: head and face without bangs and without front locks (paint the forehead and temples under the bangs), ears and earrings included;
> (e) `franja`: only the bangs and the front locks that fall in front of the face and shoulders.

### 5. Íris

> Use case: identity-preserve. Same portrait reference, 1024x1024, flat #00FF00 background. Left half: both eyes with EMPTY eye sockets showing only the white sclera, wet caruncle and eyelids exactly as in the reference (no iris, no pupil). Right half: the two irises with pupils isolated, perfectly round, slightly larger than visible in the reference so they can move under the eyelids: the left one pale grey, the right one glowing rose-red cybernetic with fine circuitry. No text.

### 6. Mais expressões

Mesmo prompt do atlas original, trocando a ordem das células por:
1. surpresa genuína, sobrancelhas altas, olhos arregalados, lábios entreabertos;
2. desdém assimétrico, um canto do lábio levantado, uma sobrancelha baixa;
3. olhar sedutor de pálpebras baixas, meio sorriso fechado;
4. gargalhada de olhos fechados, cabeça um pouco para trás (sem sair do enquadramento);
5. pensativa, olhos para cima e para o lado, lábios comprimidos;
6. choro contido, olhos marejados, queixo franzido, boca tremendo.

Quando chegarem, coloque em `apps/tanden/src/lib/anima/experimental/` e
rode `rig.mjs` seguido de `regioes.py` (veja `docs/anima-visual-experimental.md`).
