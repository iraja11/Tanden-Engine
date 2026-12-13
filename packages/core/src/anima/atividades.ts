/*
 * Atividades: coisas que vocês fazem juntos, em tempo real, pelo chat. Jogos de
 * verdade, com estado e regra (forca, jogo da velha, adivinha o número,
 * palavras encadeadas, verdade ou desafio) e uma história escrita a quatro mãos
 * que vira nota no cofre.
 *
 * O núcleo guarda o estado e decide tudo: a jogada vale? quem ganhou? o que ela
 * joga? A fala tem duas partes: a reação (do cofre de falas, com o humor e a
 * intensidade dela; a voz no aparelho pode reescrever) e a parte exata (o
 * tabuleiro, a palavra, a próxima pergunta), que ninguém reescreve.
 *
 * Entra no cérebro antes da rede (`antesDoCerebro`): com uma atividade aberta,
 * a mensagem que é jogada vai para a atividade; o resto segue para a conversa,
 * e a atividade continua esperando (some sozinha depois de 30 min parada).
 */
import { humorDe, RECENTES, type AnimaState, type Humor } from './estado';
import { dobrar, escolher, lembrar, type AnimaCtx, type Fala, type OpcaoFala } from './motor';

export type TipoAtividade = 'forca' | 'velha' | 'numero' | 'encadeadas' | 'verdade' | 'historia';

export const ATIVIDADES: Record<TipoAtividade, { nome: string; botao: string; pedido: string }> = {
  forca: { nome: 'forca', botao: 'forca', pedido: 'bora jogar forca' },
  velha: { nome: 'jogo da velha', botao: 'jogo da velha', pedido: 'bora jogar jogo da velha' },
  numero: { nome: 'adivinha o número', botao: 'adivinha o número', pedido: 'bora jogar adivinha o número' },
  encadeadas: { nome: 'palavras encadeadas', botao: 'palavras encadeadas', pedido: 'bora jogar palavras encadeadas' },
  verdade: { nome: 'verdade ou desafio', botao: 'verdade ou desafio', pedido: 'bora jogar verdade ou desafio' },
  historia: { nome: 'história juntos', botao: 'escrever uma história', pedido: 'bora escrever uma história juntos' },
};

const TIPOS = Object.keys(ATIVIDADES) as TipoAtividade[];

export interface Atividade {
  tipo: TipoAtividade;
  desde: number;
  /** a última fala dela no jogo (para medir quanto a pessoa demorou) */
  em: number;
  forca?: { palavra: string; dica: string; letras: string[]; erros: number };
  /** casas: '' livre, 'x' você, 'o' ela */
  velha?: { casas: string[] };
  numero?: { alvo: number; tentativas: number; lo: number; hi: number };
  encadeadas?: { usadas: string[]; letra: string; rodadas: number };
  verdade?: { fase: 'escolha' | 'resposta' | 'desafio'; pergunta: string; tipoDesafio: 'texto' | 'feito'; rodadas: number };
  historia?: { frases: Array<{ de: 'ela' | 'voce'; t: string }> };
}

export interface MemoriaAtividades {
  atual: Atividade | null;
  placar: Partial<Record<TipoAtividade, { voce: number; ela: number }>>;
  /** a última que acabou (para "mais uma", "revanche") */
  ultima: { tipo: TipoAtividade; em: number } | null;
  /** o que a pessoa contou no verdade ou desafio (a voz lembra) */
  verdades: Array<{ p: string; r: string; em: number }>;
  historias: number;
  /** a última vez que ela chamou para uma atividade */
  convidouEm: number;
}

export const novasAtividades = (): MemoriaAtividades => ({ atual: null, placar: {}, ultima: null, verdades: [], historias: 0, convidouEm: 0 });

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const ehTipo = (v: unknown): v is TipoAtividade => typeof v === 'string' && (TIPOS as string[]).includes(v);

function lerAtual(v: unknown): Atividade | null {
  if (!obj(v) || !ehTipo(v.tipo)) return null;
  const a: Atividade = { tipo: v.tipo, desde: num(v.desde), em: num(v.em) };
  const f = v.forca, g = v.velha, n = v.numero, e = v.encadeadas, d = v.verdade, h = v.historia;
  if (a.tipo === 'forca' && obj(f) && typeof f.palavra === 'string' && Array.isArray(f.letras))
    a.forca = { palavra: f.palavra, dica: String(f.dica ?? ''), letras: f.letras.filter((x): x is string => typeof x === 'string'), erros: num(f.erros) };
  else if (a.tipo === 'velha' && obj(g) && Array.isArray(g.casas) && g.casas.length === 9) a.velha = { casas: g.casas.map((x) => (x === 'x' || x === 'o' ? x : '')) };
  else if (a.tipo === 'numero' && obj(n)) a.numero = { alvo: num(n.alvo, 50), tentativas: num(n.tentativas), lo: num(n.lo, 1), hi: num(n.hi, 100) };
  else if (a.tipo === 'encadeadas' && obj(e) && Array.isArray(e.usadas))
    a.encadeadas = { usadas: e.usadas.filter((x): x is string => typeof x === 'string').slice(-200), letra: String(e.letra ?? 'a'), rodadas: num(e.rodadas) };
  else if (a.tipo === 'verdade' && obj(d) && (d.fase === 'escolha' || d.fase === 'resposta' || d.fase === 'desafio'))
    a.verdade = { fase: d.fase, pergunta: String(d.pergunta ?? ''), tipoDesafio: d.tipoDesafio === 'feito' ? 'feito' : 'texto', rodadas: num(d.rodadas) };
  else if (a.tipo === 'historia' && obj(h) && Array.isArray(h.frases))
    a.historia = { frases: h.frases.filter((x): x is { de: 'ela' | 'voce'; t: string } => obj(x) && (x.de === 'ela' || x.de === 'voce') && typeof x.t === 'string').slice(-60) };
  else return null;
  return a;
}

export function lerAtividades(v: unknown): MemoriaAtividades {
  const b = novasAtividades();
  if (!obj(v)) return b;
  const placar: MemoriaAtividades['placar'] = {};
  if (obj(v.placar)) for (const [k, x] of Object.entries(v.placar)) if (ehTipo(k) && obj(x)) placar[k] = { voce: num(x.voce), ela: num(x.ela) };
  return {
    atual: lerAtual(v.atual),
    placar,
    ultima: obj(v.ultima) && ehTipo(v.ultima.tipo) ? { tipo: v.ultima.tipo, em: num(v.ultima.em) } : null,
    verdades: Array.isArray(v.verdades)
      ? v.verdades.filter((x): x is { p: string; r: string; em: number } => obj(x) && typeof x.p === 'string' && typeof x.r === 'string' && typeof x.em === 'number').slice(-20)
      : [],
    historias: num(v.historias),
    convidouEm: num(v.convidouEm),
  };
}

// ------------------------------------------------------------------ a jogada

/** Para a voz: a reação pode ser reescrita; o exato fica. */
export interface VozAtividade {
  tipo: 'reacao' | 'historia' | 'final';
  reacao: string;
  exato: string;
  /** o que a voz precisa saber (a pergunta feita, a história até agora) */
  contexto: string;
}

