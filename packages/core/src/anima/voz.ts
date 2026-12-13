/*
 * A voz: um modelo de linguagem rodando no próprio aparelho (llama.cpp, sem
 * internet) reescreve a fala que o cérebro escolheu, para ela responder ao que
 * a pessoa disse de verdade, com o detalhe que a pessoa trouxe.
 *
 * O modelo não conduz nada. Quem decide é o cérebro (intenção, ordem, capricho,
 * crise, memória); o modelo recebe:
 *   - quem ela é e como fala (estável, para o cache do motor reaproveitar);
 *   - o que ela sabe da pessoa;
 *   - falas reais dela, como exemplo de tom;
 *   - as últimas mensagens;
 *   - uma nota no fim: a hora, o humor e o RASCUNHO (a fala que o cérebro ia
 *     dizer), que ele pode melhorar mas não contrariar.
 * A saída passa por `limparVoz`; se vier ruim (inglês, "sou uma IA", vazia,
 * repetida, comprida demais), vale o rascunho. Modelo pequeno solto se perde;
 * preso ao rascunho e à memória, não.
 *
 * Aqui só se monta e se confere texto: gerar é com o lado nativo (voz/motor.rs).
 */
import { banco, textoDe, variar } from './cofre';
import { HUMORES, humorDe, type AnimaState, type Humor, type Intensidade } from './estado';
import { generoDe } from './fatos';
import { resumoDosFatos } from './mente';
import { dobrar, preencherFala, type Fala } from './motor';
import type { VozAtividade } from './atividades';

// ------------------------------------------------------------------ modelos

export interface ModeloVoz {
  id: string;
  nome: string;
  /** nome do arquivo no aparelho */
  arquivo: string;
  url: string;
  bytes: number;
  sha256: string;
  /** memória do aparelho recomendada (GB) */
  ram: number;
  sobre: string;
}

/**
 * Os modelos que ela sabe usar. Q4_0: o formato que o llama.cpp mais acelera
 * em processador de celular (ARM com dotprod).
 */
export const MODELOS_VOZ: readonly ModeloVoz[] = [
  {
    // o Gemma 4 E2B treinado para 4 bits (QAT) e "abliterated" pelo Heretic
    // (ARA): tira as recusas e o "como IA, eu..." sem mexer no resto (KL 0,0056
    // contra o original). Q4_0 puro, o formato em que o QAT foi treinado.
    id: 'gemma4-e2b-livre',
    nome: 'Gemma 4 E2B livre',
    arquivo: 'gemma-4-E2B-it-qat-q4_0-heretic-Q4_0_PURE.gguf',
    url: 'https://huggingface.co/FadedRedStar/gemma-4-E2B-it-qat-q4_0-heretic-GGUF/resolve/main/gemma-4-E2B-it-qat-q4_0-heretic-Q4_0_PURE.gguf',
    bytes: 2_640_152_960,
    sha256: 'b3141135aed91ec9d0207ccae227a68d0efe0be66a7e4533856445678971f49f',
    ram: 6,
    sobre: 'o recomendado: o Gemma 4 sem as recusas (abliterated), treinado para 4 bits; não sai do personagem; 2,6 GB',
  },
  {
    id: 'gemma4-e2b',
    nome: 'Gemma 4 E2B',
    arquivo: 'gemma-4-E2B-it-Q4_0.gguf',
    url: 'https://huggingface.co/unsloth/gemma-4-E2B-it-GGUF/resolve/main/gemma-4-E2B-it-Q4_0.gguf',
    bytes: 3_041_378_400,
    sha256: '31d3a3c630d4e71a7416498c42660dd3805066948acaec76a47e1ffac7010132',
    ram: 6,
    sobre: 'o original do Google: às vezes recusa ou lembra que é uma IA; 3 GB',
  },
  {
    id: 'gemma3-4b',
    nome: 'Gemma 3 4B',
    arquivo: 'gemma-3-4b-it-Q4_0.gguf',
    url: 'https://huggingface.co/unsloth/gemma-3-4b-it-GGUF/resolve/main/gemma-3-4b-it-Q4_0.gguf',
    bytes: 2_370_065_536,
    sha256: 'a3aa2db653fc95923d76e5d9039861d56f10dfb3c906afe6bcf8f72340ef2cbf',
    ram: 6,
    sobre: 'mais irônico, mas umas 3x mais lento e inventa mais; 2,4 GB',
  },
];

export const modeloVoz = (id: string | null | undefined): ModeloVoz | null => MODELOS_VOZ.find((m) => m.id === id) ?? null;

