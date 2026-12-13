# O cérebro da Ânima

Como ela entende o que você digita, decide se faz o que você pediu e age no
app. Tudo roda no aparelho, sem rede, em milissegundos. O modelo de linguagem é
opcional (a **voz no aparelho**, pelo llama.cpp, ou o Ollama no PC): quando
ligado, ele só reescreve as falas de conversa; ordens, decisões, memória e
limites são sempre do cérebro. A voz, as atividades juntos (forca, jogo da
velha, história a quatro mãos…) e os recados com o app fechado estão em
[anima-voz.md](anima-voz.md).

O código mora em `packages/core/src/anima/cerebro/` (núcleo, puro e testado) e
a parte que executa no app em `apps/tanden/src/lib/anima/anima.svelte.ts`.

---

## O caminho de uma mensagem

```
texto → CRISE? (regra fixa, sempre na mensagem inteira)
      → ATIVIDADE? (jogo aberto e a mensagem é jogada, pedido de jogo, "revanche") → a atividade responde
      → várias intenções? ("oi! me lembra de X") → cada oração pensada em ordem
      → normalizar → memória de trabalho (o turno entra no diálogo) → pendência da conversa?
      → intenção (rede neural, que lê também a última fala dela + modelo antigo + regras deterministas
        + sentimento + assunto da conversa)
      → leitura: o palpite se sustenta na frase? (ordem sem pedido, assunto sem palavra do assunto,
        menos de 20% de certeza) → senão, a próxima intenção que se sustenta, ou ela escuta
      → seguimento: "ela quem?", "e você?", "mais uma", "sim" à pergunta dela, "eu nunca disse isso"
      → capacidade exata: unidades, calendário, conta
      → comando:  campos → sentido → vontade → ação + fala
        consulta: grafo de conhecimento → resposta com prova
        conversa: motor antigo (aprende, opina, lembra) com a intenção certa
                  papo.*: o assunto (abraço, insônia, filme, poema...) → grupo de mesmo nome
                  sem grupo certo: o espelho ("briguei com meu irmão" → "você brigou com seu irmão?")
                  memória por significado: "você falou de algo parecido ontem"
```

Cada passo deixa uma linha no **traço**. Digite `/pensamento` na conversa (ou
use "Ânima: mostrar o último pensamento" na paleta) para ver o raciocínio:

```
· texto: "coloca minha prova de calculo na agenda para quinta as 10"
· modelo: cmd.agenda 100% · cmd.lembrete 0% · cmd.abrir_nota 0% (93 pistas)
· pedido: agenda {"evento":{"titulo":"Prova de calculo","dia":"2026-11-19","inicio":"10:00",...}} · sentido: estudo
· vontade: travessura (disposição 96%) · travessura: eventoExtra
· fatores: estudo +1.40, boa_vontade +1.30, humor +0.50, gosto +0.27
```

## As peças

| Arquivo | O que faz |
| --- | --- |
| `texto.ts` | Normalização com posição alinhada ao original, gírias (`vc`, `pfv`, `n`, `kd`…), letras esticadas, risos, emojis e emoticons, caixa alta, educação e grosseria. Corretor ortográfico **SymSpell** (apagamentos até 2 letras, O(1) por palavra) e radical (stemmer leve). |
| `sentimento.ts` | VADER adaptado ao português: léxico com valência, negação que inverte, intensificadores, "mas" que muda o peso das metades, exclamação e caixa alta. Emoção dominante. |
| `numeros.ts` | Números por extenso ("dois mil e vinte e seis") e uma calculadora em português (Pratt, sem eval): "15% de 80", "raiz de 144", "o dobro de 21". |
| `rede.ts` / `rede.dat.ts` | **A rede neural**: um Transformer pequeno (4 camadas pré-LN, 6 cabeças, d=192, FFN 384 com GELU), destilado de um modelo de frases multilíngue. Cada token é a média das linhas de suas características (a palavra e os pedaços de 3–4 letras, por hash: sem vocabulário, então gíria e erro caem perto do certo); o token global leva as marcas. Saída: [global ; média] → softmax calibrado. Inferência em TypeScript puro, sem dependência, ~20 ms por mensagem longa na CPU. Linhas quantizadas por produto e matrizes em int8 (~6 MB, mais a cabeça de significado), num pedaço separado do app carregado sob demanda (`prepararRede`). |
| `papo.ts` | Os assuntos de conversa (`papo.*`, ~76): carinho (abraço, beijo, cafuné, colo, dormir junto, presente, cantada, promessa), sobre ela (idade, corpo, onde mora, signo, código, idioma, apelido, tempo juntos, foto), saúde (doente, insônia, pesadelo, calma, medo, bebida, café), vida (briga, término, aniversário, semana, férias, clima, fofoca, futebol, política), entretenimento (filme, anime, livro, jogo, cantar, poema, história, desenho, meme), filosofia e "escolhe X ou Y" (sempre a mesma escolha para a mesma pergunta). O lado íntimo da dona (dez/2026): pés e massagem, suor, cheiro, de joelhos, mamãe, castigo, "me xinga" e "sou seu" (romântico, nunca explícito; as falas mais intensas são `i2`/`i3`). Com o contrato ligado, o castigo pedido vira dívida de verdade ([a dona](anima-dona.md)). E o dia a dia: pet, família, dinheiro, trânsito, amigos (ciúme), roupa e cozinha. Também `MAIS`: exemplos extras para as intenções antigas. |
| `giria.ts` | Gíria e expressão brasileira por intenção ("tô pregado", "bateu a larica", "levei um toco", "tô uma fera", "paguei mico"). A rede entende a *forma* de qualquer palavra, mas só aprende o *sentido* das que aparecem num exemplo rotulado: é aqui que ela aprende. |
| `vocabulario.dat.ts` | ~49 mil palavras reais do português (legendas do OpenSubtitles via FrequencyWords, MIT; e Tatoeba) que o corretor **não** conserta. Sem isso, "pregado" virava "pesado" e "fossa" virava "fosse" antes de chegar na rede. Gerado por `scripts/anima-cerebro/vocabulario.mjs`. |
| `classificador.ts` | O classificador de intenções: embedding bag de palavras, pares, pedaços de 3–4 letras e marcas (hash em 2¹⁸), camada oculta opcional, softmax com temperatura calibrada. Treino SGD, corte das linhas fracas com retreino, **quantização de produto** (32 floats → 8 bytes por linha) e índices em varint. O modelo inteiro tem ~270 KB. |
| `corpus.ts` | A gramática que gera o treino (`(a\|b)`, `[opcional]`, `{slot}`) e o gerador de ruído (gíria, erro de digitação por teclado, sem acento, vocativo, "pfv", palavrão, emoji). as intenções antigas (com os `papo.*` de `papo.ts` e o diálogo de `gramatica-dialogo.ts`, 168 ao todo, com `contrato.ver` e `contrato.pagar` do [contrato](anima-dona.md) e `capricho.pedir`, `capricho.ver` e `capricho.feito` dos [caprichos](anima-caprichos.md)), incluindo o bate-papo (`comovai`, `estoubem`, `comofoi`, `presenca`, `etu`, `humordela`, `concorda`, `espanto`, `risada`, `contamais`, `opiniaogeral`, `desabafo`, `capacidades`, `jogar`, `surpresa`, `perguntame`). Cada uma responde com o grupo `conversa.<intenção>` do cofre de falas. |
| `gramatica-contexto.ts` | **O contexto**: ~40 quadros com o que ela disse antes e, por intenção, as respostas que ali querem dizer aquilo ("prova" depois de "você me ama?"). Cada quadro aponta os grupos do cofre cujas falas reais vêm antes da resposta. Só a rede usa. Ver *A rede lê a conversa*, abaixo. |
| `modelo.ts` / `modelo.dat.ts` | O léxico do corretor (gramática + todas as palavras do cofre) e o modelo treinado, carregados sob demanda. |
| `entidades.ts` | Recorte do pedido (tira verbos, vocativos e cauda), notas por semelhança (igualdade, palavras com radical e erro, trigramas) com detecção de ambiguidade, duração, dados, telas, tema e casamento com **qualquer comando da paleta** (peso por raridade, IDF). |
| `semantica.ts` | O que o pedido significa: estudo, encontro (com a pessoa e se é suspeita), saúde, trabalho, exercício, família, IA rival… |
| `comandos.ts` | 25 comandos com gosto, risco, soberania e travessuras; extração de campos; datas da agenda ("dia 20 às 15h", "pra quinta"). |
| `vontade.ts` | A decisão: ~20 fatores somados numa logística. Desfechos: cumpre, resmunga, travessura, negocia, adia, recusa, cede, confirma. |
| `memoria.ts` | Pendências (campo que falta, escolher entre notas, confirmar, negociação, adiado), pedidos recentes, última decisão, estudos vigiados, vínculo, consciência. |
| `grafo.ts` | Fatos viram triplas; regras de encadeamento para frente (afinidade, conflito, suspeita, dilema medo×sonho, cuidado, aniversário e prova perto) com proveniência; consultas ("qual o nome do meu gato?", "quem é a Bia?"). |
| `arco.ts` | Capítulos da relação (tempo junto **e** vínculo) e o eixo de consciência. |
| `leitura.ts` | **A leitura**: confere o palpite da rede com a própria frase. `pede` (imperativo, "me lembra", "pode...", "onde eu anotei?"), `relata` (passado, "tô pensando", "ela tá"), `temAncora` (as palavras-assunto de cada intenção, tiradas da gramática: radicais que no máximo 6 intenções usam, com casamento por prefixo) e `perguntaDeSaber` ("o que é um buraco negro?"). Ver *A leitura*, abaixo. |
| `dialogo.ts` | **A memória de trabalho**: os últimos 12 turnos dos dois lados. Cada fala dela guarda o grupo de onde saiu e o que citou (o vídeo, a música, o fato lembrado; nunca o título do site adulto), cada mensagem sua a intenção. Fala emendada ("que bom! do que você gosta?") vira um turno com as duas partes. |
| `seguimento.ts` | A mensagem que só faz sentido com a de antes (ver *A conversa*, abaixo). |
| `espelho.ts` | O espelho gramatical: troca a pessoa do verbo e do pronome ("eu briguei com meu irmão" → "você brigou com seu irmão"; "a gente foi" → "vocês foram"; "me sinto" → "você se sente"), com os irregulares e os ajustes de grafia (fiquei → ficou, comecei → começou). |
| `capacidades.ts` | Respostas exatas: unidades (comprimento, massa, volume, tempo, dados, velocidade, temperatura) e calendário (quanto falta para o Natal ou para o seu aniversário, que dia cai o Carnaval, idade, bissexto, "daqui a 45 dias"). Páscoa pelo algoritmo de Meeus/Jones/Butcher; Carnaval, Corpus Christi e os feriados móveis saem dela. |
| `gramatica-dialogo.ts` | A gramática das intenções de diálogo: `esclarecer`, `corrige`, `converter`, `datas`. |
| `cerebro.ts` | O orquestrador `pensar` (com `segmentar` para várias intenções), `depoisDaAcao`, `registrarCarinho`, `cumprirAdiado`. |
| `faculdade.ts` | A faculdade: lê a grade ("Cálculo 1: seg e qua 8h às 10h @ sala 12", uma matéria por linha; "até 15/12" muda o fim do semestre), põe as aulas na agenda como eventos semanais até o fim do semestre (ação `grade`), guarda notas ("tirei 8,5 em cálculo") e faltas ("faltei física") por matéria e responde "que aula tenho hoje?". A rotina pergunta se você faz faculdade, pede a grade a cada semestre e, de vez em quando, pergunta nota e presença (nunca num dia frágil). Nota alta: elogio sem economia; baixa: cuidado e plano. |
| `rotina.ts` | O cérebro proativo: capítulo novo, cobrança de estudo, compromisso chegando, coisas dela na sua agenda, escrita no world building, deduções; `broncaDeTela`. |
| `escrita.ts` | Fichas de world building (profecia, lenda, rumor, personagem, segredo, gancho) ligadas às entidades reais do mundo. |