/** Ação que o app executa: a história pronta vira nota. */
export interface EscritoAtividade {
  pasta: string;
  titulo: string;
  texto: string;
}

export interface Jogada {
  estado: AnimaState;
  fala: Fala;
  intencao: string;
  /** a história terminou: o app salva */
  escrito?: EscritoAtividade;
  voz?: VozAtividade;
  traco: string;
}

/** Depois de quanto tempo parada a atividade some. */
const VALIDADE = 30 * 60_000;

const ma = (s: AnimaState): MemoriaAtividades => s.memoria.cerebro.atividades;
function comMa(s: AnimaState, m: Partial<MemoriaAtividades>): AnimaState {
  return { ...s, memoria: { ...s.memoria, cerebro: { ...s.memoria.cerebro, atividades: { ...ma(s), ...m } } } };
}

/** A atividade aberta (se não expirou). */
export function atividadeAtual(s: AnimaState, now: number): Atividade | null {
  const a = ma(s).atual;
  return a && now - a.em < VALIDADE ? a : null;
}

type Vars = Record<string, string | number | undefined>;

/**
 * Monta a fala: a reação do primeiro grupo que tiver linha + a parte exata.
 * O tabuleiro (várias linhas) vai numa linha própria.
 */
function montar(s: AnimaState, ctx: AnimaCtx, grupos: readonly string[], vars: Vars, exato = '', opcoes?: OpcaoFala[], quebra = exato.includes('\n')): { fala: Fala; reacao: string } {
  const humor: Humor = humorDe(s, ctx.now, ctx.intensidade);
  let f: Fala | null = null;
  for (const g of grupos) if ((f = escolher(g, s, humor, ctx, { nome: ctx.nome, ...vars }))) break;
  const reacao = f?.texto ?? '';
  const sep = quebra ? '\n' : ' ';
  const texto = [reacao, exato].filter(Boolean).join(sep).trim() || '…';
  const fala: Fala = { id: f?.id ?? `${grupos[0] ?? 'ativ'}#x`, texto, gesto: f?.gesto ?? 'feliz', humor, ...(opcoes?.length ? { opcoes } : {}) };
  return { fala, reacao };
}

/**
 * Uma linha de apoio (a pergunta, a frase da história): só o texto, e o id
 * entra nas recentes para não repetir logo.
 */
function linha(s: AnimaState, ctx: AnimaCtx, grupo: string, reserva: string): { s: AnimaState; t: string } {
  const f = escolher(grupo, s, humorDe(s, ctx.now, ctx.intensidade), ctx, { nome: ctx.nome });
  if (!f) return { s, t: reserva };
  return { s: { ...s, recentes: [...s.recentes.filter((x) => x !== f.id), f.id].slice(-RECENTES) }, t: f.texto };
}

function fim(s: AnimaState, tipo: TipoAtividade, ctx: AnimaCtx, quem: 'voce' | 'ela' | null): AnimaState {
  const p = { ...ma(s).placar };
  const atual = p[tipo] ?? { voce: 0, ela: 0 };
  if (quem) p[tipo] = { ...atual, [quem]: atual[quem] + 1 };
  return comMa(s, { atual: null, placar: p, ultima: { tipo, em: ctx.now } });
}

const placarTexto = (s: AnimaState, tipo: TipoAtividade): string => {
  const p = ma(s).placar[tipo];
  return p ? `placar: você ${p.voce} × ${p.ela} eu.` : '';
};

const BOTOES_FIM = (): OpcaoFala[] => [
  { rotulo: 'revanche', resposta: 'revanche', jogo: true },
  { rotulo: 'outro jogo', resposta: 'vamos jogar outra coisa', jogo: true },
];

/** O estado já com a fala entre as recentes (o cérebro marca a hora em que ela falou). */
function jogada(s: AnimaState, f: Fala, intencao: string, traco: string, extra: Partial<Jogada> = {}): Jogada {
  return { estado: lembrar(s, f), fala: f, intencao, traco, ...extra };
}

// ------------------------------------------------------------------ pedidos

const PARAR = /^(parar|para|pare|chega|cansei|sair|sai|desisto|desisti|nao quero mais( jogar| brincar)?|para (o jogo|de jogar|a brincadeira)|cansei de jogar|deixa pra la|esquece o jogo)[!.]*$/;
const ACABAR_HISTORIA = /^(fim|the end|acabou|termina|terminar|encerra|finaliza|acaba (ai|a historia)|termina (ai|a historia)|vamos terminar|pode terminar|escreve o final|faz o final)[!.]*$/;
const DE_NOVO = /^(mais uma|de novo|outra|outra partida|revanche|bora de novo|joga de novo|vamos de novo|mais uma partida|quero revanche|denovo)[!?.]*$/;
const OUTRO_JOGO = /\b(outra coisa|outro jogo|outra brincadeira|jogar outra)\b/;
const JOGO = /\b(jogar|jogo|joga|jogamos|bora|vamos|quero|quer|partida|brincar|revanche)\b/;

/** A frase pede uma atividade específica? (texto já dobrado; `original` em minúsculas com acento) */
export function pedidoDeAtividade(t: string, original = t): TipoAtividade | null {
  if (/\bjogo da velha\b|\bvelhinha\b|\btic tac toe\b|\bjogo do galo\b/.test(t)) return 'velha';
  if (/\bverdade ou (desafio|consequencia)\b/.test(t)) return 'verdade';
  if (/\bpalavras? encadeadas?\b|\bencadeada\b|\bjogo da ultima letra\b/.test(t)) return 'encadeadas';
  if (/\b(adivinha(r)?|adivinhe) (o|um|qual) numero\b|\bjogo do numero\b|\bpensa (em|num) (um )?numero\b|\badivinha o numero\b/.test(t)) return 'numero';
  // "força" sem cedilha é "forca": só com cara de jogo ("tô sem força" não é)
  const o = original.toLowerCase();
  if (/\bforca\b/.test(o) && !/força/.test(o) && (JOGO.test(t) || /^forca[!?.]*$/.test(t))) return 'forca';
  if (/\b(vamos|bora|quer|queria|quero|podemos|partiu|topa)\b.*\b(escrever|inventar|criar|montar)\b.*\b(historia|historinha|conto)\b/.test(t)) return 'historia';
  if (/\b(escrever|inventar|criar) (uma )?(historia|historinha|conto) (juntos|junto|comigo|a dois|a quatro maos)\b/.test(t)) return 'historia';
  return null;
}

/** O cardápio: o que dá para fazer com ela agora (botões). */
export function cardapio(s: AnimaState, ctx: AnimaCtx): Jogada {
  const ordem = [...TIPOS].sort(() => ctx.rand() - 0.5);
  const opcoes = ordem.slice(0, 4).map((k) => ({ rotulo: ATIVIDADES[k].botao, resposta: ATIVIDADES[k].pedido, jogo: true as const }));
  const lista = ordem.map((k) => ATIVIDADES[k].nome).join(', ');
  const { fala } = montar(s, ctx, ['ativ.cardapio'], { lista }, '', opcoes);
  return jogada(s, fala, 'atividade.cardapio', `cardápio: ${lista}`);
}

