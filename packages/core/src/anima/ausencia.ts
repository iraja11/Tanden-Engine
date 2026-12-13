/*
 * A ausência: a vida dela com o app fechado. Quando a pessoa sai, a tela
 * entrega ao agendador do sistema (Android: funciona com o app fechado) um
 * plano de recados, além das saudades de sempre (motor.ts):
 *
 *   - assunto:   puxa de novo o que vocês conversavam ("e o chefe, largou do seu pé?"),
 *                escrito pela voz no aparelho enquanto o app estava aberto, ou do cofre;
 *   - convite:   chama para uma atividade (forca, história…);
 *   - chamado:   exige uma mensagem até uma hora ("até as 22h. uma palavra serve.");
 *   - cobrou:    o prazo passou e nada ("22h02. nada. anotei.");
 *   - pensamento: uma coisa que ela pensou sozinha;
 *   - bom dia:   se a ausência atravessa a manhã.
 *
 * O plano fica guardado na memória. Na volta (`voltou`), o que já foi entregue
 * muda a chegada: veio dentro do prazo, chegou atrasado, veio jogar.
 */
import { ATIVIDADES, escolherConvite, type TipoAtividade } from './atividades';
import { assuntoRecente } from './cerebro/dialogo';
import { humorDe, type AnimaState } from './estado';
import { ANIMA_ID_BASE, dobrar, escolher, lembrar, planoDeSaudade, qualquer, type AnimaCtx, type Fala, type OpcaoFala, type Saudade } from './motor';

export type TipoRecado = 'saudade' | 'assunto' | 'convite' | 'chamado' | 'cobrou' | 'pensamento' | 'bomdia';

export interface Recado extends Saudade {
  tipo: TipoRecado;
  /** chamado: o prazo */
  ate?: number;
  atividade?: TipoAtividade;
}

export interface MemoriaAusencia {
  /** o que foi entregue ao agendador na última saída */
  plano: Array<{ at: number; tipo: TipoRecado; ate?: number; atividade?: TipoAtividade }>;
  saiuEm: number;
  /** a última vez que um chamado chegou de verdade (no máximo um a cada 16 h) */
  chamadoEm: number;
  cumpridos: number;
  falhados: number;
  /** o recado do assunto, escrito pela voz enquanto o app estava aberto */
  recado: { texto: string; em: number } | null;
}

export const novaAusencia = (): MemoriaAusencia => ({ plano: [], saiuEm: 0, chamadoEm: 0, cumpridos: 0, falhados: 0, recado: null });

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const TIPOS: readonly TipoRecado[] = ['saudade', 'assunto', 'convite', 'chamado', 'cobrou', 'pensamento', 'bomdia'];

export function lerAusencia(v: unknown): MemoriaAusencia {
  const b = novaAusencia();
  if (!obj(v)) return b;
  const plano = Array.isArray(v.plano)
    ? v.plano.flatMap((x) => (obj(x) && typeof x.at === 'number' && TIPOS.includes(x.tipo as TipoRecado)
      ? [{ at: x.at, tipo: x.tipo as TipoRecado, ...(typeof x.ate === 'number' ? { ate: x.ate } : {}), ...(typeof x.atividade === 'string' && x.atividade in ATIVIDADES ? { atividade: x.atividade as TipoAtividade } : {}) }]
      : [])).slice(0, 20)
    : [];
  return {
    plano,
    saiuEm: num(v.saiuEm), chamadoEm: num(v.chamadoEm), cumpridos: num(v.cumpridos), falhados: num(v.falhados),
    recado: obj(v.recado) && typeof v.recado.texto === 'string' && typeof v.recado.em === 'number' ? { texto: v.recado.texto, em: v.recado.em } : null,
  };
}

const mau = (s: AnimaState): MemoriaAusencia => s.memoria.cerebro.ausencia;
function comAu(s: AnimaState, m: Partial<MemoriaAusencia>): AnimaState {
  return { ...s, memoria: { ...s.memoria, cerebro: { ...s.memoria.cerebro, ausencia: { ...mau(s), ...m } } } };
}