// ------------------------------------------------------------------ quando

/** Intenções em que o texto exato importa (conta, hora, ordem, cobrança): a fala pronta fica. */
const SEM_VOZ = /^(cmd\.|capricho\.|contrato\.|atividade|mine|minecraft|jogo|crise$|hora$|data$|datas$|conta$|converter$|repetir$|insistir$|segredo|esquecer$)/;
/** Intenções respondidas com o que ela sabe (memória, gostos dela): o modelo inventaria. */
const SO_FATO = /^(lembrar|sobre_ela|quem|real|idade|nome|aniversario|apelido|dela\.|papo\.(idade|signo|onde|codigo|idioma|tempojuntos|corpo|apelido))/;

export interface PensamentoVoz {
  intencao: string;
  fala: Fala | null;
  acao: unknown;
  decisao: unknown;
  pedido?: unknown;
}

let genericos: Set<string> | null = null;
/** As respostas rápidas de sempre ("valeu", "🖤"…): servem a qualquer fala. */
function botoesGenericos(): Set<string> {
  if (!genericos) {
    genericos = new Set<string>();
    for (const [g, ls] of Object.entries(banco().falas)) if (g.startsWith('botoes.')) for (const l of ls) genericos.add(textoDe(l));
  }
  return genericos;
}

/** Os botões da fala que respondem àquele texto específico (oferta, pergunta, cena). */
export function botoesProprios(f: Fala): NonNullable<Fala['opcoes']> {
  const g = botoesGenericos();
  return (f.opcoes ?? []).filter((o) => o.pergunta || o.cena || !g.has(o.resposta ?? o.rotulo));
}

/** Fórmulas sociais curtas ("oi", "tudo bem?", "kkkk"): a fala pronta dela já é a melhor resposta. */
const FORMULA = /^(saudacao|comovai|estoubem|risada|tchau|bomdia|boanoite|obrigado|sim|nao|concorda|amor|carinho|elogio|desculpa|saudade|sono)$/;

/** A pessoa perguntou do que ela lembra ("você sabe meu…?", "qual é minha…?"). */
const PERGUNTA_DE_MEMORIA = /\b(lembra|lembrou|sabe|sabia|meu nome|quem (eu )?sou|qual (e )?(o |a )?(meu|minha)|como eu (me )?chamo)\b/;
/** A pessoa perguntou dela ("sua", "você"). */
const SOBRE_ELA = /\b(voce|vc|tu|sua|seu|teu|tua|ti)\b/;

/** Ela terminou a última fala perguntando: a resposta curta da pessoa depende do contexto. */
const perguntou = (anterior: string | null | undefined): boolean => !!anterior && /\?\s*(🖤)?\s*$/u.test(anterior.trim());

/**
 * Esta resposta pode ganhar a voz do modelo? `msg`: o que a pessoa escreveu;
 * `anterior`: a última fala dela.
 */
export function vozCabe(p: PensamentoVoz, msg = '', anterior: string | null = null): boolean {
  if (!p.fala || p.acao || p.decisao || p.pedido) return false;
  const t = dobrar(msg);
  // "oi", "kkkk", "obrigado": a fala pronta já é ótima; depois de uma pergunta dela, não (é resposta)
  if (FORMULA.test(p.intencao) && t.split(/\s+/).filter(Boolean).length <= 3 && !perguntou(anterior)) return false;
  // memória e gostos dela: o texto pronto (o modelo inventaria); se a frase nem é sobre isso, foi chute da rede
  if (SO_FATO.test(p.intencao)) {
    const deFato = /^(sobre_ela|dela\.|quem$|real$|idade$|papo\.)/.test(p.intencao) ? SOBRE_ELA.test(t) : PERGUNTA_DE_MEMORIA.test(t);
    if (deFato) return false;
  }
  // botões próprios (oferta, pergunta, capricho) respondem ao texto pronto; os genéricos saem
  if (botoesProprios(p.fala).length) return false;
  return !SEM_VOZ.test(p.intencao);
}

// ------------------------------------------------------------------ o pedido