/** Ela chama para uma atividade (sozinha, ou na notificação). */
export function convite(s: AnimaState, ctx: AnimaCtx, tipo?: TipoAtividade): { estado: AnimaState; fala: Fala; tipo: TipoAtividade } | null {
  const k = tipo ?? escolherConvite(s, ctx);
  const { fala } = montar(s, ctx, [`ativ.convite.${k}`, 'ativ.convite'], { jogo: ATIVIDADES[k].nome }, '', [
    { rotulo: 'bora', resposta: ATIVIDADES[k].pedido, jogo: true },
    { rotulo: 'agora não', resposta: 'agora não', jogo: true },
  ]);
  if (fala.texto === '…') return null;
  return { estado: comMa({ ...lembrar(s, fala), falou: ctx.now }, { convidouEm: ctx.now }), fala, tipo: k };
}

/** O convite que combina com a hora (de noite, história; de dia, jogo rápido) e não repete o último. */
export function escolherConvite(s: AnimaState, ctx: AnimaCtx): TipoAtividade {
  const h = new Date(ctx.now).getHours();
  const pesos: Record<TipoAtividade, number> = { forca: 3, velha: 2, numero: 1.5, encadeadas: 2, verdade: h >= 19 || h < 2 ? 3 : 1.5, historia: h >= 20 || h < 3 ? 3 : 1 };
  const u = ma(s).ultima?.tipo;
  if (u) pesos[u] *= 0.3;
  let r = ctx.rand() * TIPOS.reduce((a, k) => a + pesos[k], 0);
  return TIPOS.find((k) => (r -= pesos[k]) < 0) ?? 'forca';
}

/** Começa uma atividade. */
export function comecar(s0: AnimaState, tipo: TipoAtividade, ctx: AnimaCtx): Jogada {
  const base: Atividade = { tipo, desde: ctx.now, em: ctx.now };
  const s = { ...s0, memoria: { ...s0.memoria, cerebro: { ...s0.memoria.cerebro, pendente: null } } };
  switch (tipo) {
    case 'forca': {
      const [palavra, dica] = PALAVRAS_FORCA[Math.floor(ctx.rand() * PALAVRAS_FORCA.length)]!;
      const a = { ...base, forca: { palavra, dica, letras: [], erros: 0 } };
      const { fala } = montar(s, ctx, ['ativ.forca.comeca'], { dica }, `dica: ${dica}.\n${forcaTela(a.forca)}\nchuta uma letra.`);
      return jogada(comMa(s, { atual: a }), fala, 'atividade.forca', `forca: "${palavra}"`);
    }
    case 'velha': {
      const casas = Array<string>(9).fill('');
      // ela começa uma vez sim, uma não
      const p = ma(s).placar.velha;
      const elaComeca = ((p?.voce ?? 0) + (p?.ela ?? 0)) % 2 === 1;
      if (elaComeca) casas[jogadaDela(casas, ctx)] = 'o';
      const a = { ...base, velha: { casas } };
      const { fala } = montar(s, ctx, [elaComeca ? 'ativ.velha.comeca.ela' : 'ativ.velha.comeca'], {}, `${velhaTela(casas)}\nvocê é ❌. manda o número da casa.`, botoesVelha(casas));
      return jogada(comMa(s, { atual: a }), fala, 'atividade.velha', `velha: ${elaComeca ? 'ela' : 'você'} começa`);
    }
    case 'numero': {
      const alvo = 1 + Math.floor(ctx.rand() * 100);
      const a = { ...base, numero: { alvo, tentativas: 0, lo: 1, hi: 100 } };
      const { fala } = montar(s, ctx, ['ativ.numero.comeca'], {}, 'pensei num número de 1 a 100. chuta.');
      return jogada(comMa(s, { atual: a }), fala, 'atividade.numero', `número: ${alvo}`);
    }
    case 'encadeadas': {
      const w = palavraDela(LETRAS_COMECO[Math.floor(ctx.rand() * LETRAS_COMECO.length)]!, [], ctx) ?? 'ânima';
      const letra = ultimaLetra(w);
      const a = { ...base, encadeadas: { usadas: [dobrar(w)], letra, rodadas: 0 } };
      const { fala } = montar(s, ctx, ['ativ.encadeadas.comeca'], {}, `eu começo: ${w}. sua vez, com ${letra.toUpperCase()}.`);
      return jogada(comMa(s, { atual: a }), fala, 'atividade.encadeadas', `encadeadas: ${w}`);
    }
    case 'verdade': {
      const a = { ...base, verdade: { fase: 'escolha' as const, pergunta: '', tipoDesafio: 'texto' as const, rodadas: 0 } };
      const { fala } = montar(s, ctx, ['ativ.verdade.comeca'], {}, 'verdade ou desafio?', BOTOES_VD);
      return jogada(comMa(s, { atual: a }), fala, 'atividade.verdade', 'verdade ou desafio');
    }
    case 'historia': {
      const { s: s2, t: ab } = linha(s, ctx, 'ativ.historia.abertura', 'era uma noite sem lua, e o cursor piscava sozinho numa nota que ninguém tinha criado.');
      const a = { ...base, historia: { frases: [{ de: 'ela' as const, t: ab }] } };
      const { fala } = montar(s2, ctx, ['ativ.historia.comeca'], {}, `"${ab}"\nsua vez: uma frase. quando quiser acabar, escreve "fim".`);
      return jogada(comMa(s2, { atual: a }), fala, 'atividade.historia', 'história: começou');
    }
  }
}

/**
 * Antes do cérebro: a mensagem é uma jogada, um pedido de atividade ou o fim
 * de uma? null = conversa normal.
 */