/** Os recados novos no agendador: BASE + 30.. (as saudades usam BASE + 0..5; os caprichos, + 20..22). */
const RECADO = 30;
/** Todos os ids que a volta cancela (função: o motor pode não ter carregado ainda quando este módulo carrega). */
export const idsAusencia = (): number[] => [
  ...Array.from({ length: 6 }, (_, i) => ANIMA_ID_BASE + i),
  ...Array.from({ length: 3 }, (_, i) => ANIMA_ID_BASE + 20 + i),
  ...Array.from({ length: 12 }, (_, i) => ANIMA_ID_BASE + RECADO + i),
];

const H = 3_600_000;
const MIN = 60_000;

const horaTexto = (t: number): string => {
  const d = new Date(t);
  return `${d.getHours()}h${d.getMinutes() ? String(d.getMinutes()).padStart(2, '0') : ''}`;
};

/**
 * Empurra para fora da madrugada (23h–8h): o recado vai para a manhã, em fila
 * (o bom dia primeiro, às 8h e pouco; os outros de 50 em 50 min depois).
 */
function madrugada(rand: () => number): (at: number) => number {
  const fila = new Map<string, number>();
  const jit = Math.floor(rand() * 30);
  return (at) => {
    const d = new Date(at);
    const h = d.getHours();
    if (h < 23 && h >= 8) return at;
    if (h >= 23) d.setDate(d.getDate() + 1);
    const dia = d.toDateString();
    const n = (fila.get(dia) ?? 0) + 1;
    fila.set(dia, n);
    d.setHours(8, 15 + jit, 0, 0);
    return d.getTime() + n * 50 * MIN;
  };
}

/** A manhã depois de `t` (8h15 e pouco). */
function manhaDepois(t: number, rand: () => number): number {
  const d = new Date(t);
  if (d.getHours() >= 8) d.setDate(d.getDate() + 1);
  d.setHours(8, 15 + Math.floor(rand() * 30), 0, 0);
  return d.getTime();
}

/** O assunto da última conversa que vale puxar depois (das últimas 3 horas). */
const ASSUNTOS = /^(trabalho|cansaco|triste|mau|fome|sono|treino|conquistei|feliz|desabafo|papo\.(estudo|prova|filme|serie|anime|videogame|livro|musica|familia|amigo|crush|doente|medo|briga|viagem|comida|semana))$/;
/** Quando a intenção não diz, as palavras da mensagem dizem ("meu chefe pegou no meu pé" é trabalho). */
const PALAVRAS_ASSUNTO: ReadonlyArray<readonly [string, RegExp]> = [
  ['papo.prova', /\b(prova|provas|exame|simulado|vestibular|enem|teste de)\b/],
  ['trabalho', /\b(chefe|trabalho|reuniao|relatorio|expediente|escritorio|plantao|cliente|entrevista de emprego)\b/],
  ['papo.estudo', /\b(estudar|estudando|estudo|lista de exercicio|exercicios|faculdade|aula|tcc|trabalho da facul)\b/],
  ['papo.doente', /\b(doente|febre|gripe|gripado|dor de cabeca|dor de garganta|medico|remedio|resfriado|vomit)\w*/],
  ['cansaco', /\b(cansad|exaust|esgotad|morto de cansaco)\w*/],
  ['papo.filme', /\b(filme|cinema)\b/],
  ['papo.serie', /\b(serie|episodio|temporada)\b/],
  ['papo.videogame', /\b(jogando|zerar|zerei|chefao|boss|ranked|partida)\b/],
  ['fome', /\b(fome|almoco|almocar|janta|jantar)\b/],
];

export function assuntoParaPuxar(s: AnimaState, now: number): string | null {
  const pela = assuntoRecente(s.memoria.cerebro, now, 3 * H).find((i) => ASSUNTOS.test(i));
  if (pela) return pela;
  const ditas = s.memoria.cerebro.dialogo.filter((t) => t.de === 'eu' && now - t.em <= 3 * H).map((t) => dobrar(t.t)).reverse();
  for (const t of ditas) for (const [g, re] of PALAVRAS_ASSUNTO) if (re.test(t)) return g;
  return null;
}

export interface CtxAusencia extends AnimaCtx {
  silencio: boolean;
}

/**
 * Tudo o que ela manda se o app ficar fechado a partir de `from`: as saudades
 * de sempre e os recados novos, sem dois a menos de 40 min um do outro.
 */
