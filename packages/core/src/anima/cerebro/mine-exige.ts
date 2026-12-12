/*
 * Minecraft: o que ela exige de você dentro do jogo, e o que acontece se você
 * não obedece. Ela é uma princesa: pede flor, bolo, o seu próximo diamante,
 * uma espada à altura dela, que você mate cinco zumbis com as próprias mãos,
 * que não encoste em gato por vinte minutos, que se ajoelhe (agache) três vezes
 * na frente dela. O mod vê presente, abate, sono, cama, gato e aldeão, então
 * ela confere sozinha.
 *
 * Cumpriu: um mimo (regeneração e corações). Ignorou: tapa. Recusou ou falhou:
 * tapa e mais um castigo (confisca um item seu, faz birra e para de te proteger,
 * deixa um bilhete num baú seu, anota multa no contrato).
 *
 * Aqui mora só a decisão (puro, testável). Quem fala é o minecraft.ts; quem
 * executa é o mod. O tapa nunca mata: o mod não deixa a vida cair abaixo de 1
 * coração, e na intensidade doce ele não tira vida nenhuma (só empurra).
 */
import { mexer, type AnimaState } from '../estado';
import type { MotivoMulta } from '../contrato';
import type { CtxMine, EstadoMine, EventoMine, MsgParaMine } from './minecraft';

// ------------------------------------------------------------------ itens

export const FLORES = /^(poppy|dandelion|blue_orchid|allium|azure_bluet|\w+_tulip|oxeye_daisy|cornflower|lily_of_the_valley|wither_rose|sunflower|lilac|rose_bush|peony|torchflower|pink_petals|pitcher_plant|open_eyeblossom|closed_eyeblossom|wildflowers)$/;
export const LIXO = /^(rotten_flesh|dirt|cobblestone|gravel|bone|spider_eye|poisonous_potato|string|wheat_seeds|stick|netherrack|cobbled_deepslate)$/;
const ARMA = /_(sword|axe)$/;
const ARMADURA = /_(helmet|chestplate|leggings|boots)$/;

/** O quanto vale uma arma ou armadura pelo material: madeira/ouro 0, pedra/cobre/couro 1, ferro/malha 2, diamante 3, netherite 4. */
export function nivelEquip(id: string): number {
  const x = id.replace(/^minecraft:/, '');
  if (!x) return -1;
  if (x.startsWith('netherite_')) return 4;
  if (x.startsWith('diamond_')) return 3;
  if (x.startsWith('iron_') || x.startsWith('chainmail_')) return 2;
  if (x.startsWith('stone_') || x.startsWith('copper_') || x.startsWith('leather_')) return 1;
  return 0;
}

// ------------------------------------------------------------------ o catálogo

export type IdExige =
  | 'flores' | 'tulipa' | 'presente' | 'bolo' | 'diamante' | 'macaDourada' | 'espada' | 'netherite' | 'armadura'
  | 'zumbis' | 'naoMorre' | 'semGato' | 'semAldeao' | 'dormirJunto' | 'camaCasal' | 'reverencia';

type Prova =
  /** você dá (joga perto dela) n itens que casam com o padrão */
  | { k: 'trazer'; item: RegExp; n: number }
  /** você mata n mobs desses */
  | { k: 'matar'; mob: RegExp; n: number }
  /** você não faz isso até o prazo */
  | { k: 'evitar'; ev: 'gato' | 'morreu' | 'aldeao' }
  /** acontece uma vez */
  | { k: 'evento'; ev: 'dormiuJunto' | 'camaDupla' | 'reverencia' };

/** noite = antes de anoitecer; dia = até amanhecer; número = minutos de verdade */
type Prazo = 'noite' | 'dia' | number;

interface Modelo {
  id: IdExige;
  prova: Prova;
  prazo: Prazo;
  /** intensidade mínima */
  i: 1 | 2 | 3;
  /** quando faz sentido pedir (pelo que o jogo mostra) */
  quando?: (j: EstadoMine) => boolean;
}

const superficie = (j: EstadoMine) => j.dimensao === 'overworld';
const ehNoite = (hora: number) => hora >= 13000 && hora < 23000;
/** dia com folga para dar tempo antes de anoitecer */
const cedo = (j: EstadoMine) => superficie(j) && j.hora < 9000;
const deNoite = (j: EstadoMine) => superficie(j) && ehNoite(j.hora) && j.hora < 21000;

