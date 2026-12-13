/*
 * Cálculo falado: integral, derivada e limite em português.
 *
 *   "qual a integral de x²?"                 → x³/3 + C
 *   "integral de x² de 0 a 3"                → 9
 *   "deriva sen(x) vezes x"                  → x·cos(x) + sen(x)
 *   "limite de sen x / x quando x tende a 0" → 1
 *
 * E a conversa continua da última conta (até 5 minutos):
 *
 *   "derivada de x³" → "e a integral?"      → x⁴/4 + C
 *   "integral de x²" → "e de 0 a 3?"        → 9
 *   "derivada de x³" → "e em x = 2?"        → 12
 *   "integral de x²" → "e de sen x?"        → -cos(x) + C
 *
 * Quem calcula é o calc do núcleo (o mesmo das folhas de cálculo); aqui só se
 * entende a frase, se escreve o resultado de um jeito que se lê em voz alta e
 * se guarda a função para a próxima pergunta. Funções puras.
 */
import { CalcSheet } from '../../calc';

export type Operacao = 'integral' | 'derivada' | 'limite';

/** O que fica guardado na fala dela para a próxima pergunta. */
export interface UltimoCalculo {
  op: Operacao;
  /** a função, na sintaxe do calc ("x^2 + sen(x)") */
  f: string;
  v: string;
  /** o resultado simbólico, na sintaxe do calc (para "deriva de novo") */
  r?: string;
}

export interface Calculo {
  op: Operacao;
  /** a função como se lê ("x² + sen(x)") */
  expr: string;
  /** o resultado como se lê ("x³/3 + C", "9", "16/3 (5,3333)") */
  resultado: string;
  v: string;
  /** limites da integral definida, ou o ponto da derivada / do limite */
  a?: string;
  b?: string;
  ponto?: string;
  /** para guardar no diálogo */
  ultimo: UltimoCalculo;
}

export type Resposta = Calculo | { erro: 'ler' | 'calcular'; op: Operacao };

// ------------------------------------------------------------------ a frase → expressão

const SOBRE: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻' };
const DE_SOBRE: Record<string, string> = Object.fromEntries(Object.entries(SOBRE).map(([a, b]) => [b, a]));

/** Os nomes que podem aparecer numa função (o resto tem de ser a variável, uma letra). */
const NOMES = new Set(['sen', 'cos', 'tg', 'ln', 'log', 'sqrt', 'exp', 'abs', 'e', 'pi', 'sec', 'cossec', 'cotg', 'arcsen', 'arccos', 'arctg', 'senh', 'cosh', 'tgh', 'inf']);
const NUMERO = '-?(?:\\d+(?:[.,]\\d+)?|pi|π|e|inf|infinito|menos infinito)';