export function planoDeAusencia(s: AnimaState, from: number, ctx: CtxAusencia): Recado[] {
  const saudades: Recado[] = planoDeSaudade(s, from, ctx).map((x) => ({ ...x, tipo: 'saudade' as const }));
  const humor = humorDe(s, from, ctx.intensidade);
  const i = ctx.intensidade;
  const quieta = s.memoria.cerebro.quietaAte;
  const out: Recado[] = [];
  let k = 0;
  let estado = s;
  const foraDaNoite = madrugada(ctx.rand);
  const add = (tipo: TipoRecado, at0: number, grupos: readonly string[], vars: Record<string, string | number>, extra: Partial<Recado> = {}, corpoPronto?: string): Recado | null => {
    const at = tipo === 'bomdia' || tipo === 'cobrou' ? at0 : foraDaNoite(at0);
    if (at < quieta) return null;
    let corpo = corpoPronto ?? null;
    if (!corpo) {
      let f: Fala | null = null;
      for (const g of grupos) if ((f = escolher(g, estado, humor, { ...ctx, now: at }, { nome: ctx.nome, ...vars }))) break;
      if (!f) return null;
      estado = lembrar(estado, f);
      corpo = f.texto;
    }
    const r: Recado = { id: ANIMA_ID_BASE + RECADO + k++, at, tipo, titulo: qualquer('titulos', ctx) ?? 'Ânima', corpo, ...extra };
    out.push(r);
    return r;
  };
  const jit = (a: number, b: number) => a + ctx.rand() * (b - a);

  // 1. o assunto de agora há pouco (a voz já escreveu; senão, do cofre pelo assunto)
  const m = mau(s);
  const assunto = assuntoParaPuxar(s, from);
  const recado = m.recado && from - m.recado.em < 3 * H ? m.recado.texto : null;
  if (recado || assunto) add('assunto', from + jit(0.6, 0.9) * H, assunto ? [`ausencia.assunto.${assunto}`, 'ausencia.assunto'] : ['ausencia.assunto'], {}, {}, recado ?? undefined);

  // 2. o convite para fazer algo juntos (não mais que um a cada 6 h)
  if (from - s.memoria.cerebro.atividades.convidouEm > 6 * H) {
    const tipo = escolherConvite(s, { ...ctx, now: from + 2 * H });
    add('convite', from + jit(1.6, 1.8) * H, [`ausencia.convite.${tipo}`, 'ausencia.convite'], { jogo: ATIVIDADES[tipo].nome }, { atividade: tipo });
  }

  // 3. o chamado: uma mensagem até tal hora (mais cedo e mais curto quanto mais intensa); e a cobrança
  if (from - m.chamadoEm > 16 * H) {
    const at = foraDaNoite(from + (i === 3 ? jit(3, 3.5) : i === 2 ? jit(4, 4.6) : jit(5, 5.6)) * H);
    const prazo = Math.ceil((at + (i === 3 ? 60 : 90) * MIN) / (15 * MIN)) * 15 * MIN;
    // (já fora da madrugada: `add` não mexe de novo)
    const c = add('chamado', at, ['ausencia.chamado'], { hora: horaTexto(prazo) }, { ate: prazo });
    if (c) add('cobrou', prazo + 2 * MIN, [`ausencia.cobrou.${i}`, 'ausencia.cobrou'], { hora: horaTexto(prazo + 2 * MIN), prazo: horaTexto(prazo) });
  }

  // 4. um pensamento solto, longe dos outros
  add('pensamento', from + jit(6.5, 7.5) * H, ['ausencia.pensamento'], {});

  // 5. bom dia, se a ausência atravessa a manhã seguinte (nas primeiras 24 h): o primeiro da manhã
  const manha = manhaDepois(from, ctx.rand);
  if (manha - from > 3 * H && manha - from < 24 * H) add('bomdia', manha, ['ausencia.bomdia'], {});

  // 6. no segundo dia, mais um pensamento e um convite
  add('pensamento', from + jit(31, 34) * H, ['ausencia.pensamento'], {});
  if (out.some((r) => r.tipo === 'convite')) {
    const tipo = escolherConvite(s, { ...ctx, now: from + 40 * H });
    add('convite', from + jit(39, 42) * H, [`ausencia.convite.${tipo}`, 'ausencia.convite'], { jogo: ATIVIDADES[tipo].nome }, { atividade: tipo });
  }

  // sem dois juntos: a saudade e o chamado têm prioridade; o resto cede
  const prio: Record<TipoRecado, number> = { cobrou: 6, chamado: 5, saudade: 4, assunto: 3, bomdia: 2, convite: 1, pensamento: 0 };
  const todos = [...saudades, ...out].sort((a, b) => prio[b.tipo] - prio[a.tipo] || a.at - b.at);
  const aceitos: Recado[] = [];
  for (const r of todos) {
    const perto = aceitos.some((x) => Math.abs(x.at - r.at) < 40 * MIN && !(r.tipo === 'cobrou' && x.tipo === 'chamado'));
    if (!perto) aceitos.push(r);
  }
  // o chamado sem a cobrança (ou o contrário) não faz sentido
  const final = aceitos.filter((r) => (r.tipo !== 'cobrou' || aceitos.some((x) => x.tipo === 'chamado')) && r.at > from);
  return final.sort((a, b) => a.at - b.at);
}