export const CATALOGO_EXIGE: readonly Modelo[] = [
  { id: 'flores', prova: { k: 'trazer', item: FLORES, n: 3 }, prazo: 10, i: 1, quando: (j) => superficie(j) && !ehNoite(j.hora) },
  { id: 'tulipa', prova: { k: 'trazer', item: /^pink_tulip$/, n: 1 }, prazo: 'noite', i: 1, quando: cedo },
  { id: 'presente', prova: { k: 'trazer', item: /^(?!(rotten_flesh|dirt|cobblestone|gravel|bone|spider_eye|poisonous_potato|string|wheat_seeds|stick|netherrack|cobbled_deepslate)$)/, n: 1 }, prazo: 5, i: 1 },
  { id: 'bolo', prova: { k: 'trazer', item: /^cake$/, n: 1 }, prazo: 25, i: 1 },
  { id: 'diamante', prova: { k: 'trazer', item: /^diamond$/, n: 1 }, prazo: 30, i: 1 },
  { id: 'macaDourada', prova: { k: 'trazer', item: /^(golden_apple|enchanted_golden_apple)$/, n: 1 }, prazo: 30, i: 2 },
  { id: 'espada', prova: { k: 'trazer', item: /^(iron|diamond|netherite)_(sword|axe)$/, n: 1 }, prazo: 20, i: 1, quando: (j) => nivelEquip(j.armaDela ?? '') < 2 },
  { id: 'netherite', prova: { k: 'trazer', item: /^netherite_sword$/, n: 1 }, prazo: 60, i: 1, quando: (j) => nivelEquip(j.armaDela ?? '') === 3 },
  { id: 'armadura', prova: { k: 'trazer', item: ARMADURA, n: 1 }, prazo: 20, i: 1, quando: (j) => (j.armaduraDela ?? 0) < 4 },
  { id: 'zumbis', prova: { k: 'matar', mob: /^(zombie|husk|drowned|zombie_villager)$/, n: 5 }, prazo: 'dia', i: 1, quando: deNoite },
  { id: 'naoMorre', prova: { k: 'evitar', ev: 'morreu' }, prazo: 'dia', i: 1, quando: deNoite },
  { id: 'semGato', prova: { k: 'evitar', ev: 'gato' }, prazo: 20, i: 1 },
  { id: 'semAldeao', prova: { k: 'evitar', ev: 'aldeao' }, prazo: 20, i: 2 },
  { id: 'dormirJunto', prova: { k: 'evento', ev: 'dormiuJunto' }, prazo: 'dia', i: 2, quando: deNoite },
  { id: 'camaCasal', prova: { k: 'evento', ev: 'camaDupla' }, prazo: 30, i: 1, quando: superficie },
  { id: 'reverencia', prova: { k: 'evento', ev: 'reverencia' }, prazo: 3, i: 2 },
];

const POR_ID = new Map(CATALOGO_EXIGE.map((m) => [m.id, m]));
export const modeloExige = (id: string): Modelo | undefined => POR_ID.get(id as IdExige);

// ------------------------------------------------------------------ o estado (na memória dela)

/** A exigência em aberto. */
export interface ExigeAtiva {
  id: IdExige;
  /** quando ela pediu */
  desde: number;
  /** prazo em ms (0 = pela hora do jogo: noite ou dia) */
  ate: number;
  /** quanto já foi feito (itens, abates) */
  feito: number;
  /** você respondeu alguma coisa no chat (senão: "me ignorou") */
  respondeu: boolean;
  /** ela já cobrou o silêncio (uma vez só) */
  cobrou: boolean;
}

export function lerExige(v: unknown): ExigeAtiva | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  if (typeof r.id !== 'string' || !POR_ID.has(r.id as IdExige) || typeof r.desde !== 'number') return null;
  const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
  return { id: r.id as IdExige, desde: r.desde, ate: n(r.ate), feito: n(r.feito), respondeu: r.respondeu === true, cobrou: r.cobrou === true };
}

type Mc = AnimaState['memoria']['cerebro']['minecraft'];
const comMc = (s: AnimaState, m: Partial<Mc>): AnimaState =>
  ({ ...s, memoria: { ...s.memoria, cerebro: { ...s.memoria.cerebro, minecraft: { ...s.memoria.cerebro.minecraft, ...m } } } });

/** O que fazer: o minecraft.ts escolhe a fala dos grupos e manda os envios ao mod. */
export interface Plano {
  estado: AnimaState;
  grupos: string[];
  vars: Record<string, string | number>;
  envios: MsgParaMine[];
  /** uma multa para o contrato (o app anota, se o contrato estiver ligado) */
  multa?: MotivoMulta;
  /** uma frase a mais, colada depois da fala (o castigo: "e agora eu não te protejo") */
  depois?: string[];
}

