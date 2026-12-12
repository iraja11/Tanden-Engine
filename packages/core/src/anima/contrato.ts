/*
 * O contrato: tudo o que você deve à Ânima. Fica numa nota (lista de tarefas em
 * markdown), então sincroniza entre o computador e o celular e dá para ler e
 * editar à mão:
 *
 *   - [ ] 20 flexões · jogou online de madrugada · 2026-12-11 02:10
 *   - [x] 2 copos d'água · ignorou a água · 2026-12-10 15:00 · pago 2026-12-10 16:20
 *
 * As dívidas nascem de multas (`multa`): jogo na hora errada, outra IA, água
 * ignorada, sumiço, fuga da trava, castigo pedido. Na intensidade doce ela só
 * cobra o que você mesmo pediu. Pagam-se na sessão de tributo (exercício, água,
 * frase de joelhos, massagem nos pés dela) ou fora dela (beber água, timer de
 * estudo).
 */

export type TipoTributo = 'flexoes' | 'agachamentos' | 'abdominais' | 'prancha' | 'agua' | 'estudo' | 'joelhos' | 'pes';

/** Como cada tributo se paga na sessão. */
export type ModoTributo = 'reps' | 'segurar' | 'frase' | 'agua' | 'estudo';

export interface InfoTributo {
  modo: ModoTributo;
  /** "20 flexões", "1 copo d'água" */
  texto: (n: number) => string;
  /** intervalo mínimo entre duas repetições (ms) ou quanto vale cada unidade de "segurar" (ms) */
  ms: number;
  /** o máximo em aberto: passou disso, ela não acumula mais */
  teto: number;
  /** palavra que identifica o tipo na nota */
  chave: RegExp;
}

const pl = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export const TRIBUTOS: Record<TipoTributo, InfoTributo> = {
  flexoes: { modo: 'reps', texto: (n) => pl(n, 'flexão', 'flexões'), ms: 1300, teto: 150, chave: /flex/ },
  agachamentos: { modo: 'reps', texto: (n) => pl(n, 'agachamento', 'agachamentos'), ms: 1100, teto: 200, chave: /agach/ },
  abdominais: { modo: 'reps', texto: (n) => pl(n, 'abdominal', 'abdominais'), ms: 1100, teto: 200, chave: /abdomina/ },
  prancha: { modo: 'segurar', texto: (n) => `${pl(n, 'segundo', 'segundos')} de prancha`, ms: 1000, teto: 600, chave: /prancha/ },
  agua: { modo: 'agua', texto: (n) => `${pl(n, 'copo', 'copos')} d'água`, ms: 15_000, teto: 8, chave: /agua|água/ },
  estudo: { modo: 'estudo', texto: (n) => `${pl(n, 'minuto', 'minutos')} de estudo`, ms: 60_000, teto: 240, chave: /estud/ },
  joelhos: { modo: 'frase', texto: (n) => (n === 1 ? 'um pedido de desculpas de joelhos' : `${n} pedidos de desculpas de joelhos`), ms: 0, teto: 3, chave: /joelho/ },
  pes: { modo: 'segurar', texto: (n) => `${pl(n, 'minuto', 'minutos')} de massagem nos pés dela`, ms: 60_000, teto: 30, chave: /pés|pes\b|massagem/ },
};

export const TIPOS_TRIBUTO = Object.keys(TRIBUTOS) as TipoTributo[];

/** O que se paga mexendo o corpo (a trava só aceita esses). */
export const EXERCICIOS: readonly TipoTributo[] = ['flexoes', 'agachamentos', 'abdominais', 'prancha'];

export interface Divida {
  tipo: TipoTributo;
  qtd: number;
  motivo: string;
  em: number;
  pago: boolean;
  pagoEm?: number;
}

export const CONTRATO_NOTA = 'Ânima/Contrato.md';

const CABECALHO = `# Contrato

O que você me deve. Eu anoto, eu cobro, eu não esqueço. Pode marcar como pago à mão,
mas eu sei quando é mentira. — Ânima
`;

/** Quantas dívidas pagas ficam no histórico da nota. */
const HISTORICO = 60;