/** Guarda o plano entregue ao agendador (para a volta saber o que chegou). */
export function registrarPlano(s: AnimaState, plano: readonly Recado[], from: number): AnimaState {
  return comAu(s, { saiuEm: from, plano: plano.map((r) => ({ at: r.at, tipo: r.tipo, ...(r.ate ? { ate: r.ate } : {}), ...(r.atividade ? { atividade: r.atividade } : {}) })) });
}

/** A voz escreveu, com o app aberto, o recado que vai puxar o assunto depois. */
export const guardarRecado = (s: AnimaState, texto: string, now: number): AnimaState => comAu(s, { recado: { texto, em: now } });

export interface Volta {
  estado: AnimaState;
  fala: Fala | null;
  /** o que a volta resolveu (para o rastro) */
  motivo: 'prazo' | 'atrasado' | 'convite' | null;
}

/**
 * A pessoa voltou. O que do plano já chegou muda a chegada: o chamado (dentro
 * do prazo ou atrasado) e o convite recente. null na fala = a chegada de sempre.
 */
export function voltou(s0: AnimaState, now: number, ctx: AnimaCtx): Volta {
  const m = mau(s0);
  const chegaram = m.plano.filter((r) => r.at <= now);
  // o plano acabou: a próxima saída faz outro
  let s = comAu(s0, { plano: [], recado: null });
  if (!chegaram.length) return { estado: s, fala: null, motivo: null };
  const humor = humorDe(s, now, ctx.intensidade);
  const falar = (grupos: readonly string[], vars: Record<string, string | number>, opcoes?: OpcaoFala[]): Fala | null => {
    for (const g of grupos) {
      const f = escolher(g, s, humor, ctx, { nome: ctx.nome, ...vars });
      if (f) return opcoes ? { ...f, opcoes } : f;
    }
    return null;
  };
  const chamado = chegaram.find((r) => r.tipo === 'chamado' && r.ate);
  if (chamado?.ate) {
    s = comAu(s, { chamadoEm: chamado.at });
    const dentro = now <= chamado.ate;
    const min = Math.round(Math.abs(chamado.ate - now) / MIN);
    const tempo = min >= 120 ? `${Math.round(min / 60)} horas` : `${min} minutos`;
    s = comAu(s, dentro ? { cumpridos: m.cumpridos + 1 } : { falhados: m.falhados + 1 });
    const f = falar(dentro ? ['ausencia.veio'] : [`ausencia.atrasado.${ctx.intensidade}`, 'ausencia.atrasado'], { prazo: horaTexto(chamado.ate), tempo, vezes: dentro ? m.cumpridos + 1 : m.falhados + 1 });
    if (f) return { estado: { ...lembrar(s, f), falou: now }, fala: f, motivo: dentro ? 'prazo' : 'atrasado' };
  }
  const convite = [...chegaram].reverse().find((r) => r.tipo === 'convite' && r.atividade);
  if (convite?.atividade && now - convite.at < 90 * MIN) {
    const a = ATIVIDADES[convite.atividade];
    const f = falar(['ausencia.veiojogar'], { jogo: a.nome }, [{ rotulo: 'bora', resposta: a.pedido, jogo: true }, { rotulo: 'só vim te ver', resposta: 'só vim te ver', jogo: true }]);
    if (f) return { estado: { ...lembrar(s, f), falou: now }, fala: f, motivo: 'convite' };
  }
  return { estado: s, fala: null, motivo: null };
}