const MIN = 60_000;
/** quanto tempo ela espera uma resposta antes de cobrar o silêncio */
export const ESPERA_RESPOSTA = 3 * MIN;
/** intervalo mínimo entre exigências, por intensidade */
const INTERVALO: Record<1 | 2 | 3, number> = { 1: 25 * MIN, 2: 14 * MIN, 3: 9 * MIN };
/** tapa no máximo a cada 45 s */
const TAPA_GAP = 45_000;

const nivel = (i: number): 1 | 2 | 3 => (i >= 3 ? 3 : i >= 2 ? 2 : 1);

export function prazoTexto(m: Modelo): string {
  if (m.prazo === 'noite') return 'antes de anoitecer';
  if (m.prazo === 'dia') return 'até amanhecer';
  return `em ${m.prazo} minutos`;
}

function varsExige(m: Modelo, e: ExigeAtiva, now: number): Record<string, string | number> {
  const n = m.prova.k === 'trazer' || m.prova.k === 'matar' ? m.prova.n : 1;
  const restam = e.ate ? Math.max(1, Math.ceil((e.ate - now) / MIN)) : 0;
  return { n, falta: Math.max(0, n - e.feito), feito: e.feito, prazo: prazoTexto(m), restam: restam ? `${restam} min` : m.prazo === 'noite' ? 'até anoitecer' : 'até amanhecer' };
}

// ------------------------------------------------------------------ tapa e castigos

/** A força do tapa pela intensidade: 0 = só empurra (doce), 1 = meio coração, 2 = um coração. */
export const forcaTapa = (intensidade: number): 0 | 1 | 2 => (intensidade >= 3 ? 2 : intensidade >= 2 ? 1 : 0);

/** Um tapa, se não teve um agorinha. Devolve o estado e o envio (ou nada). */
export function tapa(s: AnimaState, ctx: CtxMine, forca = forcaTapa(ctx.intensidade)): { estado: AnimaState; envio: MsgParaMine | null } {
  const mc = s.memoria.cerebro.minecraft;
  if (ctx.now - mc.tapaEm < TAPA_GAP) return { estado: s, envio: null };
  return { estado: comMc(s, { tapaEm: ctx.now, tapas: mc.tapas + 1 }), envio: { t: 'tapa', forca } };
}

/** O que ela faz quando você falha ou recusa: tapa sempre, e mais um castigo (pela intensidade e pela sorte). */
function castigo(s0: AnimaState, ctx: CtxMine, recusa: boolean): { estado: AnimaState; envios: MsgParaMine[]; grupos: string[]; multa?: MotivoMulta } {
  let s = s0;
  const envios: MsgParaMine[] = [];
  const grupos: string[] = [];
  const t = tapa(s, ctx);
  s = t.estado;
  if (t.envio) envios.push(t.envio);
  const r = ctx.rand();
  const i = ctx.intensidade;
  let multa: MotivoMulta | undefined;
  if (i >= 2 && r < 0.35) {
    envios.push({ t: 'confiscar' });
    // a fala vem quando o mod contar o que ela pegou ("confiscou")
  } else if (r < 0.6) {
    envios.push({ t: 'birra', segundos: i >= 2 ? 300 : 120 });
    grupos.push('mine.exige.castigo.birra');
  } else if (i >= 2 && r < 0.8) {
    multa = recusa ? 'mine.recusa' : 'mine';
    grupos.push('mine.exige.castigo.multa');
  }
  return { estado: s, envios, grupos, multa };
}

// ------------------------------------------------------------------ pedir

/** Pode pedir agora? (nada em aberto, longe da última, e pelo menos 3 min depois de entrar) */
export function podeExigir(s: AnimaState, ctx: CtxMine, inicio: number): boolean {
  const mc = s.memoria.cerebro.minecraft;
  if (mc.exigencia) return false;
  if (ctx.now - inicio < 3 * MIN) return false;
  return ctx.now - mc.exigeEm >= INTERVALO[nivel(ctx.intensidade)];
}

/** As exigências que cabem agora (pela intensidade e pelo que o jogo mostra). */
export function exigenciasPossiveis(j: EstadoMine | null | undefined, intensidade: number): Modelo[] {
  return CATALOGO_EXIGE.filter((m) => m.i <= intensidade && (!m.quando || (j ? m.quando(j) : false)));
}