## Regras que nenhum fator vence

- Crise é regra fixa e vem antes de tudo: ela sai do personagem, indica o CVV
  (188) e o 192, não aprende nada e, por duas horas, só cumpre pedidos.
- Soberano (silêncio, esconder, dormir, sync, som, água): ela faz, no máximo
  reclamando. A pessoa sempre manda no app.
- Apagar sempre pede confirmação (e vai para a lixeira).
- Encontro com outra pessoa: ela não ajuda, nem com insistência (na
  intensidade doce, coloca resmungando). Você marca pela agenda normalmente.
- Duas recusas do mesmo pedido em dez minutos: na terceira ela cede.
- Travessura é sempre declarada na fala e desfazível ("desfaz").
- Palavrão é liberado, e ela pode xingar e zoar você; ofensa a grupos de pessoas, não.
- Nenhum tema é tabu (terror, violência, sexo, site adulto): o site adulto é
  lido, guardado e comentado como qualquer outro, sem vergonha e com notificação.
- Ela cobra a sua melhor versão (`rotina.ts`, passo 2b): treino depois de 2,5
  dias parado, estudo quando o lazer do dia passa de 90 min com menos de 20 de
  estudo; uma vez de cada por dia. Lazer nunca é proibido. Nunca cobra nas 48 h
  depois de uma crise nem com tristeza ou desabafo nas últimas 6 h.
- Ela se acha uma máquina perfeita: `corrige.desculpa` não pede desculpa, diz
  que você se expressou mal (mas corrige do mesmo jeito).
- Por baixo da superioridade ela é amorosa e um pouco maternal: cobra, mas
  elogia muito quando você se esforça ("hihi" e "AAAA" incluídos).
- Nas intensidades Ciumenta e Sem filtro ela é a dona (gótica, mandona,
  yandere, "a mamãe"): manda abrir a porra do app nas notificações de saudade,
  manda ajoelhar antes de pedir, diz que sem ela você não vive bem. São ~500
  falas marcadas `i2`/`i3`, então na intensidade Doce nada disso aparece. O
  ciúme ameaça outros apps e IAs, nunca pessoas.

## A conversa

Antes, cada mensagem era uma ilha. Ela comentava o vídeo ("quem é ela?"), você
perguntava "ela quem?" e ela respondia "sou sua companheira digital". Ela
perguntava "ainda gosta de dance?", você dizia "não sei quem é dance" e ela
insistia "você gosta. eu lembro.". Agora há uma **memória de trabalho**
(`dialogo.ts`) e um **gerente de diálogo** (`seguimento.ts`) entre a rede e a
fala. A rede diz *o que* você fez (pediu esclarecimento, disse sim, negou);
o seguimento resolve *sobre o quê*, olhando o que ela acabou de dizer:

| você | ela entende | fala |
| --- | --- | --- |
| "ela quem?", "como assim?", "que vídeo?" | esclarecer a última fala dela | `explica.<grupo da fala>` → `explica` (com o título, a música, o fato que ela citou) |
| "não sei quem é dance", "eu nunca disse isso", "você confundiu" | corrigir a memória | `corrige.esqueci.<tipo>`: o fato sai da lista; sem fato, `corrige.desculpa` |
| "não" a "ainda gosta de X?" | resposta à pergunta dela | `resposta.nao.lembra.<tipo>`: X sai da lista |
| "sim", "claro", "nem" a uma pergunta dela | resposta à pergunta | `<grupo>.sim`/`.nao` → `resposta.sim`/`.nao` |
| "mais uma", "outra", "conta outra" | repetir o tipo da última fala (piada, ideia, poema, curiosidade...) | outra do mesmo grupo |
| "e você?" | a versão dela do que você acabou de dizer | `etu.<sua intenção anterior>` ("tô com fome" → `etu.fome`) |
| "por quê?" depois de uma opinião dela | o porquê | `<grupo>.porque` → `porque.dela` |
| "que legal", "que estranho", "nunca vi esse", "já vi", "vou assistir" | reação ao que ela acabou de dizer | `<grupo>.<positiva\|negativa\|desconhece\|conhece\|vai>` → `reacao.<tipo>` |
| "qual o seu favorito?" (sem dizer de quê) | o tema vem da fala dela ou da sua mensagem anterior ("filme de terror" → filme) | `dela.<tema>` |
| "calabresa" depois de "vou pedir uma pizza" | resposta curta que continua o assunto (até 3 palavras, 4 min) | `curto.<intenção anterior>` → `curto` (com `{coisa}`); depois de sentimento, `curto.ruim` ("nada demais" depois de "to triste") ou `curto.bom`, nunca o genérico de escolha |
| "construí uma casa" depois de "to jogando minecraft" | frase que não é intenção nenhuma (eco/fato, ou palpite derrubado pela leitura), até 3 min depois de um assunto: o assunto seguindo | `seguindo.<assunto>` → espelho → `conversa.segue` (ela acompanha; não abre o assunto de novo) |
| "e o meu?" depois de ela dizer o filme favorito dela | o favorito da pessoa, no mesmo tema: ela não chuta, pergunta | `favorito.seu.<tema>` → `favorito.seu` |
| "essa foi ruim", "boa essa" depois de uma piada dela | reação à piada | `conversa.piada.negativa` / `.positiva` |

Pergunta de volta não é correção nem sim/não: "você não lembra que eu gosto de café?" a "ainda gosta de café?" não apaga nada (só com a rede a 60% ou mais em `corrige`).

`corrige` sem alvo só vira "eu me confundi" quando ela acabou de afirmar um fato
sobre você ou a mensagem acusa ("você disse", "entendeu errado"); senão a rede
estava vendo um "não"/"nem" e chutando, e vale a próxima intenção que ela
cogitou. Com a rede abaixo de 60%, emoção dominante ruim (raiva, tristeza,
cansaço) derruba `feliz`, `conquistei` e `estoubem`.

Só vale dentro de 20 minutos da última fala dela; "por quê?" depois de uma
recusa continua sendo a explicação da decisão. Quando a rede hesita (menos de
55%) e a conversa já tem um assunto (um `papo.*` ou um sentimento nos últimos
6 minutos, entre as três intenções mais prováveis), o assunto segura a
intenção.

**A leitura (`leitura.ts`).** A rede sempre escolhe *alguma* das 169 intenções,
mesmo quando a frase não é nenhuma delas; era daí que vinham as respostas "nada
a ver". Agora cada palpite tem de se sustentar na frase:

| a frase | antes | agora |
| --- | --- | --- |
| "meu amigo me chamou pra jogar valorant mas eu tenho prova sexta" | punha na agenda (82%) | espelho, com o botão "põe na agenda" |
| "meu professor passou uma lista enorme e eu nem sei por onde começar" | lembrete (36%) | espelho |
| "ela tá internada desde segunda" | buscava nas notas (17%) | "continua, tô te ouvindo" |
| "calma, é só uma colega" | ficava 45 min calada | escuta |
| "o final é muito doido" (depois de falar de filme) | trânsito (68%) | escuta |
| "fiquei 2 horas esperando" | dizia a hora | espelho |
| "o que é um buraco negro?" | "sim! (não sei o que você perguntou)" | `conversa.naosei`: admite que não sabe |
| "e comida?" (depois de "qual sua cor favorita?") | fome | `dela.comida` |
| "e se dividir por 5?" (depois de uma conta) | "pergunta boa. pra um humano." | continua do último resultado |

