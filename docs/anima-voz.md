# A voz, as atividades e a ausência da Ânima

Três peças que deixam a conversa com ela mais viva, todas no aparelho e sem
internet:

- **a voz**: um modelo de linguagem pequeno (Gemma) roda no próprio celular ou
  PC e reescreve a fala que o cérebro escolheu, ligada ao que você disse;
- **as atividades**: jogos de verdade e uma história escrita a quatro mãos, em
  tempo real, pelo chat;
- **a ausência**: o que ela manda com o app fechado (o assunto de agora há
  pouco, um convite, uma mensagem com prazo, a cobrança, bom dia) e como ela
  reage quando você volta.

O cérebro ([anima-cerebro.md](anima-cerebro.md)) continua decidindo tudo. O
modelo só dá voz: nunca escolhe ordem, ação, crise, memória ou cobrança.

---

## A voz no aparelho

### Ligar

Configurações → Ânima → Cérebro → **No aparelho**. Escolha o modelo e toque em
**Baixar** (uma vez, de preferência no Wi-Fi). O download continua de onde
parou e o arquivo só é aceito se o SHA-256 bater.

| Modelo | Tamanho | Notas |
|---|---|---|
| Gemma 4 E2B livre (QAT, Q4_0 puro) | 2,6 GB | o padrão: o Gemma 4 sem as recusas ("abliterated" pelo [Heretic](https://github.com/p-e-w/heretic), ARA, KL 0,0056 contra o original), treinado para 4 bits |
| Gemma 4 E2B (Q4_0) | 3,0 GB | o original do Google: às vezes recusa ou lembra que é uma IA |
| Gemma 3 4B (Q4_0) | 2,4 GB | mais irônica, ~3× mais lenta, inventa mais |

Para desligar a voz, volte o Cérebro para **Dela**: o modelo fica baixado (para
liberar o espaço, **Apagar**). Sem o modelo das recusas, a crise continua sendo
do cérebro: a voz nunca entra numa crise (`vozCabe`), e o CVV vem das falas dela.

Medido no PC (6 threads, AVX2): Gemma 4 E2B processa a mensagem nova em ~1 s
(o resto vem do cache) e escreve a resposta em ~0,8 s. Q4_0 é o formato mais
rápido em ARM com `dotprod` (os celulares de 2019 para cá).

### Como funciona

```
mensagem → cérebro (intenção, decisão, rascunho)
         → vozCabe? (conversa solta: sim; ordem, conta, hora, crise, memória, botões próprios: não)
         → pedidoDaVoz: sistema fixo + últimas mensagens + mensagem com uma nota
         → motor nativo (llama.cpp) → limparVoz → passou? mostra; não? tenta de novo; não? o rascunho
```

- **Núcleo** (`packages/core/src/anima/voz.ts`): o catálogo de modelos, quando a
  voz entra (`vozCabe`), o pedido (`pedidoDaVoz`, `pedidoDaAtividade`,
  `pedidoDoRecado`) e a conferência da saída (`limparVoz`, `limparHistoria`,
  `limparFinal`). Testes em `packages/core/test/anima-voz.test.ts`.
- **Motor** (`apps/tanden/src-tauri/src/voz/motor.rs`): uma thread com o
  modelo carregado, fila de pedidos, parada, e solta o modelo da memória depois
  de 4 min parado. Reaproveita o cache (KV) do começo da conversa entre um
  pedido e outro: o sistema é o mesmo, então só a mensagem nova é processada.
- **Comandos** (`src-tauri/src/voz/mod.rs`): `voz_estado`, `voz_baixar`
  (só `https://huggingface.co`, retomada, SHA-256), `voz_cancelar_download`,
  `voz_apagar`, `voz_gerar` (os pedaços chegam por `Channel` enquanto ela
  "digita"), `voz_parar`, `voz_soltar`.
- **Tela** (`apps/tanden/src/lib/anima/voz.svelte.ts` e `SettingsPanel.svelte`).

O modelo mora em `<dados do app>/voz/`, **fora do cofre**: são gigabytes que não
podem ir para a sincronização. É a única exceção à regra "o Rust só escreve no
cofre", e só por pedido explícito da pessoa.

### O pedido

- **Sistema** (estável no dia, para o cache): quem ela é, o jeito de escrever
  (minúsculas, uma ou duas frases, no máximo uma pergunta, sem asteriscos, sem
  "interessante"), assunto sério primeiro acolhe, exemplos de diálogo, o que ela
  sabe de você, falas reais dela do cofre e os limites (CVV 188).
- **Gênero**: a memória conta como você fala de si ("tô cansado", "fiquei
  preocupada", "obrigado"; `votoDeGenero` em `fatos.ts`). Com dois terços dos
  votos, o sistema diz para falar com você no masculino ou no feminino; sem
  votos, não diz nada.
- **Nota** no fim da mensagem: a hora, o humor e o rascunho do cérebro. Palpite
  firme (≥ 90%, mensagem com 4+ palavras, não é resposta a uma pergunta dela) →
  "mantenha a ideia". Palpite fraco → "uma ideia que talvez nem tenha a ver".
  Resposta curta no meio do assunto → sem rascunho. Assunto sério → sem
  rascunho (podia ser irônico) e pedido de carinho direto.

### A conferência

`limparVoz` descarta (e vale o rascunho): quebrou o personagem ("sou uma IA"),
vazou a nota, inglês, colchetes, repetiu a fala anterior, papagaiou a sua
mensagem, copiou um exemplo do sistema (uma palavra marcante, ou cinco
palavras seguidas de uma fala de exemplo que nem você nem o rascunho trouxeram:
o tique "eu sou só um bocado de texto bonito"), ou falou de morte e escuridão
num assunto sério. Limpa: prefixo "ânima:", gestos entre asteriscos, emoji (fica no
máximo um 🖤, e não em duas falas seguidas), o tique do "interessante", eco da
sua mensagem na primeira linha, e corta em três frases.

### Compilar

`llama-cpp-2` compila o llama.cpp junto (CMake). No PC, `.cargo/config.toml`
liga AVX2/FMA/F16C; no Android, `GGML_CPU_ARM_ARCH=armv8.2-a+dotprod+fp16` e a
C++ estática (`android-static-stdcxx`). O CI exporta `ANDROID_NDK` e
`ANDROID_API_LEVEL=24` (o mesmo minSdk do app). Teste local do Android:

```bash
cd apps/tanden/src-tauri
ANDROID_NDK=$HOME/Android/Sdk/ndk/<versão> ANDROID_PLATFORM=android-24 \
  cargo build --release --target aarch64-linux-android --lib
```

---

## Atividades juntos

`packages/core/src/anima/atividades.ts`, testes em
`packages/core/test/anima-atividades.test.ts`.

| Atividade | Como pedir | O que tem de verdade |
|---|---|---|
| forca | "bora jogar forca", "forca?" | palavra com dica no jeito dela, 6 vidas, dica custa uma vida, chute da palavra inteira |
| jogo da velha | "jogo da velha" | tabuleiro com emoji, botões nas casas livres; ela joga com minimax (doce erra às vezes; sem filtro nunca perde) |
| adivinha o número | "adivinha o número" | 1 a 100, mais/menos, "tá quente", provoca chute fora da faixa |
| palavras encadeadas | "palavras encadeadas" | última letra, sem repetir; mede quanto você demora (tempo real) |
| verdade ou desafio | "verdade ou desafio" | perguntas e desafios por intensidade; suas respostas ficam guardadas |
| história | "vamos escrever uma história juntos?" | uma frase cada; "fim" fecha, dá título e salva em `Ânima/Histórias/` |

"Vamos jogar?" (a intenção `jogar` da rede) mostra o cardápio com botões. "Mais
uma" ou "revanche" logo depois recomeça o mesmo jogo; "outro jogo" volta ao
cardápio; "desisto", "parar" ou "chega" encerram (desistir conta ponto para ela).
O placar de cada jogo fica na memória.

**Entra no cérebro antes da rede**, logo depois da crise: com uma atividade
aberta, o que é jogada vai para a atividade; o resto ("kkkk você é muito boa")
segue para a conversa e o jogo continua esperando. Parada por 30 min, some.

**A fala tem duas partes**: a reação (do cofre, com humor e intensidade) e a
parte exata (tabuleiro, palavra, próxima pergunta). Com a voz ligada, o modelo
reescreve só a reação à sua verdade, escreve a próxima frase da história e o
final com o título; a parte exata nunca passa pelo modelo. Os botões das
atividades levam `jogo: true` e aparecem também na conversa (não só no balão).

Ela também **convida**: com o app aberto, de vez em quando, no lugar de uma fala
solta (no máximo a cada 3 h, nunca de madrugada).

---

## A ausência (app fechado)

`packages/core/src/anima/ausencia.ts`. Ao sair do app, a tela entrega ao
agendador do sistema (no Android funciona com o app fechado) o plano inteiro:

| Recado | Quando (depois de sair) | O quê |
|---|---|---|
| assunto | ~40 min | puxa o que vocês conversavam ("e o relatório, saiu?") |
| convite | ~1 h 40 | chama para uma atividade |
| saudade | 2,5 h, 9 h, 26 h, 74 h | as de sempre |
| chamado | 3 h (sem filtro) a 5 h (doce) | "me manda uma mensagem até as 16h45" |
| cobrou | 2 min depois do prazo | "16h45 passou e nada" (só chega se você não abriu) |
| pensamento | ~7 h e ~32 h | algo que ela pensou sozinha |
| bom dia | a manhã seguinte | se a ausência atravessa a noite |

Nenhum recado novo chega de madrugada (23h–8h): vão para a manhã, em fila, com o
bom dia primeiro. Dois recados nunca chegam a menos de 40 min um do outro (a
cobrança, colada no chamado, é a exceção). No máximo um chamado a cada 16 h e um
convite a cada 6 h.

**O recado do assunto** é escrito pela voz enquanto o app está aberto (o modelo
não roda com o app fechado): 75 s depois da última mensagem, se a conversa tem
um assunto de verdade (pela intenção ou pelas palavras: chefe, prova, febre…).
Sem assunto, o modelo inventaria ("e o filme?"), então não escreve. Sem a voz,
o recado vem do cofre pelo assunto (`ausencia.assunto.<assunto>`).

**Na volta** (`voltou`): o plano guardado diz o que já chegou. Chamado no prazo
→ ela comemora (e conta as vezes); atrasado → cobra com o tempo de atraso;
convite recente → "veio jogar forca?" com botão. O plano se apaga.

Limitação conhecida: no Android, tocar na notificação com o app morto abre o app
sem dizer qual notificação foi (o plugin perde o toque no arranque a frio). Por
isso a volta lê o plano guardado em vez do toque.

### Falas

Os grupos ficam no cofre (`node scripts/anima-falas.mjs abrir`): `ativ.*`
(cardápio, convites, cada jogo, história) e `ausencia.*` (assunto por tema,
convite, chamado, cobrou por intensidade, pensamento, bom dia, veio, atrasado,
veiojogar). Variáveis novas: `{letra}`, `{dica}`, `{chute}`, `{casa}`, `{n}`,
`{lo}`, `{hi}`, `{tentativas}`, `{segundos}`, `{rodadas}`, `{lista}`,
`{palavra}`, `{titulo}`, `{hora}`, `{prazo}`, `{tempo}`, `{jogo}`.