/** "x ao quadrado mais 3x" → "x^2 + 3x". null se sobrar palavra que não é de conta. */
export function expressaoFalada(texto: string): string | null {
  let s = ` ${texto.toLowerCase()} `
    .replace(/[?!…]+/g, ' ').replace(/\.\s*$/, ' ')
    .replace(/\s(?:pra mim|por favor|pfv|pf|amor|anima|ai|aí)\s/g, ' ')
    .replace(/\s(?:em relacao a|em relação a|com respeito a|respeito a)\s+[a-z]\b/g, ' ')
    .replace(/\sd\s?([a-z])\s*$/, ' ')
    .replace(/^\s*(?:a |da |de |do )?(?:funcao |função )?(?:f\s*\(\s*[a-z]\s*\)|y)\s*=\s*/, ' ')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, (sup) => `^(${sup.split('').map((c) => DE_SOBRE[c]).join('')})`)
    .replace(/\s+ao quadrado\b/g, '^2').replace(/\s+ao cubo\b/g, '^3')
    .replace(/\s+elevado (?:a|ao|à)\s+(-?\d+(?:[.,]\d+)?|[a-z])\b/g, '^$1')
    .replace(/\be elevado a\b/g, 'e^')
    .replace(/\s(?:mais)\s/g, ' + ').replace(/\s(?:menos)\s/g, ' - ').replace(/\s(?:vezes)\s/g, ' * ')
    .replace(/\s(?:dividido por|sobre)\s/g, ' / ')
    .replace(/\braiz(?: quadrada)? de\s+([a-z0-9]+|\([^)]*\))/g, 'sqrt($1)').replace(/√\s*([a-z0-9]+|\([^)]*\))/g, 'sqrt($1)')
    .replace(/\b(seno|sen|sin)\s+(?:de\s+)?([a-z0-9]+)\b/g, 'sen($2)')
    .replace(/\b(cosseno|cos)\s+(?:de\s+)?([a-z0-9]+)\b/g, 'cos($2)')
    .replace(/\b(tangente|tan|tg)\s+(?:de\s+)?([a-z0-9]+)\b/g, 'tg($2)')
    .replace(/\b(ln|log)\s+(?:de\s+)?([a-z0-9]+)\b/g, '$1($2)')
    .replace(/\bseno\(/g, 'sen(').replace(/\bsin\(/g, 'sen(').replace(/\bcosseno\(/g, 'cos(').replace(/\b(tangente|tan)\(/g, 'tg(')
    .replace(/π/g, 'pi').replace(/\*\*/g, '^').replace(/[−–]/g, '-').replace(/[·×]/g, '*').replace(/,(?=\d)/g, '.')
    .replace(/\s+/g, ' ').trim();
  s = s.replace(/^(?:a|o|de|da|do)\s+/, '');
  if (!s || !/[a-z0-9]/.test(s) || /[^a-z0-9+\-*/^().\s]/.test(s)) return null;
  // cada palavra é uma função conhecida ou uma letra só (a variável); no máximo uma variável
  const letras = new Set<string>();
  for (const w of s.match(/[a-z]+/g) ?? []) {
    if (NOMES.has(w)) continue;
    if (w.length !== 1) return null;
    letras.add(w);
  }
  if (letras.size > 1) return null;
  return s;
}

/** A variável de uma expressão (a única letra solta que não é "e"), ou x. */
export function variavelDe(f: string): string {
  for (const w of f.match(/[a-z]+/g) ?? []) if (w.length === 1 && w !== 'e') return w;
  return 'x';
}

const numeroDe = (w: string): string => {
  const x = w.trim().replace(',', '.');
  if (x === 'infinito' || x === 'inf') return 'inf';
  if (x === 'menos infinito' || x === '-infinito') return '-inf';
  if (x === 'π') return 'pi';
  return x;
};

// ------------------------------------------------------------------ o resultado → como se fala

const sobrescrito = (n: string) => n.split('').map((c) => SOBRE[c] ?? c).join('');

/** "1 / 3 * x^3 + C" → "x³/3 + C"; "cos(x) * x" → "cos(x)·x"; "ln(abs(x))" → "ln|x|". */
export function bonita(t: string): string {
  let s = t
    .replace(/abs\(([^()]*)\)/g, '|$1|').replace(/\((\|[^|()]*\|)\)/g, '$1')
    .replace(/\bsqrt\(/g, '√(').replace(/\batan\(/g, 'arctg(').replace(/\basin\(/g, 'arcsen(').replace(/\bacos\(/g, 'arccos(')
    .replace(/\bsin\(/g, 'sen(').replace(/\btan\(/g, 'tg(')
    .replace(/\^\((-?\d+)\)/g, '^$1')
    .replace(/\^(-?\d+)/g, (_, n: string) => sobrescrito(n))
    .replace(/\bpi\b/g, 'π');
  // "1 / 3 * x³" → "x³/3"; "3 / 2 * x²" → "3x²/2"
  s = s.replace(/(?<![\w)])(\d+) \/ (\d+) \* ([a-zπ][\w⁰¹²³⁴⁵⁶⁷⁸⁹⁻]*(?:\([^()]*\))?)/g, (_, p: string, q: string, x: string) => (p === '1' ? `${x}/${q}` : `${p}${x}/${q}`));
  s = s.replace(/(\d) \* (?=[a-zπ(√])/g, '$1').replace(/ \* /g, '·').replace(/ \/ /g, '/');
  return s;
}

/** Um valor com a fração exata quando ela é pequena: "16/3 (5,3333)". */
function valorFalado(texto: string): string {
  const v = Number(texto.replace(/\s/g, '').replace('−', '-').replace(',', '.'));
  if (!Number.isFinite(v)) return texto;
  const curto = (x: number) => x.toLocaleString('pt-BR', { maximumFractionDigits: 4 });
  if (Number.isInteger(v)) return curto(v);
  for (let q = 2; q <= 12; q++) {
    const p = Math.round(v * q);
    if (Math.abs(p / q - v) < 1e-9) return `${p}/${q} (${curto(v)})`;
  }
  return curto(v);
}

// ------------------------------------------------------------------ o pedido

interface Pedido {
  op: Operacao;
  f: string;
  v: string;
  a?: string;
  b?: string;
  ponto?: string;
}

/** Frases que querem mesmo uma conta (e não "pão integral", "tempo integral"). */
const PEDE = /^(?:(?:qual|quanto|quanta)\s+(?:e\s+|eh\s+)?(?:a|o)?\s*|(?:calcula|calcule|faz|faca|resolve|resolva|me\s+(?:da|diz|fala|ajuda\s+com)|sabe\s+(?:fazer|calcular)?\s*|tem\s+como\s+(?:fazer|calcular)?\s*)\s*(?:a|o|essa|esse|uma|um)?\s*)?/;

/** "de 0 a 3 de x²" ou "x² de 0 a 3" (também "entre 0 e 3", "de 0 até pi"). */
function lerLimites(resto: string): { f: string; a: string; b: string } | null {
  const antes = new RegExp(`^(?:(?:de|entre|no intervalo de)\\s+)?(${NUMERO})\\s+(?:a|ate|até|e)\\s+(${NUMERO})\\s*,?\\s+(?:de|do|da)\\s+(.+)$`).exec(resto);
  if (antes) return { a: numeroDe(antes[1]!), b: numeroDe(antes[2]!), f: antes[3]! };
  const depois = new RegExp(`^(.+?)\\s*,?\\s+(?:de|entre|no intervalo de|indo de)\\s+(${NUMERO})\\s+(?:a|ate|até|e)\\s+(${NUMERO})$`).exec(resto);
  if (depois) return { f: depois[1]!, a: numeroDe(depois[2]!), b: numeroDe(depois[3]!) };
  return null;
}

/**
 * Lê o pedido de uma frase já dobrada (minúscula, sem acento). `anterior` é a
 * última conta dela (para "e a integral?"). null: a frase não pede cálculo.
 */
export function lerCalculo(dob: string, anterior?: UltimoCalculo | null): Pedido | { erro: 'ler'; op: Operacao } | null {
  const t = dob.trim().replace(/\s+/g, ' ').replace(/[?!.…]+$/, '').trim();
  if (anterior) {
    const seg = seguir(t, anterior);
    if (seg) return seg;
  }
  const m = /^(.*?)\b(integral(?: indefinida| definida)?|integra(?:r|l)?|integre|primitiva|antiderivada|derivada|derivar|deriva|derive|limite)\b\s*(?:(?:de|do|da|d[ae] funcao)\s+)?(.*)$/.exec(t);
  if (!m) return null;
  const pre = m[1]!.trim();
  const palavra = m[2]!;
  const op: Operacao = palavra.startsWith('deriv') ? 'derivada' : palavra === 'limite' ? 'limite' : 'integral';
  // "pão integral", "trabalho em tempo integral": a palavra não é o começo do pedido
  const pediu = !pre || PEDE.exec(`${pre} `)?.[0]?.trim() === pre || /^(e|entao|agora|tenta|tenta a|e a|e o)$/.test(pre);
  if (!pediu) return null;
  let resto = m[3]!.trim();
  if (!resto) return { erro: 'ler', op };
  if (op === 'limite') {
    const lm = new RegExp(`^(.+?)\\s*,?\\s+(?:quando|com|pra|para)\\s+([a-z])\\s+(?:tende|tendendo|indo)\\s+(?:a|pra|para)\\s+(${NUMERO})$|^(.+?)\\s+(?:em|no ponto)\\s+(?:[a-z]\\s*=\\s*)?(${NUMERO})$|^(.+?)\\s*,?\\s+([a-z])\\s*->\\s*(${NUMERO})$`).exec(resto);
    if (!lm) return { erro: 'ler', op };
    const f = expressaoFalada(lm[1] ?? lm[4] ?? lm[6]!);
    if (!f) return { erro: 'ler', op };
    return { op, f, v: lm[2] ?? lm[7] ?? variavelDe(f), ponto: numeroDe(lm[3] ?? lm[5] ?? lm[8]!) };
  }
  let a: string | undefined, b: string | undefined, ponto: string | undefined;
  if (op === 'integral') {
    const lim = lerLimites(resto);
    if (lim) ({ f: resto, a, b } = lim);
  } else {
    const p = new RegExp(`^(.+?)\\s*,?\\s+(?:em|no ponto|quando|com|pra|para)\\s+(?:[a-z]\\s*(?:=|igual a|vale)\\s*)?(${NUMERO})$`).exec(resto);
    if (p && expressaoFalada(p[1]!)) [resto, ponto] = [p[1]!, numeroDe(p[2]!)];
  }
  const f = expressaoFalada(resto);
  if (!f) return /^(qual|calcula|calcule|resolve|faz|me)\b/.test(pre) || !pre ? { erro: 'ler', op } : null;
  return { op, f, v: variavelDe(f), ...(a !== undefined ? { a, b } : {}), ...(ponto !== undefined ? { ponto } : {}) };
}

/** As continuações: "e a integral?", "e de 0 a 3?", "e em x = 2?", "e de sen x?", "deriva de novo". */
function seguir(t: string, ant: UltimoCalculo): Pedido | null {
  const { f, v } = ant;
  const outra = /^(?:e\s+)?(?:a|o)?\s*(integral|primitiva|antiderivada|derivada|limite)\s*(?:dela|disso|dessa|desse|da mesma|dessa funcao|da funcao)?$|^(?:e\s+)?(?:agora\s+)?(integra|deriva)\s*(?:ela|isso|essa|esse|a mesma|a funcao)?$/.exec(t);
  if (outra) {
    const w = outra[1] ?? outra[2]!;
    const op: Operacao = w.startsWith('deriv') ? 'derivada' : w === 'limite' ? 'limite' : 'integral';
    if (op === 'limite') return null;
    return { op, f, v };
  }
  // "deriva de novo", "e a segunda derivada?": parte do último resultado
  if (/^(?:e\s+)?(?:a\s+)?(?:segunda derivada|deriva (?:de novo|outra vez|mais uma vez|o resultado))$/.test(t) && ant.r) return { op: 'derivada', f: ant.r, v };
  const lim = new RegExp(`^e\\s+(?:a\\s+integral\\s+)?(?:de|entre|no intervalo de)\\s+(${NUMERO})\\s+(?:a|ate|até|e)\\s+(${NUMERO})$`).exec(t);
  if (lim) return { op: 'integral', f, v, a: numeroDe(lim[1]!), b: numeroDe(lim[2]!) };
  const pt = new RegExp(`^e\\s+(?:em|no ponto|quando|com|se)\\s+(?:${v}\\s*(?:=|igual a|vale|for)\\s*)?(${NUMERO})$`).exec(t);
  if (pt && ant.op === 'derivada') return { op: 'derivada', f, v, ponto: numeroDe(pt[1]!) };
  const nova = /^e\s+(?:a|o)?\s*(?:de|do|da|pra|para)\s+(.+)$/.exec(t);
  if (nova && ant.op !== 'limite') {
    const g = expressaoFalada(nova[1]!);
    if (g && /[a-z]/.test(g.replace(/\b(e|pi)\b/g, ''))) return { op: ant.op, f: g, v: variavelDe(g) };
  }
  return null;
}

// ------------------------------------------------------------------ a conta

/** Faz a conta pelo calc do núcleo. */
export function calcularPedido(p: Pedido): Resposta {
  const { op, f, v } = p;
  const chamada = op === 'integral'
    ? p.a !== undefined ? `integral(${f}; ${v}; ${p.a}; ${p.b})` : `integral(${f}; ${v})`
    : op === 'derivada'
      ? p.ponto !== undefined ? `derivada(${f}; ${v}; ${p.ponto})` : `derivada(${f}; ${v})`
      : `limite(${f}; ${v}; ${p.ponto})`;
  let r: ReturnType<CalcSheet['run']>;
  try {
    r = new CalcSheet().run(chamada);
  } catch {
    return { erro: 'calcular', op };
  }
  if (r.kind === 'error' || !r.text || /não sei|nao sei|converge/i.test(r.text)) return { erro: 'calcular', op };
  const simbolico = r.kind === 'symbolic';
  const resultado = simbolico ? bonita(r.text) : valorFalado(r.text);
  const ultimo: UltimoCalculo = { op, f, v, ...(simbolico && op !== 'limite' ? { r: r.text.replace(/\s*\+\s*C$/, '') } : {}) };
  const falado = (n: string) => bonita(n.replace(/^inf$/, '∞').replace(/^-inf$/, '-∞'));
  return {
    op, expr: bonita(f.replace(/(\d)\s*\*\s*/g, '$1 * ').replace(/\s*\*\s*/g, ' * ')), resultado, v, ultimo,
    ...(p.a !== undefined ? { a: falado(p.a), b: falado(p.b!) } : {}),
    ...(p.ponto !== undefined ? { ponto: falado(p.ponto) } : {}),
  };
}

/** Lê e calcula. null: a frase não pede cálculo. */
export function calculo(dob: string, anterior?: UltimoCalculo | null): Resposta | null {
  const p = lerCalculo(dob, anterior);
  if (!p) return null;
  if ('erro' in p) return p;
  return calcularPedido(p);
}

/** A última conta guardada numa fala dela (o `ref` de `responde.integral`, `responde.derivada`...). */
export function ultimoCalculoDe(ref: Record<string, string | number> | undefined): UltimoCalculo | null {
  if (!ref || typeof ref.calc_f !== 'string' || typeof ref.calc_op !== 'string') return null;
  const op = ref.calc_op as Operacao;
  if (!['integral', 'derivada', 'limite'].includes(op)) return null;
  return { op, f: ref.calc_f, v: typeof ref.calc_v === 'string' ? ref.calc_v : 'x', ...(typeof ref.calc_r === 'string' ? { r: ref.calc_r } : {}) };
}

/** O que guardar na fala dela para a próxima pergunta. */
export const refDoCalculo = (u: UltimoCalculo): Record<string, string> => ({ calc_op: u.op, calc_f: u.f, calc_v: u.v, ...(u.r ? { calc_r: u.r } : {}) });
