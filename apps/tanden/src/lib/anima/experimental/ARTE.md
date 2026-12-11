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