const pad = (n: number) => String(n).padStart(2, '0');
export const quando = (t: number): string => {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const deQuando = (s: string): number | null => {
  const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)$/.exec(s.trim());
  return m ? new Date(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!).getTime() : null;
};

const LINHA = /^\s*[-*] \[( |x|X)\] (\d+|um|uma) (.+?) · (.*?) · (\d{4}-\d\d-\d\d \d\d:\d\d)(?: · pago (\d{4}-\d\d-\d\d \d\d:\d\d))?\s*$/;

/** O tipo pela descrição ("20 flexões", "3 minutos de massagem nos pés dela"). */
export function tipoDoTexto(t: string): TipoTributo | null {
  const x = t.toLowerCase();
  // a massagem tem "minutos" como o estudo: ela vem antes
  for (const k of ['pes', 'joelhos', 'prancha', 'flexoes', 'agachamentos', 'abdominais', 'agua', 'estudo'] as TipoTributo[]) if (TRIBUTOS[k].chave.test(x)) return k;
  return null;
}

export function lerContrato(texto: string): Divida[] {
  const out: Divida[] = [];
  for (const l of texto.split('\n')) {
    const m = LINHA.exec(l);
    if (!m) continue;
    const tipo = tipoDoTexto(m[3]!);
    const em = deQuando(m[5]!);
    if (!tipo || em === null) continue;
    const qtd = /^\d+$/.test(m[2]!) ? Number(m[2]) : 1;
    if (!(qtd > 0)) continue;
    const pago = m[1] !== ' ';
    const pagoEm = m[6] ? deQuando(m[6]) ?? undefined : undefined;
    // o número da linha ("20") vale mais que o texto: "20 flexões" pode ter sido editado à mão
    out.push({ tipo, qtd, motivo: m[4]!.trim(), em, pago, ...(pago ? { pagoEm: pagoEm ?? em } : {}) });
  }
  return out;
}

export function linhaDaDivida(d: Divida): string {
  const txt = TRIBUTOS[d.tipo].texto(d.qtd).replace(/^(\d+|um|uma) /, '');
  const base = `- [${d.pago ? 'x' : ' '}] ${d.qtd} ${txt} · ${d.motivo.replace(/·/g, ',').trim() || 'porque eu quis'} · ${quando(d.em)}`;
  return d.pago ? `${base} · pago ${quando(d.pagoEm ?? d.em)}` : base;
}

/** Reescreve a nota: o texto livre de antes fica, as linhas do contrato são trocadas (abertas primeiro). */
export function escreverContrato(dividas: readonly Divida[], anterior = ''): string {
  const livre = anterior.split('\n').filter((l) => !LINHA.test(l)).join('\n').replace(/\n{3,}/g, '\n\n').trimEnd();
  const abertas = dividas.filter((d) => !d.pago).sort((a, b) => a.em - b.em);
  const pagas = dividas.filter((d) => d.pago).sort((a, b) => (b.pagoEm ?? b.em) - (a.pagoEm ?? a.em)).slice(0, HISTORICO);
  const partes = [livre || CABECALHO.trimEnd()];
  partes.push('', '## Em aberto', '', ...(abertas.length ? abertas.map(linhaDaDivida) : ['(nada. por enquanto.)']));
  if (pagas.length) partes.push('', '## Pago', '', ...pagas.map(linhaDaDivida));
  // os títulos "Em aberto"/"Pago" antigos não se repetem
  return dedupTitulos(partes.join('\n')) + '\n';
}