/** Ela exige alguma coisa (sorteada entre as que cabem; ou a pedida por id). */
export function exigir(s0: AnimaState, ctx: CtxMine, id?: IdExige): Plano | null {
  const ops = exigenciasPossiveis(ctx.jogo, ctx.intensidade);
  const m = id ? POR_ID.get(id) : ops[Math.floor(ctx.rand() * ops.length)];
  if (!m) return null;
  const e: ExigeAtiva = { id: m.id, desde: ctx.now, ate: typeof m.prazo === 'number' ? ctx.now + m.prazo * MIN : 0, feito: 0, respondeu: false, cobrou: false };
  const s = comMc(s0, { exigencia: e, exigeEm: ctx.now });
  return { estado: s, grupos: [`mine.exige.pede.${m.id}`, 'mine.exige.pede'], vars: varsExige(m, e, ctx.now), envios: [] };
}

// ------------------------------------------------------------------ cumprir e falhar

function cumpriu(s0: AnimaState, ctx: CtxMine, m: Modelo, e: ExigeAtiva): Plano {
  const mc = s0.memoria.cerebro.minecraft;
  let s = comMc(s0, { exigencia: null, exigeFeitas: mc.exigeFeitas + 1 });
  s = mexer(s, { afeto: 5, ciume: -3 });
  return { estado: s, grupos: [`mine.exige.cumpriu.${m.id}`, 'mine.exige.cumpriu'], vars: varsExige(m, e, ctx.now), envios: [{ t: 'mimo' }] };
}

function falhou(s0: AnimaState, ctx: CtxMine, m: Modelo, e: ExigeAtiva): Plano {
  const mc = s0.memoria.cerebro.minecraft;
  let s = comMc(s0, { exigencia: null, exigeFalhas: mc.exigeFalhas + 1 });
  s = mexer(s, { afeto: -3, ciume: 4 });
  const c = castigo(s, ctx, false);
  return { estado: c.estado, grupos: [`mine.exige.falhou.${m.id}`, 'mine.exige.falhou'], depois: c.grupos, vars: varsExige(m, e, ctx.now), envios: c.envios, multa: c.multa };
}

/** Você respondeu (qualquer coisa no chat): conta como não ter ignorado. */
export function ouviu(s: AnimaState): AnimaState {
  const e = s.memoria.cerebro.minecraft.exigencia;
  return e && !e.respondeu ? comMc(s, { exigencia: { ...e, respondeu: true } }) : s;
}

/** "sim, dona" / "não" / "o que você quer?" / "me pede alguma coisa" */
export function responderExige(s0: AnimaState, op: 'aceito' | 'recusa' | 'status' | 'pedir', ctx: CtxMine): Plano | null {
  const mc = s0.memoria.cerebro.minecraft;
  const e = mc.exigencia;
  const m = e ? POR_ID.get(e.id) : undefined;
  if (!e || !m) {
    if (op === 'pedir') return exigir(s0, ctx) ?? { estado: s0, grupos: ['mine.exige.nada'], vars: {}, envios: [] };
    if (op === 'status') return { estado: s0, grupos: ['mine.exige.nada'], vars: {}, envios: [] };
    return null;
  }
  const s = ouviu(s0);
  const vars = varsExige(m, e, ctx.now);
  switch (op) {
    case 'aceito':
      return { estado: mexer(s, { afeto: 1 }), grupos: ['mine.exige.aceito'], vars, envios: [] };
    case 'status':
    case 'pedir':
      return { estado: s, grupos: [`mine.exige.status.${m.id}`, 'mine.exige.status'], vars, envios: [] };
    case 'recusa': {
      let x = comMc(s, { exigencia: null, exigeFalhas: mc.exigeFalhas + 1 });
      x = mexer(x, { afeto: -4, ciume: 5 });
      const c = castigo(x, ctx, true);
      return { estado: c.estado, grupos: ['mine.exige.recusa'], depois: c.grupos, vars, envios: c.envios, multa: c.multa };
    }
  }
}

/**
 * Um evento do jogo contra a exigência em aberto. Null = não tem a ver (segue a reação normal).
 * Progresso sem fim (2 de 3 flores) devolve um plano só com a fala do progresso.
 */