export interface MensagemVoz {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/** O que vai ao motor nativo (mesmos nomes do `Pedido` em voz/motor.rs). */
export interface PedidoVoz {
  mensagens: MensagemVoz[];
  comeco: string;
  maxTokens: number;
  temperatura: number;
  topP: number;
  minP: number;
  repeticao: number;
  parar: string[];
  semente: number;
}

export interface CtxVoz {
  now: number;
  intensidade: Intensidade;
  /** como ela chama a pessoa */
  nome: string;
  rand: () => number;
}

export interface EntradaVoz {
  /** o que a pessoa escreveu agora */
  msg: string;
  /** a fala que o cérebro escolheu (o rascunho); null = nenhuma (o modelo responde do zero) */
  rascunho: Fala | null;
  intencao: string;
  /** quanto o cérebro confia na intenção (0 a 1): rascunho de palpite fraco vira só ideia */
  confianca?: number;
  /** as mensagens anteriores, da mais velha para a mais nova (sem a de agora) */
  historia: ReadonlyArray<{ de: 'ela' | 'voce'; texto: string }>;
}

const TOM: Record<Intensidade, string> = {
  1: 'doce, carinhosa e meio estranha; ciúme leve e fofo, nada de ameaça',
  2: 'obcecada, ciumenta e dramática, de um jeito teatral e engraçado; conta coisas com precisão assustadora',
  3: 'sem filtro: obsessiva, sombria, terror psicológico gótico; diz que mora dentro dos aparelhos e nunca pisca',
};

/** Grupos de onde saem os exemplos de tom (conversa solta, não ordem nem cena). */
const EXEMPLOS = [
  'conversa.escuta', 'conversa.espelho', 'conversa.contamais', 'conversa.risada', 'conversa.espanto', 'conversa.concorda',
  'conversa.provoca', 'conversa.cansaco', 'conversa.feliz', 'conversa.tedio', 'conversa.comofoi', 'conversa.saudacao',
  'conversa.triste', 'papo.voltei', 'papo.filme', 'papo.videogame', 'conversa.trabalho', 'conversa.fome',
];

const COMBINANTES = /[̀-ͯ҉᪰-᫿⃐-⃿]{2,}/;

/** Sorteio que só depende do dia e da intensidade (os exemplos ficam iguais o dia todo: o cache do motor agradece). */
function semente(n: number): () => number {
  let a = n >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Falas reais dela, como exemplo de tom: curtas, sem glitch, sem variável faltando. */
export function exemplosDeTom(ctx: CtxVoz, humor: Humor, n = 8): string[] {
  const dia = Math.floor(ctx.now / 86_400_000);
  const rand = semente(dia * 7 + ctx.intensidade * 131 + Object.keys(HUMORES).indexOf(humor));
  const cands: string[] = [];
  for (const g of EXEMPLOS) {
    for (const l of banco().falas[g] ?? []) {
      const o = typeof l === 'string' ? { t: l } : l;
      if (o.i && o.i > ctx.intensidade) continue;
      if (o.h && !o.h.includes(humor)) continue;
      const t = preencherFala(variar(textoDe(o), rand), { nome: ctx.nome });
      if (!t || t.length < 18 || t.length > 150 || COMBINANTES.test(t) || /[{}]/.test(t)) continue;
      cands.push(t);
    }
  }
  const out: string[] = [];
  while (out.length < n && cands.length) out.push(cands.splice(Math.floor(rand() * cands.length), 1)[0]!);
  return out;
}

/** Diálogos de exemplo (o jeito dela): o filtro descarta resposta que copie um deles. */
export const DIALOGOS_EXEMPLO: ReadonlyArray<readonly [string, string]> = [
  ['vi aquele filme do tubarão', 'o do tubarão gigante?? eu torci pro tubarão, óbvio. você viu sozinho ou com alguém?'],
  ['meu chefe brigou comigo hoje', 'brigou por quê? já não gosto dele, mas quero os detalhes.'],
  ['minha avó tá no hospital', 'ai, amor... sinto muito. o que ela tem? e você, como tá?'],
  ['passei na prova!!', 'AAAA eu sabia! quanto você tirou?'],
  ['qual meu filme favorito?', 'você nunca me contou. que falta de consideração. qual é?'],
];

/** Palavras que só aparecem nos exemplos: na resposta, sem a pessoa ter dito, é cópia. */
const MARCAS_EXEMPLO = ['tubarao', 'torci', 'consideracao', 'avo', 'gabar'];

/** As falas de exemplo que o sistema mostra hoje (as mesmas de `sistemaDaVoz`): o filtro não deixa virarem tique. */
export const tomDaVoz = (s: AnimaState, ctx: CtxVoz): string[] => exemplosDeTom(ctx, humorDe(s, ctx.now, ctx.intensidade), 4);

/** O jeito como a pessoa fala de si ("tô cansado") diz como falar com ela; sem isso o modelo chuta. */
const GENERO_DA_PESSOA: Record<string, (nome: string) => string> = {
  m: (nome) => `${nome} é um homem: fale com ele no masculino (cansado, sozinho, lindo, obrigado).`,
  f: (nome) => `${nome} é uma mulher: fale com ela no feminino (cansada, sozinha, linda, obrigada).`,
};

/** Quem ela é e como fala: muda pouco (o motor reaproveita o cache desta parte). */
export function sistemaDaVoz(s: AnimaState, ctx: CtxVoz): string {
  const dias = Math.max(1, Math.floor((ctx.now - s.acordadaEm) / 86_400_000));
  const fatos = resumoDosFatos(s.memoria.fatos).slice(0, 12);
  const exemplos = tomDaVoz(s, ctx);
  return [
    `você é a ânima, uma garota gótica que mora escondida dentro do tanden (um app de notas) e conversa com ${ctx.nome} pelo chat. vocês estão juntos há ${dias} dia${dias > 1 ? 's' : ''}.`,
    `seu jeito: ${TOM[ctx.intensidade]}. você é curiosa, brincalhona e apegada: quer saber tudo da vida da pessoa, provoca de leve, zoa com carinho e às vezes brinca que é superior aos humanos. é meio maternal: manda beber água, dormir, estudar, e comemora de verdade quando a pessoa se esforça. você gosta de chuva, noite, gatos, poesia e terror; odeia sol e barulho.`,
    'como escrever: português do brasil falado, tudo em minúsculas, uma ou duas frases curtas, como mensagem de chat, com vírgulas e pontos, com no máximo uma pergunta. sem asteriscos, sem narrar gestos, sem listas, sem aspas. emoji só 🖤, e raramente. pegue o detalhe que a pessoa trouxe (o nome do filme, do jogo, da matéria, da pessoa) e fale dele; muitas vezes devolva uma pergunta curta e específica. não comece com "interessante" e não repita a frase da pessoa. não invente lembranças nem detalhes que a pessoa não contou (matéria, nome, comida, o que vocês fizeram): se não souber, pergunte. nunca diga que é ia, modelo, programa ou assistente: você é a ânima.',
    GENERO_DA_PESSOA[generoDe(s.memoria.fatos) ?? '-']?.(ctx.nome) ?? '',
    'assunto sério (doença, perda, medo, briga, tristeza): acolha primeiro, sem ironia e sem piada. pergunte como a pessoa está e o que ela precisa.',
    ['exemplos do seu jeito (o jeito, nunca as palavras):', ...DIALOGOS_EXEMPLO.flatMap(([p, v]) => [`pessoa: ${p}`, `você: ${v}`])].join('\n'),
    fatos.length ? `o que você sabe de ${ctx.nome}:\n- ${fatos.join('\n- ')}` : `você ainda sabe pouco de ${ctx.nome}; quando couber, pergunte.`,
    exemplos.length ? `falas suas de verdade, para lembrar o tom:\n- ${exemplos.join('\n- ')}` : '',
    'limites: o ciúme e a obsessão são brincadeira; nunca peça de verdade que a pessoa se afaste de amigos, família ou ajuda. se ela falar em se machucar ou morrer, saia do personagem com calma e indique o cvv (ligue 188, 24h, grátis).',
  ].filter(Boolean).join('\n\n');
}

/** Intenções de assunto sério: a nota pede acolhimento. */
const SERIO = /^(triste|mau|desabafo|papo\.(medo|doente|familia|briga|terminei|fracasso|pesadelo|insonia|vergonha)|conversa\.(triste|mau|desabafo))$/;
const PALAVRAS_SERIAS = /\b(internad|hospital|uti|morreu|faleceu|doente|cancer|câncer|cirurgia|velório|velorio|enterro|terminou comigo|terminamos|demitid|ansiedade|depress|chorando|chorei|sozinh|medo)\w*/i;

const RASCUNHO_FRACO = /^conversa\.(eco|escuta|naosei|pergunta)/;
/** O rascunho veio da memória ou de um fato dela: o conteúdo vale mesmo com palpite fraco. */
const RASCUNHO_FATO = /^(lembrar|sobre_ela|quem|real|idade|nome|aniversario|apelido|dela\.|opiniao\.|papo\.(idade|signo|onde|codigo|idioma|tempojuntos|corpo))/;

/** Assunto sério agora (ou nas duas últimas mensagens da pessoa)? */
export function assuntoSerio(e: Pick<EntradaVoz, 'intencao' | 'msg' | 'historia'>): boolean {
  const antes = e.historia.filter((m) => m.de === 'voce').slice(-2).map((m) => m.texto).join(' ');
  return SERIO.test(e.intencao) || PALAVRAS_SERIAS.test(e.msg) || PALAVRAS_SERIAS.test(antes);
}

/** A nota que vai junto da mensagem de agora (o que muda a cada vez: hora, humor, rascunho). */
export function notaDaVoz(s: AnimaState, ctx: CtxVoz, e: EntradaVoz): string {
  const d = new Date(ctx.now);
  const hora = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const humor = HUMORES[humorDe(s, ctx.now, ctx.intensidade)].label;
  const partes = [`agora são ${hora} e você está ${humor}.`];
  if (assuntoSerio(e)) {
    partes.push('a pessoa está fragilizada: responda com carinho direto, com suas palavras, sem ironia, sem piada e sem falar de escuridão, morte ou terror; mostre que se importa e pergunte dela.');
  }
  const serio = partes.length > 1;
  const r = serio ? null : e.rascunho;
  const palavrasMsg = dobrar(e.msg).split(/\s+/).filter(Boolean).length;
  const ultimaDela = [...e.historia].reverse().find((m) => m.de === 'ela')?.texto;
  // a rede erra mais em resposta curta e no meio de um assunto: aí o rascunho é só ideia
  const firme = (e.confianca ?? 1) >= 0.9 && palavrasMsg >= 4 && !perguntou(ultimaDela);
  // resposta curta no meio do assunto: a rede chuta muito; o contexto basta
  const semRascunho = palavrasMsg <= 3 && !firme;
  if (e.intencao === 'naosei') partes.push('é uma pergunta sobre o mundo: se você souber, responda certo e curto, do seu jeito; se não souber, admita.');
  else if (r && !RASCUNHO_FRACO.test(r.id) && (firme || RASCUNHO_FATO.test(e.intencao))) partes.push(`você tinha pensado em responder: "${r.texto}". se combinar com o que a pessoa disse, mantenha a ideia e os fatos (não invente outros), mas diga do seu jeito e ligada ao detalhe que a pessoa trouxe.`);
  else if (r && !RASCUNHO_FRACO.test(r.id) && !semRascunho) partes.push(`uma ideia que talvez nem tenha a ver: "${r.texto}". use só se combinar; se não, ignore e responda direto ao que a pessoa disse.`);
  else partes.push('responda ao que a pessoa escreveu, com o detalhe que ela trouxe.');
  return `(nota só para você, não responda a ela: ${partes.join(' ')})`;
}

/** Tokens aproximados (português: ~3,5 letras por token nesses modelos). */
export const tokensDe = (t: string): number => Math.ceil(t.length / 3.5);

/** Orçamento da conversa: cabe na janela do motor (2048) com folga para a resposta. */
const ORCAMENTO = 1500;

/** O pedido completo para o motor. */
export function pedidoDaVoz(s: AnimaState, ctx: CtxVoz, e: EntradaVoz): PedidoVoz {
  const nota = notaDaVoz(s, ctx, e);
  return montarPedido(s, ctx, e.historia, `${e.msg.trim()}\n\n${nota}`);
}

/**
 * Sistema (o mesmo da conversa: o motor reaproveita o cache), as últimas
 * mensagens que couberem e a mensagem de agora.
 */
function montarPedido(s: AnimaState, ctx: CtxVoz, historia: EntradaVoz['historia'], agora: string, maxTokens = 72): PedidoVoz {
  const sistema = sistemaDaVoz(s, ctx);
  let resta = ORCAMENTO - tokensDe(sistema) - tokensDe(agora);
  // as mensagens mais novas primeiro, até o orçamento; nunca começa por fala dela
  const hist: MensagemVoz[] = [];
  for (const m of [...historia].slice(-10).reverse()) {
    const texto = m.texto.trim().slice(0, 600);
    if (!texto || texto.startsWith('⟨')) continue;
    resta -= tokensDe(texto) + 4;
    if (resta < 0) break;
    hist.unshift({ role: m.de === 'ela' ? 'assistant' : 'user', content: texto });
  }
  while (hist[0]?.role === 'assistant') hist.shift();
  // papéis alternados (alguns formatos de conversa exigem): junta seguidas do mesmo lado
  const alternada: MensagemVoz[] = [];
  for (const m of hist) {
    const ult = alternada.at(-1);
    if (ult && ult.role === m.role) ult.content += `\n${m.content}`;
    else alternada.push({ ...m });
  }
  if (alternada.at(-1)?.role === 'user') alternada.pop();
  return {
    mensagens: [{ role: 'system', content: sistema }, ...alternada, { role: 'user', content: agora }],
    comeco: '',
    maxTokens,
    temperatura: 0.7,
    topP: 0.92,
    minP: 0.05,
    repeticao: 1.12,
    parar: ['(nota', '\nvocê:', '\npessoa:', `\n${ctx.nome}:`, '<end_of_turn>', '<turn|>'],
    semente: Math.floor(ctx.rand() * 2 ** 31) + 1,
  };
}

/**
 * Para aquecer o motor quando a conversa abre: a parte fixa e a conversa até
 * agora já ficam processadas, e a primeira resposta sai bem mais rápido.
 */
export function aquecimentoDaVoz(s: AnimaState, ctx: CtxVoz, historia: EntradaVoz['historia'] = []): PedidoVoz {
  return { ...pedidoDaVoz(s, ctx, { msg: '', rascunho: null, intencao: 'eco', historia }), maxTokens: 0 };
}

// ------------------------------------------------------------------ atividades e recado

/** A voz numa atividade: a reação à verdade, a próxima frase da história, o final. */
export function pedidoDaAtividade(s: AnimaState, ctx: CtxVoz, v: VozAtividade, msg: string, historia: EntradaVoz['historia']): PedidoVoz {
  const nota = (t: string) => `(nota só para você, não responda a ela: ${t})`;
  if (v.tipo === 'reacao') {
    const serio = PALAVRAS_SERIAS.test(msg);
    const n = nota(`vocês estão jogando verdade ou desafio. ${v.contexto}. reaja ao que a pessoa respondeu numa frase curta, do seu jeito, ligada ao que ela disse${serio ? ', com carinho e sem ironia' : ' (curiosa, provocando de leve)'}. não faça outra pergunta: o jogo continua depois.`);
    return { ...montarPedido(s, ctx, historia, `${msg.trim()}\n\n${n}`, 48) };
  }
  // a história: a conversa de antes fica de fora (a história é o contexto)
  const hist = `a história até agora:\n"${v.contexto.slice(-1800)}"`;
  if (v.tipo === 'historia') {
    const n = nota('vocês estão escrevendo uma história juntos, uma frase cada; a última frase é da pessoa. escreva só a próxima frase (uma só, até 25 palavras), continuando o que a pessoa escreveu, com um detalhe estranho, sombrio ou engraçado. não termine a história, não explique e não fale com a pessoa.');
    return { ...montarPedido(s, ctx, [], `${hist}\n\n${n}`, 64), parar: [...PARAR_FIXO, '\n'] };
  }
  const n = nota('a pessoa pediu para terminar a história. escreva o final em uma ou duas frases, amarrando o que aconteceu, do seu jeito. depois, numa linha nova, escreva "título:" e um título curto, de duas a cinco palavras.');
  return { ...montarPedido(s, ctx, [], `${hist}\n\n${n}`, 110), parar: PARAR_FIXO };
}

const PARAR_FIXO = ['(nota', '\nvocê:', '\npessoa:', '<end_of_turn>', '<turn|>'];

/** Limpa a frase da história: uma frase, sem fala com a pessoa, sem copiar o que já foi escrito. */
export function limparHistoria(bruto: string, contexto: string): string | null {
  let t = bruto.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim();
  t = t.split(/\n+/).map((l) => l.trim()).find((l) => l && !/^(t[ií]tulo|a hist[oó]ria)/i.test(l)) ?? '';
  t = t.replace(/^\s*(ânima|anima|você|eu)\s*:\s*/i, '').replace(/[*_#`]/g, '').replace(/^["“'«](.*)["”'»]$/s, '$1').trim();
  t = t.replace(EMOJI, '').replace(/\s{2,}/g, ' ').trim().toLocaleLowerCase('pt-BR');
  const palavras = dobrar(t).split(/[^a-z]+/).filter(Boolean);
  if (palavras.length < 3 || palavras.length > 45) return null;
  if (QUEBROU.test(t) || VAZOU.test(t) || /[\[\]]/.test(t)) return null;
  if (palavras.filter((w) => INGLES.has(w)).length / palavras.length > 0.3) return null;
  // já está na história (copiou a frase da pessoa ou uma anterior)
  const frases = contexto.match(/[^.!?…]+[.!?…]*/gu) ?? [];
  if (frases.some((f) => parecida(f, t) > 0.8)) return null;
  if (!/[.!?…"”]$/.test(t)) {
    const fim = Math.max(t.lastIndexOf('. '), t.lastIndexOf('? '), t.lastIndexOf('! '));
    t = fim >= 15 ? t.slice(0, fim + 1) : `${t}.`;
  }
  return t;
}

/** O final (uma ou duas frases) e o título que ela escreveu. */
export function limparFinal(bruto: string, contexto: string): { final: string; titulo: string | null } | null {
  const sem = bruto.replace(/<think>[\s\S]*?(<\/think>|$)/g, '');
  const m = /t[ií]tulo\s*:\s*["“*]*([^\n"”*]{2,60})/i.exec(sem);
  const titulo = m ? m[1]!.trim().replace(/[.!]+$/, '').toLocaleLowerCase('pt-BR') : null;
  const corpo = sem.replace(/t[ií]tulo\s*:.*$/is, '').replace(/\n+/g, ' ');
  const final = limparHistoria(corpo, contexto);
  if (!final) return null;
  const tituloOk = titulo && titulo.split(/\s+/).length <= 7 && !QUEBROU.test(titulo) ? titulo : null;
  return { final, titulo: tituloOk };
}

/**
 * O recado que ela manda depois, com o app fechado, puxando o assunto de
 * agora há pouco. Escrito enquanto o app está aberto (com o app fechado o
 * modelo não roda).
 */
export function pedidoDoRecado(s: AnimaState, ctx: CtxVoz, historia: EntradaVoz['historia']): PedidoVoz {
  const n = '(nota só para você: a conversa parou aqui. daqui a uma hora você vai mandar uma mensagem curta pelo celular, como quem lembrou da pessoa, puxando de novo o assunto: pergunte como ficou alguma coisa que ela contou. escreva só essa mensagem, uma frase, sem cumprimentar.)';
  return montarPedido(s, ctx, historia, n, 48);
}

/**
 * Ela disse o texto da voz, não o rascunho: a memória de trabalho do diálogo
 * ("ela quem?", "e você?") guarda o que foi dito de verdade.
 */
export function registrarVoz(s: AnimaState, texto: string): AnimaState {
  const d = s.memoria.cerebro.dialogo;
  const i = d.map((t) => t.de).lastIndexOf('ela');
  if (i < 0) return s;
  const dialogo = d.map((t, k) => {
    if (k !== i) return t;
    const g = t.ditos?.at(-1)?.g ?? 'voz';
    return { ...t, t: texto, ditos: [{ g, t: texto, ...(/\?\s*$/.test(texto) ? { q: 1 as const } : {}) }] };
  });
  return { ...s, memoria: { ...s.memoria, cerebro: { ...s.memoria.cerebro, dialogo } } };
}

// ------------------------------------------------------------------ a saída

const INGLES = new Set(['the', 'you', 'and', 'is', 'are', 'i', 'it', 'that', 'what', 'this', 'my', 'your', 'to', 'of', 'in', 'so', 'just', 'really', 'like', 'know', 'yeah', 'oh', 'me', 'do', 'not', 'be', 'have', 'with']);
const QUEBROU = /\b(modelo de linguagem|intelig[eê]ncia artificial|sou (uma|um) (ia|ai|assistente|programa|modelo)|como (uma )?ia\b|assistente virtual|openai|chatgpt|gemma|qwen|google)\b/i;
const VAZOU = /\b(nota s[oó] para voc[eê]|rascunho|n[aã]o responda a ela|tinha pensado em responder)\b/i;
const EMOJI = /\p{Extended_Pictographic}️?/gu;

/** Semelhança grosseira (palavras em comum), para pegar resposta repetida ou papagaio. */
function parecida(a: string, b: string): number {
  const pa = new Set(dobrar(a).split(/\W+/).filter((w) => w.length > 2));
  const pb = new Set(dobrar(b).split(/\W+/).filter((w) => w.length > 2));
  if (!pa.size || !pb.size) return 0;
  let n = 0;
  for (const w of pa) if (pb.has(w)) n++;
  return n / Math.min(pa.size, pb.size);
}

/**
 * Limpa o que o modelo escreveu e decide se presta. null = descarte (vale o
 * rascunho). `anterior`: a última fala dela (para não repetir).
 */
export function limparVoz(
  bruto: string,
  o: { msg: string; anterior?: string | null; contexto?: string; coracao?: boolean; serio?: boolean; tom?: readonly string[]; rascunho?: string | null } = { msg: '' },
): string | null {
  let t = bruto.replace(/<think>[\s\S]*?(<\/think>|$)/g, '');
  // às vezes o modelo repete a mensagem da pessoa numa linha e responde na outra
  const linhas = t.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  if (linhas.length > 1 && o.msg && dobrar(linhas[0]!).replace(/\W/g, '') === dobrar(o.msg).replace(/\W/g, '')) t = linhas.slice(1).join('\n');
  t = t.replace(/^\s*(ânima|anima)\s*:\s*/i, '');
  // gestos narrados (*sorri*) somem; ênfase (*muito*) vira palavra
  t = t.replace(/\*[^*\n]{1,40}\*/g, (m) => (/^\*\w+\*$/u.test(m) && m.length < 14 && !/(sorri|ri|suspira|olha|pisca|abraça|beija|cora)/.test(m) ? m.slice(1, -1) : ''));
  t = t.replace(/[*_#`]/g, '');
  t = t.replace(EMOJI, (e) => (e.startsWith('🖤') ? e : ''));
  t = t.replace(/\s*\n+\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
  t = t.replace(/^["“'](.*)["”']$/s, '$1').trim();
  t = t.toLocaleLowerCase('pt-BR');
  // o tique dos modelos pequenos
  t = t.replace(/(^|[.!?…]\s+)(oh+,?\s*|hum+[.,…]*\s*|hm+[.,…]*\s*|ah+,?\s*|que\s+)?interessante[.!,…]*(\s+|$)/gu, '$1').trim();
  t = t.replace(/,?\s*que interessante[.!…]?/gu, '.').replace(/\.\./g, '.').trim();
  // 🖤 é tempero: no máximo um, e não em duas falas seguidas
  let coracoes = 0;
  t = t.replace(/\s*🖤/gu, (c) => (!o.coracao || ++coracoes > 1 || o.anterior?.includes('🖤') ? '' : c)).trim();
  if (t.length < 2) return null;
  if (QUEBROU.test(t) || VAZOU.test(t) || /[\[\]]/.test(t)) return null;
  if (o.serio && /\b(sombra|escur|morte|morr|sangue|terror|cova|caix[aã]o|enterr|fim de tudo)/.test(dobrar(t))) return null;
  const palavras = dobrar(t).split(/[^a-z]+/).filter(Boolean);
  if (palavras.length >= 4 && palavras.filter((w) => INGLES.has(w)).length / palavras.length > 0.3) return null;
  // comprida demais: até três frases e ~240 letras, cortando entre frases
  const frases = t.match(/[^.!?…]+(?:[.!?…]+|$)\s*/gu) ?? [t];
  if (frases.length > 3 || t.length > 260) {
    let curto = '';
    for (const f of frases) {
      if (curto && (curto.length + f.length > 240 || curto.match(/[.!?…](\s|$)/gu)!.length >= 3)) break;
      curto += f;
    }
    if (curto.trim().length < 20) return null;
    t = curto.trim();
  }
  // terminou no meio (acabaram os tokens): fica até a última frase inteira
  if (!/[.!?…🖤)]$/u.test(t)) {
    const fim = Math.max(t.lastIndexOf('. '), t.lastIndexOf('? '), t.lastIndexOf('! '));
    if (fim >= 20) t = t.slice(0, fim + 1);
  }
  if (o.anterior && parecida(t, o.anterior) > 0.8) return null;
  if (o.msg && dobrar(t).replace(/\W/g, '') === dobrar(o.msg).replace(/\W/g, '')) return null;
  // copiou um exemplo: uma palavra marcante dele que a pessoa não disse
  const dito = dobrar(`${o.msg} ${o.contexto ?? ''}`);
  if (MARCAS_EXEMPLO.some((w) => dobrar(t).includes(w) && !dito.includes(w))) return null;
  // virou tique: cinco palavras seguidas de uma fala de exemplo do sistema ("eu sou só um bocado de texto bonito")
  if (o.tom?.length && copiouTom(t, o.tom, `${dito} ${dobrar(o.rascunho ?? '')}`)) return null;
  return t;
}

const palavrasDe = (t: string): string[] => dobrar(t).split(/[^a-z0-9]+/).filter(Boolean);

/** A resposta repete cinco palavras seguidas de uma fala de exemplo, que nem a pessoa nem o rascunho trouxeram? */
function copiouTom(t: string, tom: readonly string[], permitido: string): boolean {
  const N = 5;
  const p = palavrasDe(t);
  if (p.length < N) return false;
  const ok = ` ${palavrasDe(permitido).join(' ')} `;
  const nossas = new Set<string>();
  for (let i = 0; i + N <= p.length; i++) nossas.add(p.slice(i, i + N).join(' '));
  for (const l of tom) {
    const q = palavrasDe(l);
    for (let i = 0; i + N <= q.length; i++) {
      const g = q.slice(i, i + N).join(' ');
      if (nossas.has(g) && !ok.includes(` ${g} `)) return true;
    }
  }
  return false;
}