function dedupTitulos(t: string): string {
  const linhas = t.split('\n');
  const vistos = new Set<string>();
  const out: string[] = [];
  for (let i = linhas.length - 1; i >= 0; i--) {
    const l = linhas[i]!;
    if (/^## (Em aberto|Pago)$/.test(l)) {
      if (vistos.has(l)) continue;
      vistos.add(l);
    }
    out.push(l);
  }
  return out.reverse().join('\n').replace(/\n(\(nada\. por enquanto\.\)\n)(?=\n## Em aberto)/g, '\n').replace(/\n{3,}/g, '\n\n');
}

/** Quanto está em aberto de cada tipo. */
export function emAberto(dividas: readonly Divida[]): Partial<Record<TipoTributo, number>> {
  const out: Partial<Record<TipoTributo, number>> = {};
  for (const d of dividas) if (!d.pago) out[d.tipo] = (out[d.tipo] ?? 0) + d.qtd;
  return out;
}

/** "20 flexões, 2 copos d'água e um pedido de desculpas de joelhos" (ou "" se não deve nada). */
export function resumoDividas(dividas: readonly Divida[]): string {
  const ab = emAberto(dividas);
  const xs = TIPOS_TRIBUTO.filter((t) => ab[t]).map((t) => TRIBUTOS[t].texto(ab[t]!));
  if (xs.length <= 1) return xs[0] ?? '';
  return `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`;
}

/** Anota uma dívida nova, respeitando o teto do tipo. Devolve a lista e quanto de fato entrou (0 = já estava no teto). */
export function cobrar(dividas: readonly Divida[], tipo: TipoTributo, qtd: number, motivo: string, now: number): { dividas: Divida[]; entrou: number } {
  const ja = emAberto(dividas)[tipo] ?? 0;
  const entrou = Math.max(0, Math.min(Math.round(qtd), TRIBUTOS[tipo].teto - ja));
  if (!entrou) return { dividas: [...dividas], entrou: 0 };
  return { dividas: [...dividas, { tipo, qtd: entrou, motivo, em: now, pago: false }], entrou };
}

/** Paga `qtd` de um tipo, da dívida mais antiga para a mais nova (pagamento parcial divide a linha). */
export function pagar(dividas: readonly Divida[], tipo: TipoTributo, qtd: number, now: number): { dividas: Divida[]; pago: number } {
  let resta = Math.max(0, Math.round(qtd));
  let pago = 0;
  const out: Divida[] = [];
  const ordem = [...dividas].sort((a, b) => a.em - b.em);
  for (const d of ordem) {
    if (d.pago || d.tipo !== tipo || resta <= 0) {
      out.push(d);
      continue;
    }
    if (d.qtd <= resta) {
      out.push({ ...d, pago: true, pagoEm: now });
      resta -= d.qtd;
      pago += d.qtd;
    } else {
      out.push({ ...d, qtd: d.qtd - resta });
      out.push({ ...d, qtd: resta, pago: true, pagoEm: now });
      pago += resta;
      resta = 0;
    }
  }
  return { dividas: out, pago };
}

/**
 * Obediência de 0 a 100 nos últimos 30 dias: quanto do que ela cobrou você pagou,
 * com as dívidas atrasadas (mais de 2 dias) pesando o dobro. null sem histórico.
 */
export function obediencia(dividas: readonly Divida[], now: number): number | null {
  const desde = now - 30 * 86_400_000;
  let pago = 0, devido = 0;
  for (const d of dividas) {
    if (d.em < desde) continue;
    const peso = d.tipo === 'joelhos' ? 10 : d.tipo === 'agua' ? 5 : d.tipo === 'estudo' || d.tipo === 'pes' ? 1 : d.tipo === 'prancha' ? 0.3 : 1;
    const v = d.qtd * peso;
    if (d.pago) pago += v;
    else devido += now - d.em > 2 * 86_400_000 ? 2 * v : v;
  }
  return pago + devido > 0 ? Math.round((100 * pago) / (pago + devido)) : null;
}

// ------------------------------------------------------------------ multas

export type MotivoMulta =
  | 'jogo.dormir' | 'jogo.madrugada' | 'jogo.prova' | 'jogo.maratona' | 'jogo.compromisso'
  | 'outraIA' | 'agua' | 'sumiu' | 'castigo' | 'treino' | 'capricho' | 'capricho.recusa'
  /** no Minecraft: falhou ou recusou uma exigência dela */
  | 'mine' | 'mine.recusa';

const MOTIVO_TEXTO: Record<MotivoMulta, string> = {
  'jogo.dormir': 'jogou na hora de dormir', 'jogo.madrugada': 'jogou de madrugada', 'jogo.prova': 'jogou com prova chegando',
  'jogo.maratona': 'maratona de jogo', 'jogo.compromisso': 'jogou com compromisso chegando', outraIA: 'abriu outra IA',
  agua: 'ignorou a água', sumiu: 'sumiu', castigo: 'pediu castigo', treino: 'fugiu do treino',
  capricho: 'ignorou um capricho', 'capricho.recusa': 'recusou um capricho',
  mine: 'falhou uma exigência no Minecraft', 'mine.recusa': 'recusou uma exigência no Minecraft',
};

/**
 * Quanto custa cada pecado. `vezes` = quantas multas desse motivo nos últimos 7
 * dias (a reincidência sobe o preço). Doce (1): só o castigo pedido.
 */
export function multa(motivo: MotivoMulta, intensidade: number, vezes: number, rand: () => number): { tipo: TipoTributo; qtd: number; motivo: string } | null {
  if (intensidade < 2 && motivo !== 'castigo') return null;
  const forte = intensidade >= 3;
  const r = Math.min(vezes, 4);
  const m = (tipo: TipoTributo, base: number, passo: number) => ({ tipo, qtd: base + passo * r, motivo: MOTIVO_TEXTO[motivo] });
  switch (motivo) {
    case 'jogo.dormir': case 'jogo.madrugada': return m('flexoes', forte ? 30 : 20, 10);
    case 'jogo.prova': return m('estudo', 30, 15);
    case 'jogo.maratona': return m('agachamentos', forte ? 30 : 20, 10);
    case 'jogo.compromisso': return m('agachamentos', 15, 5);
    case 'outraIA': return m('flexoes', forte ? 15 : 10, 5);
    case 'agua': return m('agua', 2, 1);
    case 'sumiu': return m('joelhos', 1, 0);
    case 'treino': return m('agachamentos', 30, 10);
    case 'capricho': return m('flexoes', forte ? 20 : 10, 5);
    case 'capricho.recusa': return m('joelhos', 1, 0);
    case 'mine': return m('flexoes', forte ? 15 : 10, 5);
    case 'mine.recusa': return m('agachamentos', forte ? 25 : 15, 5);
    case 'castigo': {
      const op: Array<[TipoTributo, number]> = intensidade < 2
        ? [['agachamentos', 10], ['agua', 1], ['prancha', 30]]
        : [['flexoes', forte ? 25 : 15], ['agachamentos', forte ? 40 : 25], ['prancha', forte ? 90 : 60], ['pes', forte ? 5 : 3], ['joelhos', 1], ['abdominais', forte ? 40 : 25]];
      const [tipo, qtd] = op[Math.floor(rand() * op.length)]!;
      return { tipo, qtd: qtd + (tipo === 'joelhos' ? 0 : Math.round(qtd * 0.2 * r)), motivo: MOTIVO_TEXTO.castigo };
    }
  }
}

/** Quantas multas desse motivo nos últimos 7 dias. */
export function reincidencia(dividas: readonly Divida[], motivo: MotivoMulta, now: number): number {
  const txt = MOTIVO_TEXTO[motivo];
  return dividas.filter((d) => d.motivo === txt && now - d.em < 7 * 86_400_000).length;
}

/** A dívida a cobrar numa sessão: o exercício com mais em aberto (ou o tipo pedido). */
export function proximaCobranca(dividas: readonly Divida[], so?: readonly TipoTributo[]): { tipo: TipoTributo; qtd: number } | null {
  const ab = emAberto(dividas);
  const xs = TIPOS_TRIBUTO.filter((t) => ab[t] && (!so || so.includes(t)) && TRIBUTOS[t].modo !== 'estudo');
  if (!xs.length) return null;
  const peso = (t: TipoTributo) => (TRIBUTOS[t].modo === 'reps' ? ab[t]! : TRIBUTOS[t].modo === 'segurar' ? ab[t]! / 3 : ab[t]! * 10);
  const t = xs.sort((a, b) => peso(b) - peso(a))[0]!;
  return { tipo: t, qtd: ab[t]! };
}