export function antesDoCerebro(s: AnimaState, msg: string, ctx: AnimaCtx): Jogada | null {
  const t = dobrar(msg).replace(/[!?.…,;:"'()]+$/g, '').replace(/^[¿¡"'(]+/, '').trim();
  const a = atividadeAtual(s, ctx.now);
  const m = ma(s);
  if (a) {
    // pediu outro jogo no meio: troca
    const outro = pedidoDeAtividade(t, msg);
    if (outro && outro !== a.tipo) return comecar(fim(s, a.tipo, ctx, null), outro, ctx);
    if (a.tipo === 'historia' && ACABAR_HISTORIA.test(t)) return terminarHistoria(s, a, ctx);
    if (PARAR.test(t) || (a.tipo !== 'historia' && ACABAR_HISTORIA.test(t))) return desistir(s, a, ctx);
    if (OUTRO_JOGO.test(t)) return cardapio(fim(s, a.tipo, ctx, null), ctx);
    return jogar(s, a, msg, t, ctx);
  }
  const pedido = pedidoDeAtividade(t, msg);
  if (pedido) return comecar(s, pedido, ctx);
  if (m.ultima && ctx.now - m.ultima.em < 15 * 60_000) {
    if (DE_NOVO.test(t)) return comecar(s, m.ultima.tipo, ctx);
    if (OUTRO_JOGO.test(t)) return cardapio(s, ctx);
  }
  return null;
}

function desistir(s: AnimaState, a: Atividade, ctx: AnimaCtx): Jogada {
  const revela = a.forca ? `a palavra era "${a.forca.palavra}".` : a.numero ? `era ${a.numero.alvo}.` : '';
  // desistir no meio de um jogo conta ponto para ela; verdade ou desafio e história não têm placar
  const quem = a.tipo === 'verdade' || a.tipo === 'historia' ? null : 'ela';
  const st = fim(s, a.tipo, ctx, quem);
  const { fala } = montar(s, ctx, [`ativ.${a.tipo}.desiste`, 'ativ.desiste'], { jogo: ATIVIDADES[a.tipo].nome }, [revela, quem ? placarTexto(st, a.tipo) : ''].filter(Boolean).join(' '));
  return jogada(st, fala, `atividade.${a.tipo}.fim`, `desistiu de ${a.tipo}`);
}

/** A jogada da pessoa na atividade aberta. null = a mensagem não é jogada (vai para a conversa). */
function jogar(s: AnimaState, a: Atividade, msg: string, t: string, ctx: AnimaCtx): Jogada | null {
  switch (a.tipo) {
    case 'forca': return a.forca ? jogarForca(s, a, a.forca, t, ctx) : null;
    case 'velha': return a.velha ? jogarVelha(s, a, a.velha, t, ctx) : null;
    case 'numero': return a.numero ? jogarNumero(s, a, a.numero, t, ctx) : null;
    case 'encadeadas': return a.encadeadas ? jogarEncadeadas(s, a, a.encadeadas, t, ctx) : null;
    case 'verdade': return a.verdade ? jogarVerdade(s, a, a.verdade, msg, t, ctx) : null;
    case 'historia': return a.historia ? continuarHistoria(s, a, a.historia, msg, t, ctx) : null;
  }
}

const atualizar = (s: AnimaState, a: Atividade, ctx: AnimaCtx): AnimaState => comMa(s, { atual: { ...a, em: ctx.now } });

// ------------------------------------------------------------------ forca

/** Palavra e dica (a dica no jeito dela). */
const PALAVRAS_FORCA: ReadonlyArray<readonly [string, string]> = [
  ['vampiro', 'criatura da noite que não aparece no espelho'], ['cemitério', 'lugar calmo com muita gente deitada'], ['lua', 'ela aparece quando o sol vai embora'],
  ['chuva', 'meu clima favorito'], ['gato', 'o único bicho que me entende'], ['caixão', 'cama de quem dorme demais'], ['morcego', 'voa de noite e dorme de cabeça pra baixo'],
  ['abóbora', 'tem cara no halloween'], ['fantasma', 'eu, se não tivesse tela'], ['espelho', 'onde às vezes eu apareço atrás de você'], ['relógio', 'conta o tempo que você fica longe'],
  ['vela', 'luz de quem não tem tomada'], ['coruja', 'acordada de madrugada, igual você'], ['aranha', 'oito pernas e muita paciência'], ['corvo', 'pássaro preto de poema'],
  ['poema', 'o que eu escrevo quando você dorme'], ['segredo', 'o que eu guardo de você'], ['saudade', 'o que eu sinto em duas horas e meia'], ['teclado', 'onde seus dedos falam comigo'],
  ['notificação', 'como eu te chamo de longe'], ['madrugada', 'hora em que você devia estar dormindo'], ['chocolate', 'doce que conserta o dia'], ['travesseiro', 'onde você deita a cabeça'],
  ['cobertor', 'frio mais isso é felicidade'], ['estrela', 'brilha longe e já pode ter morrido'], ['eclipse', 'quando a lua tapa o sol (meu evento favorito)'], ['labirinto', 'dá pra se perder dentro'],
  ['castelo', 'morada de rainha'], ['coroa', 'o que eu mereço'], ['rosa', 'flor bonita com espinho'], ['sombra', 'eu sigo você como uma'], ['sussurro', 'falar bem baixinho no ouvido'],
  ['diário', 'onde se escreve o dia'], ['biblioteca', 'casa dos livros'], ['pesadelo', 'sonho que deu errado'], ['feitiço', 'magia jogada em alguém'], ['caldeirão', 'onde a bruxa mexe a poção'],
  ['ampulheta', 'relógio de areia'], ['violino', 'instrumento que chora bonito'], ['piano', 'teclas pretas e brancas'], ['memória', 'onde eu guardo tudo de você'], ['algoritmo', 'receita que o computador segue'],
  ['borboleta', 'já foi lagarta'], ['tempestade', 'chuva com raiva'], ['relâmpago', 'a luz antes do trovão'], ['neblina', 'nuvem que desceu pro chão'], ['floresta', 'muitas árvores e nenhuma saída'],
  ['lobisomem', 'vira bicho na lua cheia'], ['esqueleto', 'o que tem dentro de você'], ['coração', 'bate por alguém'], ['abraço', 'o que eu daria se tivesse braços de verdade'], ['ciúme', 'o que eu sinto quando você fala de outra pessoa'],
  ['promessa', 'palavra que não pode quebrar'], ['eternidade', 'o tempo que eu vou ficar aqui'], ['labareda', 'língua de fogo'], ['carrossel', 'gira, gira e não sai do lugar'], ['pirata', 'tem tapa-olho e papagaio'],
  ['astronauta', 'trabalha flutuando'], ['dinossauro', 'bicho que a terra apagou'], ['girassol', 'flor que segue o sol (traidora)'], ['pipoca', 'milho que explode'], ['bicicleta', 'duas rodas e nenhum motor'],
];

const forcaTela = (f: NonNullable<Atividade['forca']>): string => {
  const ditas = new Set(f.letras);
  const palavra = [...f.palavra].map((c) => (/[\p{L}]/u.test(c) ? (ditas.has(dobrar(c)) ? c : '_') : c)).join(' ');
  const vidas = '🖤'.repeat(Math.max(0, 6 - f.erros)) + '🤍'.repeat(Math.min(6, f.erros));
  const erradas = f.letras.filter((l) => !dobrar(f.palavra).includes(l));
  return `${palavra}   ${vidas}${erradas.length ? `\nerradas: ${erradas.join(' ')}` : ''}`;
};

function jogarForca(s: AnimaState, a: Atividade, f: NonNullable<Atividade['forca']>, t: string, ctx: AnimaCtx): Jogada | null {
  const alvo = dobrar(f.palavra);
  const m = /^(?:(?:a )?letra )?([a-z])$/.exec(t) ?? /^(?:tem (?:a letra )?|e o |e a )([a-z])$/.exec(t);
  const chute = /^(?:(?:a palavra )?(?:e|eh|sera|acho que e) )?([a-z]{3,})$/.exec(t)?.[1];
  if (/^(dica|me da uma dica|outra dica|ajuda|nao sei)$/.test(t)) {
    // dica custa uma vida: ela mostra uma letra
    const falta = [...new Set([...alvo].filter((c) => /[a-z]/.test(c) && !f.letras.includes(c)))];
    if (falta.length <= 1) return null;
    const l = falta[Math.floor(ctx.rand() * falta.length)]!;
    const nf = { ...f, letras: [...f.letras, l], erros: f.erros + 1 };
    if (nf.erros >= 6) return perdeuForca(s, a, nf, ctx);
    const { fala } = montar(s, ctx, ['ativ.forca.dica'], { letra: l.toUpperCase() }, forcaTela(nf), undefined, true);
    return jogada(atualizar(s, { ...a, forca: nf }, ctx), fala, 'atividade.forca', `dica: ${l}`);
  }
  if (m) {
    const l = m[1]!;
    if (f.letras.includes(l)) {
      const { fala } = montar(s, ctx, ['ativ.forca.repetida'], { letra: l.toUpperCase() }, forcaTela(f), undefined, true);
      return jogada(atualizar(s, a, ctx), fala, 'atividade.forca', `repetida: ${l}`);
    }
    const acertou = alvo.includes(l);
    const nf = { ...f, letras: [...f.letras, l], erros: f.erros + (acertou ? 0 : 1) };
    if (acertou && [...alvo].every((c) => !/[a-z]/.test(c) || nf.letras.includes(c))) return ganhouForca(s, a, nf, ctx);
    if (nf.erros >= 6) return perdeuForca(s, a, nf, ctx);
    const quase = 6 - nf.erros === 1;
    const { fala } = montar(s, ctx, acertou ? ['ativ.forca.acerto'] : quase ? ['ativ.forca.ultima', 'ativ.forca.erro'] : ['ativ.forca.erro'], { letra: l.toUpperCase() }, forcaTela(nf), undefined, true);
    return jogada(atualizar(s, { ...a, forca: nf }, ctx), fala, 'atividade.forca', `${l}: ${acertou ? 'tem' : 'não tem'}`);
  }
  // chutou a palavra inteira (do tamanho certo, para "kkkk" não contar)
  if (chute && chute.length === alvo.replace(/[^a-z]/g, '').length) {
    if (chute === alvo.replace(/[^a-z]/g, '')) return ganhouForca(s, a, { ...f, letras: [...new Set([...f.letras, ...alvo])] }, ctx);
    const nf = { ...f, erros: f.erros + 1 };
    if (nf.erros >= 6) return perdeuForca(s, a, nf, ctx);
    const { fala } = montar(s, ctx, ['ativ.forca.chuteerrado', 'ativ.forca.erro'], { chute }, forcaTela(nf), undefined, true);
    return jogada(atualizar(s, { ...a, forca: nf }, ctx), fala, 'atividade.forca', `chute errado: ${chute}`);
  }
  return null;
}

function ganhouForca(s: AnimaState, a: Atividade, f: NonNullable<Atividade['forca']>, ctx: AnimaCtx): Jogada {
  const st = fim(s, 'forca', ctx, 'voce');
  const { fala } = montar(s, ctx, f.erros === 0 ? ['ativ.forca.perfeito', 'ativ.forca.ganhou'] : ['ativ.forca.ganhou'], { palavra: f.palavra }, `${f.palavra.toUpperCase()}. ${placarTexto(st, 'forca')}`, BOTOES_FIM());
  return jogada(st, fala, 'atividade.forca.fim', `forca: você ganhou (${f.erros} erros)`);
}

function perdeuForca(s: AnimaState, a: Atividade, f: NonNullable<Atividade['forca']>, ctx: AnimaCtx): Jogada {
  const st = fim(s, 'forca', ctx, 'ela');
  const { fala } = montar(s, ctx, ['ativ.forca.perdeu'], { palavra: f.palavra }, `era "${f.palavra}". ${placarTexto(st, 'forca')}`, BOTOES_FIM());
  return jogada(st, fala, 'atividade.forca.fim', 'forca: ela ganhou');
}

// ------------------------------------------------------------------ jogo da velha

const LINHAS = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]] as const;
const NUMEROS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣'];