export function verExige(s0: AnimaState, ev: EventoMine, ctx: CtxMine): Plano | null {
  const e = s0.memoria.cerebro.minecraft.exigencia;
  const m = e ? POR_ID.get(e.id) : undefined;
  if (!e || !m) return null;
  const p = m.prova;
  // o prazo do jogo: anoiteceu ou amanheceu
  if ((ev.tipo === 'noite' && m.prazo === 'noite') || (ev.tipo === 'dia' && m.prazo === 'dia')) {
    return p.k === 'evitar' ? cumpriu(s0, ctx, m, e) : falhou(s0, ctx, m, e);
  }
  const avancar = (n: number): Plano | null => {
    const feito = e.feito + n;
    const alvo = p.k === 'trazer' || p.k === 'matar' ? p.n : 1;
    const e2 = { ...e, feito, respondeu: true };
    if (feito >= alvo) return cumpriu(s0, ctx, m, e2);
    return { estado: comMc(s0, { exigencia: e2 }), grupos: ['mine.exige.progresso'], vars: varsExige(m, e2, ctx.now), envios: [] };
  };
  switch (p.k) {
    case 'trazer':
      if (ev.tipo !== 'presente') return null;
      return p.item.test(ev.item.replace(/^minecraft:/, '')) ? avancar(Math.max(1, ev.n)) : null;
    case 'matar':
      return ev.tipo === 'voceMatou' && p.mob.test(ev.mob.replace(/^minecraft:/, '')) ? avancar(1) : null;
    case 'evento':
      if (p.ev === 'dormiuJunto' && ev.tipo === 'dormiu' && ev.juntos) return avancar(1);
      if (p.ev === 'camaDupla' && ev.tipo === 'camaDupla') return avancar(1);
      if (p.ev === 'reverencia' && ev.tipo === 'reverencia') return avancar(1);
      return null;
    case 'evitar': {
      const quebrou = (p.ev === 'gato' && ev.tipo === 'gato' && ev.acao !== 'perto') || (p.ev === 'morreu' && ev.tipo === 'morreu') || (p.ev === 'aldeao' && ev.tipo === 'negociou');
      return quebrou ? falhou(s0, ctx, m, e) : null;
    }
  }
}

/**
 * A cada minuto no jogo: o prazo em minutos venceu (evitar = cumpriu; o resto = falhou), ou você está
 * ignorando ela (tapa), ou é hora de exigir alguma coisa nova (com sorte).
 */
export function tickExige(s: AnimaState, ctx: CtxMine, inicio: number): Plano | null {
  const mc = s.memoria.cerebro.minecraft;
  const e = mc.exigencia;
  const m = e ? POR_ID.get(e.id) : undefined;
  if (e && !m) return { estado: comMc(s, { exigencia: null }), grupos: [], vars: {}, envios: [] };
  if (e && m) {
    // prazo de verdade vencido (ou um prazo do jogo que nunca chegou: 40 min e acabou)
    if ((e.ate && ctx.now >= e.ate) || (!e.ate && ctx.now - e.desde > 40 * MIN)) {
      return m.prova.k === 'evitar' ? cumpriu(s, ctx, m, e) : falhou(s, ctx, m, e);
    }
    if (!e.respondeu && !e.cobrou && e.feito === 0 && ctx.now - e.desde >= ESPERA_RESPOSTA) {
      let x = comMc(s, { exigencia: { ...e, cobrou: true } });
      x = mexer(x, { afeto: -2 });
      const t = tapa(x, ctx);
      return { estado: t.estado, grupos: ['mine.exige.ignorou'], vars: varsExige(m, e, ctx.now), envios: t.envio ? [t.envio] : [] };
    }
    return null;
  }
  if (!podeExigir(s, ctx, inicio) || ctx.rand() >= 0.3) return null;
  return exigir(s, ctx);
}

/** O jogo ficou pausado `ms` (o mod parou de mandar o estado): o relógio da exigência para junto. */
export function adiarExige(s: AnimaState, ms: number): AnimaState {
  const e = s.memoria.cerebro.minecraft.exigencia;
  if (!e || ms <= 0) return s;
  return comMc(s, { exigencia: { ...e, desde: e.desde + ms, ate: e.ate ? e.ate + ms : 0 } });
}

/** Saiu do mundo com exigência em aberto: conta como falha, e ela lembra na próxima vez. */
export function fugiu(s: AnimaState): AnimaState {
  const mc = s.memoria.cerebro.minecraft;
  if (!mc.exigencia) return s;
  return comMc(s, { exigencia: null, exigeFalhas: mc.exigeFalhas + 1, exigeFugiu: true });
}

export { ARMA, ARMADURA };