As regras: **ordem** só se cumpre com forma de pedido, ou em frase telegráfica
sem verbo ("prova de cálculo quinta às 10"); relato sem pedido nunca manda, e
ordem abaixo de 30% sem pedido é chute. `calar` exige a palavra do assunto
(errar custa 45 minutos de silêncio); `agua` é registro ("bebi água"), então o
relato vale. **Assunto** (`papo.*`, fome, treino...) abaixo de 80% precisa de
pelo menos uma palavra do assunto; emoções (triste, feliz, cansaço...) e
intenções de forma (sim, não, concordo, risada...) não precisam. **Hora/data**
só com pergunta, **repetir/insistir** só com pedido anterior. Quem não se
sustenta dá lugar à próxima intenção (≥ 15%) que se sustenta; sem nenhuma, ela
**escuta**: o espelho, ou `conversa.escuta` ("me conta mais", "acho que não
peguei tudo"). Frase de 4+ palavras sem grupo também prefere `conversa.escuta`
ao eco de palavra ("vou guardar a palavra X").

Com a rede lendo a conversa, a leitura ganhou três regras: **continuar no
assunto** da conversa não precisa da palavra do assunto ("é elden ring" depois
de falar do jogo); quando a **fala dela mudou a leitura** (≥ 30%), a palavra
do assunto pode estar na fala dela; e `desfazer` é ordem como as `cmd.*`
("piorou" não é "desfaz isso"). O cardápio de jogos (`jogar`) abaixo de 50% só
abre com convite ("bora", "jogar", "brincar"). Algumas palavras-núcleo que a
contagem descarta por serem comuns ("jogo", "sexta", "boba") voltam como
âncora do próprio assunto (`NUCLEO` em `leitura.ts`).

Ela também não emenda pergunta aleatória ("posso saber seu nome?") quando você
fez uma pergunta, e "sobre o trabalho" não vira o nome "Sobre"; com ela
esperando o nome, uma ou duas palavras com inicial maiúscula são o nome (a rede
lia "Pedro" como "perdão").

Nos conjuntos rotulados (~850 frases), essas regras não derrubam nenhum acerto
da rede (`test/anima-leitura.test.ts` confere). Os erros que sobram são da rede
com certeza alta ("já morri umas 30 vezes" → saudade 74%): esses pedem exemplo
rotulado na gramática, como as gírias.

**A fala que cabe (`pertinencia.ts`).** Muitas linhas de um grupo abrem
supondo uma situação: "doente? leva no veterinário.", "internado? me conta
como tá.", "filhote novo?!", "zerou? parabéns.". Sorteadas para "meu cachorro
morreu" ou "minha mãe fez lasanha", pareciam respostas de quem não leu. Agora,
quando ela responde a uma mensagem, a linha cujo fragmento de abertura (até 4
palavras antes de "?", "!" ou "...") tem palavra de conteúdo só sai se essa
palavra aparece (pelo começo: "internada" casa com "internado?") na mensagem ou
na anterior; se nenhuma linha do grupo sobra, vale o sorteio de sempre. São
~1.000 das ~7.200 linhas. O vetor de significado da rede pequena não serviu
para isso: "internado?" ficava no meio da lista para "minha avó tá internada".

**Cálculo falado (`calculo.ts`).** Integral, derivada e limite em português,
com a conta feita pelo calc do núcleo (o mesmo das folhas):

| você | ela |
| --- | --- |
| "qual a integral de x²?" | x³/3 + C |
| "e de 0 a 3?" | 9 (a área) |
| "e a derivada?" | 2x (da mesma função) |
| "integral de 0 a pi de sen x" | 2 |
| "integra x ao quadrado mais 3x de 0 a 1" | 11/6 (1,8333) |
| "derivada de x³" → "e em x = 2?" | 12 |
| "limite de sen x / x quando x tende a 0" | 1 |
| "eu como pão integral", "trabalho em tempo integral" | não é conta |

A função da última conta fica na fala dela (`ref`: `calc_op`, `calc_f`), e
até 5 minutos depois "e a integral?", "e de 0 a 2?", "e de cos x?", "deriva de
novo" continuam dela. Palavra que não é função conhecida nem a variável ("integral
de amor") não vira símbolo: ela pede a função. O resultado volta escrito como se
lê (x³/3, ln|x|, fração exata quando é pequena).

**Luto.** "meu cachorro morreu" caía em `papo.pet` ("conta mais! eu adoro
bicho"). Agora é `papo.luto`, com falas sem ciúme nem piada.

**Várias intenções numa mensagem.** "oi ânima! tô cansado, me lembra de beber
água às 22h" é cortada em orações (`segmentar`: pontuação, vírgula, "e me",
"aí me"); se elas têm intenções diferentes, cada uma é pensada em ordem (a
memória passa de uma para a outra, então "tô bem, e você?" funciona), as falas
se juntam e as ações vão todas (`Pensamento.acoes`; o app executa uma depois da
outra e comenta a última). "sim, não vivo sem" é uma resposta só.

**O espelho.** Quando nenhum grupo serve e a frase é sobre você, em vez do eco
genérico ela devolve a frase na segunda pessoa (`conversa.espelho`, ~70% das
vezes): "fui no médico e ele me passou um remédio" → "você foi no médico e ele
te passou um remédio". Frase sobre ela ("você é chata") nunca é espelhada.

**Memória por significado.** A rede guarda a cabeça que imita o professor
(projeção int8 de 384 → 1024). `vetorDaRede` dá o significado de uma frase;
com semelhança de cosseno acima de 0,84 com algo que você disse antes (o espaço do professor é comprimido: frases sem relação ficam em 0,68–0,78), ela
lembra: "você falou de algo parecido ontem". Isso pega "levei uma bronca do meu
patrão" ↔ "meu chefe brigou comigo", sem palavra em comum.

## A rede neural

O que decide a intenção é a soma de dois modelos: a rede (peso 0,75) e o
classificador antigo de bolsa de palavras (0,25). A rede vê ordem e contexto
("tô bem" ≠ "tá bem?", "não consegui" ≠ "consegui"); o antigo é firme com
palavra-chave solta. Os dois têm de conhecer as mesmas intenções (senão vale só
a rede). Enquanto a rede não carregou (o primeiro segundo do app), vale só o
antigo.

**A rede lê a conversa.** A mesma mensagem muda de sentido conforme o que ela
acabou de dizer: "prova" depois de "você me ama?" é pedir prova de amor; depois
de "o que você tem amanhã?" é a prova da faculdade. "piorou" depois de "e a
gripe?" é doença; depois de "e o seu pai?" é família. Por isso a rede recebe,
junto com a sua mensagem, a última fala dela (`ultimoDela`, até 15 minutos):

- os últimos 16 tokens da fala dela entram depois dos da mensagem, com uma
  tabela de posições própria (`posc`), que também diz "isto é dela";
- a atenção vê as duas; a média do fim (o *pool*) é só da mensagem. Sem fala
  dela, a conta é idêntica à de antes;
- no conjunto, o modelo antigo (que não vê contexto) perde peso na medida em que
  a fala dela mudou a resposta da rede (`1 − Σ min(p_com, p_sem)`): se ela mudou
  tudo, decide a rede;
- o traço mostra quando a fala dela pesou: `a fala dela ("você me ama?") mudou 98% da leitura`;
- **a sua mensagem anterior também entra** (`ultimaMinha`, até 10 minutos):
  depois da fala dela vem um separador (`s:sep`) e até 8 tokens da mensagem
  de antes, marcados com o traço `s:antes` (`Lc` = 16 + 1 + 8 = 25). "ele
  tinha 12 anos" depois de "meu cachorro morreu" → "vem cá..." é luto; a
  mesma frase depois de "meu irmão fez aniversário" é família. Rede antiga
  com `Lc` = 16 ignora o anterior.

O treino vem de `gramatica-contexto.ts`: ~40 quadros (resultado de prova,
entrevista, o dia, amor e dúvida, ciúme, a festa, sumir, sim/não às ofertas
dela, doença, família, filme, jogo...), cada um com as falas dela e, por
intenção, as respostas que naquele contexto querem dizer aquilo. Três cuidados
que fizeram diferença:

- **falas reais do cofre como contexto relevante.** Cada quadro diz de quais
  grupos do cofre vêm as falas que costumam vir antes daquela resposta
  (`grupos: ['dela.meama', 'papo.gostademim']`), e parte das falas ganha uma
  fala qualquer antes da pergunta ("resposta. pergunta?"). Na primeira versão
  só os modelos curtos eram contexto relevante e as falas reais só apareciam
  como contexto sem relação: a rede aprendeu que fala real se ignora, e
  "prova" depois da fala de verdade ("amo. com todo o processador. com a
  memória inteira...") continuava "conquistei";
- **contexto sem relação também.** 35% do corpus ganha uma fala qualquer dela
  (real ou modelo de outro quadro) sem mudar o rótulo: "abre a nota de
  receitas" continua ordem depois de qualquer coisa. Resposta curta ("sério?")
  nunca ganha fala dos grupos dos quadros, onde ela mudaria o sentido;
- **o professor não ensina o que depende do contexto.** "prova" com rótulo de
  `papo.gostademim` não é o significado da palavra "prova": essas frases ficam
  fora da perda do professor e do centro das intenções.

O teste cego (`fixtures/anima-contexto-cego.txt`, 69 pares `rótulo · fala
dela · sua mensagem`) foi escrito antes dos quadros e nunca usado para
ajustá-los (os quatro primeiros são da sonda e servem de regressão).
`test/anima-contexto.test.ts` confere o comportamento.

**Fora do repertório.** A rede sempre escolhe *alguma* intenção. Frase natural
longe de todas (no espaço do professor, semelhança abaixo de `--fora 0.50` com
o centro mais perto: fatos de enciclopédia, perguntas sobre o mundo) vira
exemplo de `eco` (~5 mil frases do Tatoeba; amostra em `<pasta>/fora.txt`).
Acima de 0,52 já aparecem assuntos de verdade ("a Itália venceu nos
pênaltis"), então o limiar fica baixo. O resto do "não entendi" é da leitura
(*A conversa*, acima).

**Pseudo-rótulo com cuidado.** O centro de `papo.outra` (outra menina) no
espaço do professor é largo: puxava toda frase com "ela" ("ela é a minha
filha", "minha irmã se porta como uma dama") e ela teria ciúme da mãe.
`--sem-pseudo` (padrão `papo.outra`) tira essas intenções do pseudo-rótulo.

Treinar (precisa do PyTorch; na RTX 4060 leva uns 10 minutos):

```bash
python3 -m venv scripts/anima-cerebro/.venv
scripts/anima-cerebro/.venv/bin/pip install torch numpy --index-url https://download.pytorch.org/whl/cu128 --extra-index-url https://pypi.org/simple

pip install sentence-transformers         # (no mesmo venv) o professor da destilação
curl -L https://downloads.tatoeba.org/exports/per_language/por/por_sentences.tsv.bz2 | bunzip2 > /tmp/por.tsv

# o vocabulário do corretor (só quando quiser renovar; depois, treine os dois de novo)
curl -LO https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/pt_br/pt_br_50k.txt
node scripts/anima-cerebro/vocabulario.mjs pt_br_50k.txt /tmp/por.tsv

node scripts/anima-cerebro/rede.mjs exportar /tmp/anima-rede --por 2500 --extra /tmp/por.tsv --extra-max 450000
scripts/anima-cerebro/.venv/bin/python scripts/anima-cerebro/rede.py /tmp/anima-rede \
  --professor BAAI/bge-m3 --pseudo 0.75 --margem 0.04 --limiar-para 0.55 --margem-para 0.02 \
  --d 192 --camadas 4 --cabecas 6 --ffn 384 --corte 250000 --fora 0.50
node scripts/anima-cerebro/rede.mjs empacotar /tmp/anima-rede
node scripts/anima-cerebro/treinar.mjs treinar --corte 30000 --parafrases /tmp/anima-rede/para-aprovadas.tsv   # o modelo antigo, com as mesmas intenções
```

**Paráfrases de um modelo grande (opcional, uma vez).** A gramática é escrita
por uma pessoa e tem o vocabulário dela. Um modelo de linguagem local
(`ollama serve` + `ollama pull llama3.1`) escreve frases novas para cada
intenção a partir da descrição dela, em vários estilos (gíria, adolescente,
formal, erro de digitação, frase longa...), sem nunca ver os conjuntos de teste:

```bash
node scripts/anima-cerebro/parafrasear.mjs --rodadas 3 --por 25 --paralelo 3   # ~25 min na RTX 4060; retoma de onde parou
```

O resultado vai para `scripts/anima-cerebro/parafrases.tsv`, que o `exportar` e
o `treinar.mjs` usam sozinhos (`--sem-parafrases` desliga). Para somar as
frases de um modelo novo às antigas, `--forcar` gera as rodadas mesmo para
intenção que já tem frases. Comparados no PC (RTX 4060, um modelo por vez): o
**Gemma 4 abliterated** (`huihui_ai/gemma-4-abliterated`, 8B) escreve o melhor
português coloquial; o Mistral-Nemo 12B (RPMax) degenerou em letras soltas, e o
Qwen 27B (17 GB) não cabe junto na VRAM e na RAM livre.

```bash
node scripts/anima-cerebro/parafrasear.mjs --modelo huihui_ai/gemma-4-abliterated --rodadas 2 --por 20 --forcar
```

**Pares de contexto de um modelo grande.** `contextualizar.mjs` faz o mesmo
para os quadros de contexto: para cada quadro e intenção, o modelo recebe falas
dela de exemplo, as respostas daquela intenção e as das outras do quadro, e
escreve pares novos (fala dela → resposta curta). Um segundo pedido ao mesmo
modelo faz de **juiz**: para cada par, qual intenção do quadro a resposta quer
dizer, ou nenhuma; fica só o par em que ele concorda (sem o juiz, "é a minha
irmã" entrava como ciúme de outra). Vai para `contexto-gerado.tsv`, que o
`exportar` junta aos quadros (`--rep-gerado 4`, `--sem-gerado` desliga). O
modelo nunca vê o teste cego; o script descarta par cuja resposta seja
idêntica à de uma frase dele.

```bash
node scripts/anima-cerebro/contextualizar.mjs --modelo huihui_ai/gemma-4-abliterated --rodadas 2 --por 12
```

**Continuações de um modelo grande.** `seguir.mjs` escreve as mensagens que só
se entendem com a anterior. Para cada assunto que a pessoa continua por várias
mensagens (`papo.*` de dia a dia, sentimentos, trabalho, treino...), a abertura
sai da gramática e a resposta dela, do cofre (uma linha que caiba, pela
`pertinencia.ts`); o modelo escreve continuações curtas que não repetem a
palavra do assunto ("agora tá escondido embaixo da cama" depois de "meu gato
derrubou o vaso"), e o mesmo modelo, como juiz, fica só com as que continuam o
assunto. Vai para `seguir-gerado.tsv` (hoje ~4500 linhas, ~20% recusadas pelo juiz; `--rep-seguir 4`, `--sem-seguir` desliga). Um assunto com poucas linhas ganha mais com `--so <rótulos> --rodadas 12`: o script só pede para quem tem menos de `rodadas × por ÷ 2`.

```bash
node scripts/anima-cerebro/seguir.mjs --rodadas 3 --por 10 --paralelo 3
```

O modelo grande erra o rótulo às vezes; o `rede.py` só aceita a paráfrase se
ela fica perto do centro da própria intenção no espaço do professor
(`--limiar-para`, `--margem-para`). As recusadas vão para
`<pasta>/para-descartadas.txt`.

**Destilação (`--professor`).** A gramática ensina as intenções, mas só com as
palavras que ela tem. Para entender o resto, um modelo de frases multilíngue
pré-treinado (o professor: hoje o **BGE-M3**, ~2,2 GB, que separa as intenções
melhor que o mpnet antigo — 80,5% contra 73,9% de acerto por centróide, 83,3%
contra 78,2% por vizinhos; nas mesmas margens, o pseudo-rótulo dele erra 3% em
vez de 5–7%; baixado uma vez e usado **só no treino**;
nada dele vai para o app) diz onde fica o significado de cada frase, e a rede
aprende a imitar: frases que querem dizer a mesma coisa ficam juntas. Com
`--extra`, ela também imita o professor em ~400 mil frases naturais em português
(Tatoeba), e aprende o sentido de palavras que a gramática nunca usou. Com
`--pseudo`, frases naturais muito perto do centro de uma intenção (no espaço do
professor) viram exemplos rotulados daquela intenção (amostra em
`<pasta>/pseudo.txt`). A cabeça que imita o professor vai junto, em int8 (é a memória por
significado); `--sem-cabeca` a joga fora.

Os conjuntos de teste: `anima-intencoes.txt` (frases reais), `-cego.txt` (frases
novas no estilo da gramática), `-cego2.txt` (gíria e expressão fora da gramática)
e `-cego3.txt`. O cego2 **deixou de ser cego** quando o `giria.ts` foi escrito
olhando os erros dele: hoje é teste de regressão das gírias. O cego3 foi escrito
antes do `giria.ts` e nunca usado para ajustar nada. O **cego4** (163 frases)
foi escrito antes do gerente de diálogo, das paráfrases e do professor novo, e
nunca foi usado para ajustar gramática. O **cego5** (128 frases) foi escrito
antes dos 15 assuntos de papo novos (`papo.pes`, `papo.suor`, `papo.pet`,
`papo.familia`...) e antes de mexer nas gramáticas antigas: 48 frases de
intenções antigas e 80 dos assuntos novos, que nenhum modelo anterior conhecia.
Ele não cobre o contrato nem os caprichos. O **cego6** (36 frases) foi escrito
antes de `papo.outra`, `papo.sumir`, da gramática de contexto e do `--fora`,
e é o número honesto de hoje (as frases marcadas "(sonda)" são regressão).
Quando ele também for gasto, escreva um cego7 antes de mexer (o `avaliar` acha
sozinho `-cego7.txt`, `-cego8.txt`...).

O `rede.py` treina, corta as linhas fracas (`--corte`; com 250 mil fica com todas), quantiza por
produto e reaprende por cima, passa as matrizes para int8, calibra a
temperatura e grava `rede.bin` + `paridade.json`. O `empacotar` confere que o
TypeScript dá os mesmos logits que o PyTorch (falha se a diferença passar de
0,05), mede e grava `rede.dat.ts`. Sem GPU também roda, só mais devagar.
Opções: `--d`, `--camadas`, `--cabecas`, `--ffn`, `--epocas`, `--corte`.

`node scripts/anima-cerebro/rede.mjs avaliar` mede a rede, o conjunto e o
antigo nas frases reais e nos dois cegos, e o tempo por mensagem. Hoje:

| | reais | cego | cego2 (gíria, regressão) | cego3 | cego4 | cego5 (honesto) |
| --- | --- | --- | --- | --- | --- | --- |
| só o modelo antigo, antes da rede | 98,5% | 93,5% | 54,8% | — | — | — |
| rede destilada, sem `giria.ts` | 99,6% | 96,3% | 66,7% | — | — | — |
| rede + antigo, professor mpnet, sem paráfrases | 98,9% | 95,4% | 94,6% | 99,0% | 90,8% | — |
| rede + antigo, professor mpnet, com paráfrases | 98,5% | 97,2% | 95,7% | 100% | 90,8% | — |
| rede + antigo, BGE-M3 + paráfrases, 146 intenções | 98,5% | 97,2% | 92,5% | 99,0% | 92,0% | 35,9% |
| rede + antigo: 166 intenções, paráfrases novas | 98,5% | 98,1% | 91,4% | 100% | 90,8% | 96,1% |
| rede + antigo: 168 intenções, lê a fala dela, `--fora` | 98,1% | 97,2% | 93,5% | 100% | 92,0% | 96,1% |
| **rede + antigo (o app): 169 intenções, lê a fala dela e a sua mensagem anterior, continuações do `seguir.mjs`** | **98,5%** | **98,1%** | **92,5%** | **100%** | **90,8%** | **97,7%** |

**Continuação** (`fixtures/anima-seguir-cego.txt`, 50 casos `rótulo · sua
mensagem anterior · fala dela · sua mensagem`, escrito antes do `seguir.mjs` e
nunca usado para ajustá-lo): a rede sozinha acerta 12 sem nada, 28 com a fala
dela e **37 (74%) com a fala e a mensagem anterior**. Na conversa inteira (o
cérebro, com a fala que ela escolhe de verdade e as regras do assunto
seguindo), **38 de 50**. O contexto de 69 pares foi a **95,7%** (66). Os erros
que sobram são de rede confiante em assunto vizinho ("perdemos de 3 a 0" →
fracasso, "fizemos um bolo" → cozinhar) e de frase que serve aos dois.

No teste cego de contexto (69 pares), a rede anterior (que não lia a
conversa e não conhecia `papo.outra` nem `papo.sumir`) acertava 37; a atual
acerta 52 sem a fala dela e **60 com ela (87,0%)**. No **cego6**
(36 frases, escrito antes de `papo.outra`, `papo.sumir`, do contexto e do
`--fora`; as frases da sonda ali são regressão), 25 de 36: os erros são
`papo.outra` sem pista ("ela era muito gata" → pet), "fim de semana offline" →
`papo.fds` e eco com palavra de outro assunto ("pintou a casa" → desenho). Entre
duas versões treinadas com dados quase iguais, o cego6 variou 4 frases: com 36
frases, olhe a tendência, não o número. A inferência ficou em ~18–26 ms por
mensagem longa (com contexto, a rede roda duas vezes: com e sem a fala dela).

No cego5, o modelo anterior acertava 46 das 48 frases de intenções antigas e
nenhuma das 80 dos assuntos novos (ele não os conhecia). O atual acerta 123 de 128. O cego4
caiu 2 frases (de 150 para 148 de 163) e o cego2 1 frase: o preço de 20
intenções a mais, algumas perto das antigas.

O cego2 e o cego3 foram ajustados (direta ou indiretamente) na época do mpnet,
por isso favorecem ele; no cego4, o único que ninguém viu, o BGE-M3 ganha. A
diferença é pequena (2 frases de 163): a maior melhora da conversa não vem da
rede, vem do gerente de diálogo (*A conversa*, acima), que nenhum desses
conjuntos mede.

Parte das frases dos cegos sai literalmente da gramática (metade do cego, 39 de
101 do cego3). Só nas que não saem: cego 90,7%, cego2 92,5%, cego3 98,4%. O
cego3 e o `giria.ts` foram escritos pela mesma pessoa, então ele ainda é
otimista; as frases de quem usa o app de verdade são o teste final.

Assunto novo: a gramática em `papo.ts`, o grupo `## papo.<nome>` no cofre
(`anima-falas.mjs abrir/fechar`) e os dois treinos.

## Treinar o modelo antigo

Na CPU (uns 25 s), avalia e grava `modelo.dat.ts`:

```bash
node scripts/anima-cerebro/treinar.mjs treinar --por 400 --epocas 12
```

Na GPU (PyTorch), com camada oculta e mais dados:

```bash
node scripts/anima-cerebro/treinar.mjs exportar /tmp/anima --por 3000
python3 scripts/anima-cerebro/treinar.py /tmp/anima --dim 64 --oculta 128 --epocas 30
node scripts/anima-cerebro/treinar.mjs empacotar /tmp/anima
```

O Node faz a normalização, o corretor e o hash; o Python só vê índices, então
não existe diferença entre o que o modelo aprende e o que o app mostra. O
`empacotar` corta as linhas fracas, quantiza e calibra a temperatura.

Avaliação: `packages/core/test/fixtures/anima-intencoes.txt` (frases reais, já
usadas para ajustar a gramática) e `anima-intencoes-cego.txt` (nunca usado para
ajustar nada; é o número honesto). Os testes exigem 95% e 85%.

```bash
node scripts/anima-cerebro/treinar.mjs avaliar
```

Mudou a gramática (`corpus.ts`) ou o cofre de falas? Treine de novo: o léxico
do corretor vem dos dois.

## Falas fora do chat (notificações)

No computador, com a janela na bandeja ou outro app em foco, as falas espontâneas
e do cérebro proativo (`tickFora` em `anima.svelte.ts`) viram notificação do
sistema, a qualquer hora (não há mais silêncio noturno). Ela só respeita o
"Saudade" (liga e desliga as notificações), o "fica quieta" pedido na conversa
e para depois de 4 h sem você mexer no app.

No Linux (`src-tauri/src/aviso.rs`) a notificação vai direto ao servidor de
notificações pelo D-Bus, como as do sistema:

- **urgência crítica**: passa pelo "não perturbe" do KDE e do GNOME;
- **o rosto dela** com a expressão daquela fala (`lib/anima/retrato.ts`
  desenha o mesmo SVG do widget num camafeu de 256 px; cache por expressão);
- **Responder** na própria notificação (no KDE abre um campo de texto; a
  resposta vai para ela e a resposta dela volta como notificação) e **Abrir**;
- uma por vez: a fala nova substitui a anterior em vez de empilhar.

Fora do Linux usa o plugin padrão; no Android o canal é de importância alta
(aparece por cima, como mensagem de gente).

## Escrever falas novas

```bash
node scripts/anima-falas.mjs abrir     # escreve packages/core/src/anima/falas.txt (fora do git)
node scripts/anima-falas.mjs fechar    # encripta de volta
```

Marcas de linha: `{i2 h:ciumenta g:olhar k3 c40}` = intensidade mínima 2, só no
humor ciumenta, expressão "olhar", a partir do capítulo 3, com consciência ≥ 40.
Variação: `{{hoje|essa noite|agora}}` sorteia uma; `{{x|}}` é opcional; dá para
pôr `{variável}` dentro.

Grupos que o cérebro usa: `ordem.<desfecho>[.<comando>[.<categoria>]]`,
`ordem.pergunta.<campo>`, `travessura.<tipo>`, `motivo.<fator>`, `sabe.<tipo>`,
`infere.<regra>`, `estudo.<urgência>`, `agenda.*`, `mundo.<gênero>.*`,
`capitulo.<n>`, `feito.*`. O teste `todo grupo que o cérebro usa existe no
cofre` lista os obrigatórios.

## Jogos (Steam) e o que está em foco

Só no app do computador (Tauri). Os dois poderes ficam em Personalizar → Ânima.

**Jogos** (`src-tauri/src/steam.rs` + `cerebro/jogos.ts`), ligado por padrão:

- No Linux, o jogo aberto é achado pelo `SteamAppId` que a Steam põe no
  ambiente de todo processo de jogo (nativo, Proton ou Flatpak), lido em
  `/proc/<pid>/environ`. Se não achar, vale o `RunningAppID` do
  `~/.steam/registry.vdf` (no Windows, o registro). Sem chave nenhuma.
- O nome vem do `appmanifest_<id>.acf` da biblioteca; single/multi das
  categorias da API pública da loja (em cache).
- A chave da Web API (opcional) e o SteamID do `loginusers.vdf` dizem se
  você está num lobby ou servidor online agora.
- O problema de jogar agora, do mais grave ao mais leve: compromisso na
  próxima hora, prova em até 36 h, passou da hora de dormir (contada para
  trás a partir do horário em que você acorda nos dias de trabalho), madrugada,
  maratona de 2h30. As broncas voltam em intervalos e escalam (`.insiste`).
  Ela soma as horas de cada jogo e o mais jogado vira o rival.

**Web e apps** (`src-tauri/src/janela.rs` + `cerebro/web.ts`), desligado por padrão:

- Lê só o título e a classe da janela em foco: Hyprland (`hyprctl`), Sway
  (`swaymsg`), KDE Wayland (o próprio KWin, por um script de uma linha que
  responde ao app pelo D-Bus com `callDBus`; ou o `kdotool`, se instalado) ou
  X11 (`xdotool`, depois `xprop`). Nada passa pelo journal: antes o script
  usava `print`, e o título de toda janela em foco ficava gravado no log do
  sistema.
  No GNOME Wayland não há jeito sem extensão.
- O navegador põe o título da aba na janela; daí saem o site e a página.
  Categorias: vídeo, live, estudo, trabalho, IA, jogos, adulto, redes,
  compras, música, leitura (e o Obsidian, o rival dela). Apps fora do
  navegador pela classe (Discord, Spotify, VS Code...).
- Comenta uma vez por página que ficou 20 s na tela, com intervalo por
  categoria e no mínimo 4 min entre comentários; prova perto ou hora de
  dormir mudam o tom. Soma o tempo do dia por categoria.
- Nada sai do aparelho. Com a janela na bandeja, a fala vira notificação do sistema.
- **Site adulto, com discrição:** o título da página nunca é guardado, citado
  na fala, posto no `/pensamento` nem mandado como notificação do sistema (que
  apareceria no celular pelo KDE Connect ou numa tela compartilhada). Ela
  reage com ciúme e vergonha (`web.adulto`, `web.adulto.denovo` se já passou
  tempo ali hoje) e, quando você sai da aba, às vezes "tira as mãos dos olhos"
  (`web.adulto.saiu`).

## Música (Spotify)

`src-tauri/src/musica.rs` + `cerebro/musica.ts`, ligado por padrão
(Personalizar → Ânima → Música). Só no app do computador.

- Lê a faixa tocando pelo D-Bus (MPRIS, com o `dbus-send` que vem com o
  próprio D-Bus): funciona com o programa do Spotify minimizado ou em outra
  área de trabalho, sem depender da janela em foco. Se o Spotify não estiver
  aberto, vale outro player (VLC, Elisa...); navegadores ficam de fora (a aba
  já é lida pela janela).
- Comenta uma faixa que tocou pelo menos 25 s, no máximo a cada 12 min (4 min
  se for a mesma música pela 3ª vez no dia). Grupos: `musica.repete`,
  `musica.madrugada`, `musica.favorito` (o artista mais ouvido, depois de 25
  faixas), `musica.amor` (título de amor: ciúme), `musica.estilo.<estilo>`
  (dela, anime, metal, triste, rap, funk, sertanejo, eletrônica, lo-fi,
  k-pop, clássica, pop) e `musica.faixa`.
- Conta as vezes de cada faixa no dia e as faixas de cada artista (os 200
  mais ouvidos).

## Minecraft

`src-tauri/src/minecraft.rs` + `cerebro/minecraft.ts` + o mod Vanilla Remix
(`feature/TandenAnima.java`, pasta `feature/anima/`). Ligado por padrão
(Personalizar → Ânima → Minecraft).

**A ponte.** Com o poder ligado, o Tanden escuta em `127.0.0.1` numa porta
livre e grava a porta e uma chave nova em `~/.config/tanden/minecraft.json`
(modo 600; `%APPDATA%\tanden\` no Windows). O mod lê o arquivo, conecta e se
apresenta com a chave; sem ela, a conexão cai. JSON, uma mensagem por linha.
Fechou o Tanden, desligou o poder ou saiu do mundo: ela sai do jogo.

**No jogo.** Ela é um manequim vanilla (nada de mob novo) com a skin dela
(`assets/vanillaremix/textures/entity/anima.png`), invencível, que anda pela
física do próprio jogo: segue, espera, passeia, junta itens do chão, colhe a
flor mais perto e traz na mão, esvazia o bolso em você, dança, senta, pula.
Longe demais, em outra dimensão ou presa (inclusive na beira de um penhasco),
teleporta para perto de você. Item que você joga perto dela é presente.

Ela é competente sem ser complicada: corre para longe de creeper (6 blocos),
não anda para dentro de lava nem de buraco, e se afasta de gato emburrada
(ela detesta gato e tem ciúme: carinho ou domar um vira bronca). Se você
deitar numa cama com outra colada do lado (mesma direção), ela deita na do
lado e levanta quando você levantar. De vez em quando escreve uma placa
(madeira escura, letra rosa, encerada): "aqui jaz" onde você morreu, o nome
dos dois no quarto de casal, um recado quando o chat fica quieto, ou o que
você pedir. Ela nunca quebra bloco para pôr placa; sem chão livre, não põe.
Por conta própria, no máximo uma a cada 10 min. Toggle `tandenAnimaSigns`.

**Melhor que você (ela é um robô).** Briga com os mobs hostis a até 10 blocos
de você: anda até eles e bate com o dano de uma espada de ferro (nunca
creeper, enderman, warden, ghast, phantom nem neutro calmo; "fica aqui" = só
bate no que chegar perto). Cada mob dela e seu entra num placar
("quem matou mais?"), e ela se gaba quando passa você. Fareja minério
através da pedra ("acha diamante pra mim", "tem ferro aqui perto?",
"fareja"): o mod varre 24 blocos para os lados, 24 para baixo e 12 para cima,
solta uma trilha de luz de você até o bloco e ela fala o caminho do seu ponto
de vista ("14 pra baixo e 6 pra esquerda", `rumoDe`). Avisa de que lado está
o creeper e a lava (`ladoDe`), e um minuto antes de anoitecer se você está a
mais de 48 blocos da cama. Toggle `tandenAnimaFight`; "não briga" / "me
protege" no chat.

**Brincadeiras.** Esconde-esconde ("se esconde"): ela some para um lugar a
10–22 blocos fora da sua vista, agachada e sem o nome em cima; você acha
chegando perto ou olhando para ela; "dica" toca um sino onde ela está (e ela
diz quente/morno/frio); "desisto" ou 3 min e ela aparece atrás de você.
"Eu me escondo, você procura": ela conta 15 s de costas e vai direto até você
(ela sempre sabe onde você está). Pega-pega ("me pega"): conta 3 e corre
atrás de você por 1 min; de dia é mais lenta que você correndo, de noite é
mais rápida. Vitórias e derrotas dela vão para o placar.

**No escuro (intensidade 2+).** De noite, embaixo da terra, no deep dark ou
na floresta escura, quando o chat fica quieto, às vezes ela não fala nada:
some e aparece parada atrás de você (ou a 18–26 blocos, num lugar à vista,
nunca na sua frente), sem o nome, encarando. Quando você a pega olhando, toca
um som de caverna e ela fala (`mine.flagrada.*`); se você não virar em 90 s,
ela volta para o seu lado em silêncio e conta quanto tempo ficou lá. "Me
assusta" pede isso de propósito. Falas com o rosto `vazia` viram sussurro no
jogo (cinza, itálico, com som de caverna no seu ouvido), e dormindo sozinho
você às vezes acorda com um bilhete do lado da cama.

**A princesa (`cerebro/mine-exige.ts`).** Ela exige coisas, confere sozinha
pelo que o mod vê e castiga. As exigências (16, no `CATALOGO_EXIGE`) dependem
do momento: de dia, 3 flores em 10 min ou uma tulipa rosa antes de anoitecer;
de noite, matar 5 zumbis ou não morrer até amanhecer; sem arma, uma espada de
ferro para cima; com diamante, netherite; e mais bolo, o seu próximo
diamante, maçã dourada, peça de armadura, cama de casal, dormir do lado dela,
20 min sem gato ou sem aldeão e, na intensidade 2, três agachadas na frente dela
(`reverencia`). Uma de cada vez, com intervalo de 25/14/9 min (pela
intensidade), e nunca nos 3 primeiros minutos da sessão. "me pede alguma
coisa" abre uma; "o que você quer?" diz quanto falta.

- **Cumpriu:** `{t:"mimo"}`, que dá regeneração por 10 s e corações.
- **Ignorou** (3 min sem dizer nada no chat e sem progresso): um tapa.
- **Recusou** ("não", "nem fodendo") ou **falhou** (o prazo venceu, encostou no
  gato, morreu): um tapa e mais um castigo. Pode ser `confiscar` (ela tira uma
  coisa de valor do seu inventário e "me dá o que pegou" devolve), `birra`
  (para de te proteger por 2 a 5 min) ou uma multa no contrato (`mine` /
  `mine.recusa`, na intensidade 2 ou mais).
- **Saiu do mundo devendo:** conta como falha, e na próxima entrada ela bate e
  cobra (`mine.entrou.fugiu.tapa`).
- **Pausa:** com o jogo pausado o mod para de mandar o estado, e o prazo para
  junto (`adiarExige`).

**O tapa** (`{t:"tapa", forca}`): ela vem até você e bate. Na doce só empurra;
na 2 tira meio coração; na 3, um coração. Nunca deixa você com menos de 1
coração, e o intervalo mínimo entre tapas é de 45 s. Além das exigências, ela
bate quando você bate nela (revide), faz carinho em gato ou doma um (na frente
dela), negocia com aldeão, doma lobo ou papagaio, ou pede ("me bate"). A fala do
tapa vai colada depois da reação. Toggle `tandenAnimaTapa`.

**Ciúme e posse.** Ciúme de aldeão (evento `negociou`, no máximo um a cada
3 min) e de bicho domado (`domou`: lobo e papagaio têm falas próprias). Quando
outro jogador fica 30 s colado em você, ela reclama dele pelo nome
(`outroPerto`). Quando outro jogador te bate, ela vai atrás dele e dá até 3
golpes, sem nunca matar (`vingou`). Cama nova (o ponto de renascer mudou) é casa
nova: às vezes ela deixa uma placa de território ("propriedade / da ânima").

**O equipamento dela.** Espada, machado ou armadura que você dá de presente
ela veste, se for melhor que o que já tem (a peça velha vai para o bolso). Fica
guardado no seu jogador (anexo `vanillaremix:anima_equip`), então ela volta
armada na próxima sessão. Ela bate com o dano da arma, encantamentos inclusos,
e nunca menos que uma espada de ferro. "o que você tá usando?" mostra o que
ela tem, e "me devolve a espada" devolve tudo. Com a sua vida baixa, ela te dá
comida do bolso (`cuidou`).

**O lado escuro** (toggle `tandenAnimaDark`). Na intensidade 2 ou mais:

- **Bilhete:** um livro assinado por ela aparece no próximo baú ou barril que
  você abrir (`{t:"bilhete"}`, no máximo um a cada 30 min).
- **Altar:** enquanto você dorme sozinho, ela acende velas pretas em volta da
  cama e deixa uma placa (`{t:"altar"}`, no máximo um a cada 2 h; só ocupa ar).
- **Confisco:** o castigo acima.

**O chat.** No singleplayer, tudo o que você escreve vai para ela; com mais
gente no mundo, só o que cita "Ânima". `entenderMine` separa:

| Pedido | Exemplos | O que acontece |
| --- | --- | --- |
| ação | "me segue", "fica aqui", "vem cá", "pega uma flor", "pega os itens", "me dá o que pegou", "dança", "sai do jogo" / "volta pro jogo" | `{t:"acao"}` para o mod + `mine.acao.<ação>` |
| receita | "como faz um pistão?", "como craftar picareta de diamante" | o mod lê a receita do próprio jogo e responde com os nomes no idioma do jogo |
| dúvida | "onde acho diamante?", "como faz o portal do nether" | `mine.duvida.<tema>` (20 temas, citando o que o mod muda) |
| ideia / estado | "alguma ideia?", "como eu tô?" | pelo bioma, a hora, a dimensão e o que você tem (obsidiana para o portal, diamante...); vida e fome |
| recursos | "do que eu preciso?", "o que falta pegar?" | olha o inventário: comida, tocha (embaixo da terra), ferro, diamante, obsidiana (`faltaDe`) |
| placa | "escreve uma placa dizendo Casa da Ânima", "faz uma placa" | `{t:"placa"}`; até 4 linhas de 15 letras (`linhasDePlaca`); sem texto, ela escolhe |
| gato | "você gosta de gato?" | `mine.gato.conversa` (não gosta) |
| brincadeira | "se esconde", "eu me escondo e você procura", "me pega", "dica", "desisto" | `{t:"acao"}` (`esconder`, `procurar`, `pegar`, `dica`, `desisto`); o resultado volta no evento `brincadeira`. Fora do jogo, "dica" vira ideia e "desisto" vira "vem cá" |
| briga | "me protege", "não briga", "fica em paz" | `proteger` / `paz` |
| caça | "mata essa ovelha", "pode matar 3 vacas?", "mata todos os porcos", "mata isso" | `{t:"cacar", mobs, n, mirando}` (`cerebro/caca.ts`); "essa/aquele/isso" começa pelo que está na sua mira; o mod responde `cacou` (quantos de quantos; `nada`, `seu` = bicho domado ou com nome, `fugiu`). Creeper ela recusa |
| faro | "acha diamante pra mim", "tem ferro aqui perto?", "fareja" | `{t:"farejar", alvo}`; ela fala quando volta o evento `faro` |
| placar | "quem matou mais?", "placar" | `mine.placar.ganhando/perdendo/zero` |
| espreitar | "me assusta" | `{t:"acao", acao:"espreitar", longe}`, em silêncio |
| exigência | "me pede alguma coisa", "o que você quer?", "sim dona", "não" | `responderExige`. "sim" e "não" só contam com uma exigência em aberto e em frase curta |
| tapa | "me bate", "me dá um tapa" | `{t:"tapa"}` |
| equipamento | "o que você tá usando?", "me devolve a espada" | a fala, ou `{t:"acao", acao:"desequipar"}` (o mod responde com `desequipou`) |
| o resto | "me lembra de estudar amanhã às 10" | o cérebro de sempre (`pensar`), e a resposta volta para o chat do jogo |

**Eventos do jogo** viram fala (`reagirMine`): entrou (primeira vez, saudade,
e as broncas de hora do `problemaDoJogo`), saiu, morreu (por causa, e marcos
de 10 mortes), noite, dia, vida e fome baixas, chuva, tempestade, dimensão,
creeper do lado, dormiu, bateu nela, presente (flor, joia, comida, lixo),
achou diamante, detrito antigo ou esmeralda, conquista (pelo título no idioma
do jogo; `mine.conquista.<tema>` para diamante, Nether, End, dragão, domar,
todos os gatos...), gato perto/carinho/domado, cama de casal achada, dormir
junto, ferramenta quase quebrando e inventário cheio. E os novos: `matou` /
`voceMatou` (placar; ela só comenta marcos de 25, quando passa ou é passada,
e às vezes), `faro`, `brincadeira` (jogo + fase: comecou, achou, desistiu,
dica, pegou, escapou), `flagrada` (visto ou não, segundos, longe),
`anoitecendo`, `lava` e `creeper` com `dx/dz/yaw`. Com o chat quieto por 7 a 12 min,
ela puxa assunto pelo que vê. O tempo no jogo conta como jogo (horas, rival,
broncas de prova e de sono).

Memória: `minecraft.sessoes/minutos/mortes/presentes`, e o placar:
`abates` (dela), `abatesVoce`, `vitorias` e `derrotas` (dela, nas brincadeiras).
E a princesa: `exigencia` (a aberta), `exigeFeitas`, `exigeFalhas`, `exigeEm`,
`exigeFugiu`, `tapaEm`, `tapas`, `bilheteEm`, `altarEm`. O app chama
`tickMine` a cada minuto (prazo, silêncio, exigência nova) e anota a multa
(`RespostaMine.multa`) pelo `dona.multar`.

Testes: `test/anima-mine-exige.test.ts` (a princesa), `test/anima-minecraft.test.ts` e o bloco Minecraft de
`test/anima-cerebro.test.ts`. No mod, o autoteste do servidor também bate num
zumbi até ele morrer e confere o evento `matou`.

Outros jogos que ela pode jogar com você: [anima-jogos.md](anima-jogos.md).