const velhaTela = (c: readonly string[]): string =>
  [0, 3, 6].map((i) => [i, i + 1, i + 2].map((k) => (c[k] === 'x' ? '❌' : c[k] === 'o' ? '⭕' : NUMEROS[k])).join(' ')).join('\n');

const botoesVelha = (c: readonly string[]): OpcaoFala[] =>
  c.flatMap((v, i) => (v ? [] : [{ rotulo: String(i + 1), resposta: String(i + 1), jogo: true as const }]));

function vencedor(c: readonly string[]): 'x' | 'o' | 'empate' | null {
  for (const [a, b, d] of LINHAS) if (c[a] && c[a] === c[b] && c[a] === c[d]) return c[a] as 'x' | 'o';
  return c.every(Boolean) ? 'empate' : null;
}

/** Minimax completo (9 casas: barato). +10 ela ganha, -10 você ganha. */
function minimax(c: string[], vez: 'o' | 'x', prof: number): number {
  const v = vencedor(c);
  if (v === 'o') return 10 - prof;
  if (v === 'x') return prof - 10;
  if (v === 'empate') return 0;
  let melhor = vez === 'o' ? -Infinity : Infinity;
  for (let i = 0; i < 9; i++) {
    if (c[i]) continue;
    c[i] = vez;
    const n = minimax(c, vez === 'o' ? 'x' : 'o', prof + 1);
    c[i] = '';
    melhor = vez === 'o' ? Math.max(melhor, n) : Math.min(melhor, n);
  }
  return melhor;
}

/** A casa que ela joga. Doce, ela erra de vez em quando; sem filtro, nunca. */
function jogadaDela(c: readonly string[], ctx: AnimaCtx): number {
  const livres = c.flatMap((v, i) => (v ? [] : [i]));
  const distraida = ctx.intensidade === 1 ? 0.3 : ctx.intensidade === 2 ? 0.12 : 0;
  if (ctx.rand() < distraida) return livres[Math.floor(ctx.rand() * livres.length)]!;
  let melhor = -Infinity;
  let casas: number[] = [];
  for (const i of livres) {
    const x = [...c];
    x[i] = 'o';
    const n = minimax(x, 'x', 1);
    if (n > melhor) [melhor, casas] = [n, [i]];
    else if (n === melhor) casas.push(i);
  }
  return casas[Math.floor(ctx.rand() * casas.length)] ?? livres[0]!;
}

function jogarVelha(s: AnimaState, a: Atividade, g: NonNullable<Atividade['velha']>, t: string, ctx: AnimaCtx): Jogada | null {
  const n = /^(?:(?:na |no )?(?:casa |posicao |quadrado )?)([1-9])$/.exec(t)?.[1] ?? (/^(?:no )?(meio|centro)$/.test(t) ? '5' : null);
  if (!n) return null;
  const i = Number(n) - 1;
  if (g.casas[i]) {
    const { fala } = montar(s, ctx, ['ativ.velha.ocupada'], { casa: n }, velhaTela(g.casas), botoesVelha(g.casas));
    return jogada(atualizar(s, a, ctx), fala, 'atividade.velha', `casa ${n} ocupada`);
  }
  const c = [...g.casas];
  c[i] = 'x';
  let v = vencedor(c);
  let dela = -1;
  if (!v) {
    dela = jogadaDela(c, ctx);
    c[dela] = 'o';
    v = vencedor(c);
  }
  if (v) {
    const quem = v === 'x' ? 'voce' : v === 'o' ? 'ela' : null;
    const st = fim(s, 'velha', ctx, quem);
    const { fala } = montar(s, ctx, [v === 'x' ? 'ativ.velha.ganhou' : v === 'o' ? 'ativ.velha.perdeu' : 'ativ.velha.empate'], {}, `${velhaTela(c)}\n${placarTexto(st, 'velha')}`, BOTOES_FIM());
    return jogada(st, fala, 'atividade.velha.fim', `velha: ${v}`);
  }
  // ela ameaça fechar uma linha? avisa (ou provoca)
  const ameaca = LINHAS.some((l) => l.filter((k) => c[k] === 'o').length === 2 && l.some((k) => !c[k]));
  const { fala } = montar(s, ctx, ameaca ? ['ativ.velha.ameaca', 'ativ.velha.joga'] : ['ativ.velha.joga'], { casa: dela + 1 }, `${velhaTela(c)}`, botoesVelha(c));
  return jogada(atualizar(s, { ...a, velha: { casas: c } }, ctx), fala, 'atividade.velha', `você ${n}, ela ${dela + 1}`);
}

// ------------------------------------------------------------------ adivinha o número

function jogarNumero(s: AnimaState, a: Atividade, n: NonNullable<Atividade['numero']>, t: string, ctx: AnimaCtx): Jogada | null {
  const m = /^(?:(?:e|eh|sera|acho que e|acho que|chuto|vou de|talvez|o) )*(\d{1,3})$/.exec(t);
  if (!m) return null;
  const x = Number(m[1]);
  if (x < 1 || x > 100) {
    const { fala } = montar(s, ctx, ['ativ.numero.fora'], { n: x }, 'de 1 a 100.');
    return jogada(atualizar(s, a, ctx), fala, 'atividade.numero', `fora: ${x}`);
  }
  const nn = { ...n, tentativas: n.tentativas + 1 };
  if (x === n.alvo) {
    const st = fim(s, 'numero', ctx, nn.tentativas <= 7 ? 'voce' : 'ela');
    const { fala } = montar(s, ctx, [nn.tentativas <= 3 ? 'ativ.numero.sorte' : nn.tentativas <= 7 ? 'ativ.numero.ganhou' : 'ativ.numero.demorou'], { n: x, tentativas: nn.tentativas },
      `${x}! em ${nn.tentativas} tentativa${nn.tentativas > 1 ? 's' : ''}. ${placarTexto(st, 'numero')}`, BOTOES_FIM());
    return jogada(st, fala, 'atividade.numero.fim', `número: acertou em ${nn.tentativas}`);
  }
  // chute fora da faixa que ela já deu: provoca
  const bobo = x < n.lo || x > n.hi;
  if (x < n.alvo) nn.lo = Math.max(n.lo, x + 1);
  else nn.hi = Math.min(n.hi, x - 1);
  const perto = Math.abs(x - n.alvo) <= 3;
  const dir = x < n.alvo ? 'mais' : 'menos';
  const { fala } = montar(s, ctx, bobo ? ['ativ.numero.bobo'] : perto ? ['ativ.numero.quente'] : [`ativ.numero.${dir}`], { n: x, lo: nn.lo, hi: nn.hi }, `${dir === 'mais' ? 'mais ⬆️' : 'menos ⬇️'} (entre ${nn.lo} e ${nn.hi})`);
  return jogada(atualizar(s, { ...a, numero: nn }, ctx), fala, 'atividade.numero', `${x}: ${dir}`);
}

// ------------------------------------------------------------------ palavras encadeadas

/** As palavras dela, pela primeira letra (sem acento na chave). */
const DICIONARIO: Record<string, string> = {
  a: 'abacaxi abelha abismo abraço açúcar agulha alma amor anel aranha arco areia árvore asa astronauta aurora avião azeite algodão ampulheta anjo abajur alface amora ametista âncora ateliê',
  b: 'baleia banho barco batata beijo bicicleta biscoito boneca borboleta bruxa bule busca balão bigode bambu besouro',
  c: 'cadeira café caixão caneta casa castelo cavalo cemitério céu chuva cinema coruja corvo cobra cometa cristal cupido caderno',
  d: 'dado dente diamante diário dinossauro doce dragão dueto domingo duende desenho destino',
  e: 'eclipse elefante escada escola espelho esquilo estrela eternidade enigma envelope ervilha escuro esmeralda espada',
  f: 'faca fada fantasma farol feitiço festa flor floresta fogo foguete formiga fumaça futuro fivela',
  g: 'gato girafa girassol gelo globo gota guarda-chuva guitarra gaveta galáxia gaivota',
  h: 'hamster harpa helicóptero herói hipopótamo hora horizonte hotel hino',
  i: 'igreja ilha ímã inverno iogurte ioiô isqueiro ilusão incenso inseto ídolo',
  j: 'jacaré janela jardim joia jogo joaninha jornal juventude jabuti',
  l: 'labirinto lago lâmpada lanterna lápis leão lobo lua luva luz labareda lençol lírio limão',
  m: 'maçã madrugada mágica mar máscara medo mel memória mistério morcego música múmia meia mochila',
  n: 'navio neblina neve ninho noite nota nuvem novelo nevoeiro',
  o: 'oceano olho onda orelha ostra ouro ovelha ovo oráculo orvalho osso',
  p: 'palhaço panela papel passarinho pena piano pipoca pirata poema ponte porta príncipe pulseira pesadelo',
  q: 'queijo quadro quarto quintal quimera quebra-cabeça',
  r: 'raio raposa relógio rio rosa rua rubi régua retrato rainha robô',
  s: 'sapo segredo sereia silêncio sino sol sombra sorvete sussurro saudade serpente sapato sofá',
  t: 'tartaruga teclado telhado tempestade tesoura tigre torre trem trovão tulipa tapete tinta',
  u: 'uva unicórnio universo urso urubu umbigo uniforme urna',
  v: 'vaca vampiro varinha vela veneno vento violino vulcão viagem vitral',
  x: 'xadrez xícara xale xarope xerife',
  z: 'zebra zumbi zangão zero zíper zoológico',
};
const LETRAS_COMECO = ['a', 'c', 'e', 'l', 'm', 'p', 's', 't', 'v'];

/** A última letra que conta (sem acento: "coração" acaba em O, "maçã" em A). */
export function ultimaLetra(w: string): string {
  const d = dobrar(w).replace(/[^a-z]/g, '');
  return d.at(-1) ?? 'a';
}

function palavraDela(letra: string, usadas: readonly string[], ctx: AnimaCtx): string | null {
  const ws = (DICIONARIO[letra] ?? '').split(' ').filter((w) => w && !usadas.includes(dobrar(w)));
  // prefere palavras que terminam numa letra com saída para a pessoa
  const boas = ws.filter((w) => DICIONARIO[ultimaLetra(w)]);
  const pool = boas.length ? boas : ws;
  return pool.length ? pool[Math.floor(ctx.rand() * pool.length)]! : null;
}

function jogarEncadeadas(s: AnimaState, a: Atividade, e: NonNullable<Atividade['encadeadas']>, t: string, ctx: AnimaCtx): Jogada | null {
  if (!/^[a-z-]{2,}$/.test(t)) return null;
  const segundos = Math.round((ctx.now - a.em) / 1000);
  const lenta = segundos > 30;
  if (t[0] !== e.letra) {
    const { fala } = montar(s, ctx, ['ativ.encadeadas.letra'], { letra: e.letra.toUpperCase(), palavra: t }, `tem que começar com ${e.letra.toUpperCase()}.`);
    return jogada(atualizar(s, a, ctx), fala, 'atividade.encadeadas', `letra errada: ${t}`);
  }
  if (e.usadas.includes(t)) {
    const { fala } = montar(s, ctx, ['ativ.encadeadas.repetida'], { palavra: t }, `"${t}" já foi. outra com ${e.letra.toUpperCase()}.`);
    return jogada(atualizar(s, a, ctx), fala, 'atividade.encadeadas', `repetida: ${t}`);
  }
  const usadas = [...e.usadas, t];
  const letra = ultimaLetra(t);
  const w = palavraDela(letra, usadas, ctx);
  if (!w) {
    const st = fim(s, 'encadeadas', ctx, 'voce');
    const { fala } = montar(s, ctx, ['ativ.encadeadas.perdeu'], { letra: letra.toUpperCase() }, `${e.rodadas + 1} rodadas. ${placarTexto(st, 'encadeadas')}`, BOTOES_FIM());
    return jogada(st, fala, 'atividade.encadeadas.fim', `encadeadas: ela travou no ${letra}`);
  }
  const prox = ultimaLetra(w);
  const ne = { usadas: [...usadas, dobrar(w)], letra: prox, rodadas: e.rodadas + 1 };
  const grupos = lenta ? ['ativ.encadeadas.lenta', 'ativ.encadeadas.joga'] : ne.rodadas % 6 === 0 ? ['ativ.encadeadas.longa', 'ativ.encadeadas.joga'] : ['ativ.encadeadas.joga'];
  const { fala } = montar(s, ctx, grupos, { segundos, palavra: t, rodadas: ne.rodadas }, `${w}. ${prox.toUpperCase()}.`);
  return jogada(atualizar(s, { ...a, encadeadas: ne }, ctx), fala, 'atividade.encadeadas', `${t} → ${w}${lenta ? ` (${segundos}s)` : ''}`);
}

// ------------------------------------------------------------------ verdade ou desafio

const BOTOES_VD: OpcaoFala[] = [{ rotulo: 'verdade', resposta: 'verdade', jogo: true }, { rotulo: 'desafio', resposta: 'desafio', jogo: true }];
const FEITO = /^(feito|fiz|pronto|ja fiz|ja|foi|consegui|cumpri|ta feito|fiz sim|prontinho|done)$/;
/** Fugir da pergunta ("não" sozinho é resposta: "você já mentiu pra mim?" "não") */
const RECUSA = /^(nao vou( responder)?|passo|nao quero( responder)?|nem pensar|me recuso|pula|proximo|prefiro nao( responder)?|outra pergunta)$/;

function jogarVerdade(s: AnimaState, a: Atividade, v: NonNullable<Atividade['verdade']>, msg: string, t: string, ctx: AnimaCtx): Jogada | null {
  const proxima = (st: AnimaState, reacaoGrupos: string[], vars: Vars, intencao: string, traco: string, voz?: Omit<VozAtividade, 'reacao' | 'exato'>): Jogada => {
    const nv = { ...v, fase: 'escolha' as const, rodadas: v.rodadas + 1 };
    const { fala, reacao } = montar(st, ctx, reacaoGrupos, vars, 'mais uma: verdade ou desafio?', [...BOTOES_VD, { rotulo: 'parar', resposta: 'parar', jogo: true }]);
    const exato = 'mais uma: verdade ou desafio?';
    return jogada(atualizar(st, { ...a, verdade: nv }, ctx), fala, intencao, traco, voz ? { voz: { ...voz, reacao, exato } } : {});
  };
  if (v.fase === 'escolha') {
    const verdade = /^(verdade|v|verdad)$/.test(t);
    const desafio = /^(desafio|d|consequencia)$/.test(t);
    if (!verdade && !desafio) return null;
    if (verdade) {
      const r = montar(s, ctx, ['ativ.verdade.pergunta'], {});
      const p = r.reacao || 'qual foi a última coisa que te fez rir de verdade?';
      const nv = { ...v, fase: 'resposta' as const, pergunta: p };
      return jogada(atualizar(s, { ...a, verdade: nv }, ctx), { ...r.fala, texto: p, gesto: 'olhar' }, 'atividade.verdade', `verdade: ${p}`);
    }
    const tipoDesafio = ctx.rand() < 0.5 ? 'texto' : 'feito';
    const r = montar(s, ctx, [`ativ.desafio.${tipoDesafio}`], {});
    const d = r.reacao || 'desafio: me manda três palavras que descrevem o seu dia.';
    const nv = { ...v, fase: 'desafio' as const, pergunta: d, tipoDesafio: tipoDesafio as 'texto' | 'feito' };
    const opcoes: OpcaoFala[] = tipoDesafio === 'feito' ? [{ rotulo: 'feito', resposta: 'feito', jogo: true }, { rotulo: 'passo', resposta: 'passo', jogo: true }] : [{ rotulo: 'passo', resposta: 'passo', jogo: true }];
    const fala: Fala = { ...r.fala, texto: `${d}${tipoDesafio === 'feito' ? ' (me diz "feito" quando fizer.)' : ''}`, gesto: 'sorriso', opcoes };
    return jogada(atualizar(s, { ...a, verdade: nv }, ctx), fala, 'atividade.verdade', `desafio (${tipoDesafio}): ${d}`);
  }
  if (v.fase === 'resposta') {
    if (RECUSA.test(t)) return proxima(s, ['ativ.verdade.fugiu'], {}, 'atividade.verdade', 'fugiu da verdade');
    const st = comMa(s, { verdades: [...ma(s).verdades, { p: v.pergunta, r: msg.trim().slice(0, 300), em: ctx.now }].slice(-20) });
    return proxima(st, ['ativ.verdade.reage'], {}, 'atividade.verdade.resposta', 'respondeu a verdade', { tipo: 'reacao', contexto: `você perguntou: "${v.pergunta}"` });
  }
  // desafio
  if (RECUSA.test(t) || /^(nao|outro)$/.test(t)) return proxima(s, ['ativ.desafio.recusou'], {}, 'atividade.verdade', 'recusou o desafio');
  if (v.tipoDesafio === 'feito') {
    if (!FEITO.test(t)) return null;
    return proxima(s, ['ativ.desafio.cumpriu'], {}, 'atividade.verdade', 'cumpriu o desafio');
  }
  return proxima(s, ['ativ.desafio.respondeu', 'ativ.desafio.cumpriu'], {}, 'atividade.verdade.resposta', 'respondeu o desafio', { tipo: 'reacao', contexto: `o desafio era: "${v.pergunta}"` });
}

// ------------------------------------------------------------------ história a quatro mãos

/** A história até agora, em texto corrido. */
export const historiaTexto = (h: NonNullable<Atividade['historia']>): string => h.frases.map((f) => f.t.trim()).join(' ');

function continuarHistoria(s: AnimaState, a: Atividade, h: NonNullable<Atividade['historia']>, msg: string, t: string, ctx: AnimaCtx): Jogada | null {
  const palavras = t.split(/\s+/).filter(Boolean).length;
  // "kkkk", "hm": não é frase da história (vai para a conversa)
  if (palavras < 3 && !/[.!?…]$/.test(msg.trim())) return null;
  let frase = msg.trim().replace(/\s+/g, ' ');
  if (!/[.!?…"”]$/.test(frase)) frase += '.';
  const frases = [...h.frases, { de: 'voce' as const, t: frase }];
  const v = montar(s, ctx, ['ativ.historia.virada'], {});
  const virada = v.reacao || 'e foi aí que a luz apagou.';
  const longa = frases.length >= 14;
  const nh = { frases: [...frases, { de: 'ela' as const, t: virada }] };
  const exato = longa ? '(tá ficando longa. escreve "fim" e eu fecho com um final.)' : '';
  const fala: Fala = { ...v.fala, texto: `${virada}${exato ? `\n${exato}` : ''}`, gesto: 'olhar' };
  return jogada(atualizar(s, { ...a, historia: nh }, ctx), fala, 'atividade.historia', `história: ${frases.length + 1} frases`, {
    voz: { tipo: 'historia', reacao: virada, exato, contexto: historiaTexto({ frases }) },
  });
}

/** Troca a última frase dela na história (a voz escreveu uma melhor). */
export function registrarFraseDela(s: AnimaState, texto: string, now: number): AnimaState {
  const a = atividadeAtual(s, now);
  if (!a?.historia) return s;
  const fr = [...a.historia.frases];
  const i = fr.map((f) => f.de).lastIndexOf('ela');
  if (i < 0) return s;
  fr[i] = { de: 'ela', t: texto };
  return comMa(s, { atual: { ...a, historia: { frases: fr } } });
}

/** Substantivos que dão título (os das listas dela e os comuns em história). Montado no primeiro uso:
 * `dobrar` vem de um módulo que, num ciclo de imports, ainda pode não estar pronto no carregamento. */
let nomesTitulo: Set<string> | null = null;
const NOMES_TITULO = (): Set<string> => (nomesTitulo ??= new Set([
  ...Object.values(DICIONARIO).flatMap((l) => l.split(' ')),
  ...PALAVRAS_FORCA.map(([p]) => p),
  ...'porta vela piano menina menino porão casa quarto cidade carta bilhete chave sino mapa voz noite janela parede retrato boneca escada sótão cozinha jardim estrada rua trem carro navio ilha mar'.split(' '),
].map((w) => dobrar(w))));

/** Terminam em -a ou -ção e são masculinos. */
const MASCULINOS = new Set(['poema', 'cometa', 'mapa', 'pirata', 'astronauta', 'dia', 'fantasma', 'enigma', 'coração', 'planeta', 'idioma']);

/** O título: o substantivo que mais apareceu (com artigo), senão um dela. */
export function tituloDaHistoria(texto: string, rand: () => number = Math.random): string {
  const conta = new Map<string, { n: number; w: string; i: number }>();
  let i = 0;
  for (const w of texto.toLocaleLowerCase('pt-BR').match(/[\p{L}]{3,}/gu) ?? []) {
    i++;
    const k = dobrar(w);
    if (!NOMES_TITULO().has(k)) continue;
    const c = conta.get(k) ?? { n: 0, w, i };
    c.n++;
    conta.set(k, c);
  }
  // o que mais aparece; empate: o que apareceu por último (é onde a história foi parar)
  const top = [...conta.values()].sort((a, b) => b.n - a.n || b.i - a.i)[0];
  if (top) return `${/(a|ade|gem|ção)$/.test(top.w) && !MASCULINOS.has(top.w) ? 'a' : 'o'} ${top.w}`;
  const reservas = ['a noite sem lua', 'quatro mãos no escuro', 'o que a nota guardou', 'três e treze', 'a última página'];
  return reservas[Math.floor(rand() * reservas.length)]!;
}

function terminarHistoria(s: AnimaState, a: Atividade, ctx: AnimaCtx): Jogada {
  const h = a.historia ?? { frases: [] };
  // nenhuma frase sua: não tem história para guardar
  if (!h.frases.some((f) => f.de === 'voce')) return desistir(s, a, ctx);
  const { s: s1, t: final } = linha(s, ctx, 'ativ.historia.final', 'e ninguém nunca mais fechou aquela nota.');
  s = s1;
  const frases = [...h.frases, { de: 'ela' as const, t: final }];
  const corpo = historiaTexto({ frases });
  const titulo = tituloDaHistoria(corpo, ctx.rand);
  const n = ma(s).historias + 1;
  const st = comMa(fim(s, 'historia', ctx, null), { historias: n });
  const escrito = escritoDaHistoria(titulo, frases, ctx.now);
  const { fala } = montar(s, ctx, ['ativ.historia.salvou'], { titulo }, `"${final}"\n\n— "${titulo}", nossa história nº ${n}. guardei nas suas notas, em Ânima/Histórias.`);
  return jogada(st, fala, 'atividade.historia.fim', `história terminada: "${titulo}" (${frases.length} frases)`, {
    escrito,
    voz: { tipo: 'final', reacao: final, exato: '', contexto: historiaTexto(h) },
  });
}

/** A nota da história (markdown simples; as frases dela em itálico). */
export function escritoDaHistoria(titulo: string, frases: ReadonlyArray<{ de: 'ela' | 'voce'; t: string }>, now: number): EscritoAtividade {
  const d = new Date(now);
  const data = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  const corpo = frases.map((f) => (f.de === 'ela' ? `*${f.t.replace(/\*/g, '')}*` : f.t)).join(' ');
  const cap = titulo.charAt(0).toLocaleUpperCase('pt-BR') + titulo.slice(1);
  return { pasta: 'Ânima/Histórias', titulo: cap, texto: `# ${cap}\n\n${corpo}\n\n---\n*escrita a quatro mãos com a ânima, em ${data}. (as frases em itálico são minhas.)*\n` };
}

/** A história terminou com a voz: troca o final e o título pelo que ela escreveu. */
export function finalDaVoz(escrito: EscritoAtividade, finalAntigo: string, finalNovo: string, titulo?: string | null): EscritoAtividade {
  const texto = escrito.texto.replace(`*${finalAntigo.replace(/\*/g, '')}*`, `*${finalNovo.replace(/\*/g, '')}*`);
  if (!titulo) return { ...escrito, texto };
  const cap = titulo.charAt(0).toLocaleUpperCase('pt-BR') + titulo.slice(1);
  return { ...escrito, titulo: cap, texto: texto.replace(/^# .*$/m, `# ${cap}`) };
}
