/**
 * Física secundária da presença: ruído coerente para os micromovimentos e
 * mechas de cabelo como cadeias de massas. Tudo é determinístico (semente e
 * passo fixo), para a mesma atuação a 30 ou 60 quadros por segundo.
 */

/** Hash inteiro → [-1, 1]. */
function lattice(seed: number, channel: number, i: number) {
  let h = Math.imul(i ^ Math.imul(channel + 1, 0x9e3779b1), 0x85ebca6b) ^ seed;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 2147483647.5 - 1;
}

/**
 * Ruído de gradiente 1D (Perlin) com duas oitavas. Diferente de uma soma de
 * senos, não tem período: o corpo nunca repete o mesmo balanço.
 */
export function ruido(seed: number, channel: number, t: number): number {
  let total = 0, amp = 1, freq = 1, norm = 0;
  for (let o = 0; o < 2; o++) {
    const x = t * freq + o * 17.31;
    const i = Math.floor(x), f = x - i;
    const a = lattice(seed, channel * 7 + o, i) * f;
    const b = lattice(seed, channel * 7 + o, i + 1) * (f - 1);
    const s = f * f * f * (f * (f * 6 - 15) + 10);
    total += (a + (b - a) * s) * 2 * amp;
    norm += amp; amp *= .45; freq *= 2.13;
  }
  return total / norm;
}

export interface MechaDesenho {
  /** Raiz no espaço da imagem (0..1), presa à cabeça. */
  x: number; y: number;
  /** Comprimento até a ponta, no espaço da imagem. */
  comprimento: number;
  /** Quanto a mecha volta à forma (0..1 por passo), da raiz para a ponta. */
  rigidez: number;
  /** Perda de velocidade por passo (0..1). */
  arrasto: number;
  /** Quanto a ponta obedece à gravidade quando a cabeça inclina (0..1). */
  peso: number;
}

/** Mechas da Ânima: laterais longas e franja curta e firme. */
export const MECHAS: readonly MechaDesenho[] = [
  // Rigidezes e arrastos ligeiramente diferentes: as mechas não balançam em fase.
  { x: .17, y: .22, comprimento: .72, rigidez: .0075, arrasto: .038, peso: .55 },
  { x: .30, y: .17, comprimento: .62, rigidez: .0105, arrasto: .046, peso: .45 },
  { x: .70, y: .17, comprimento: .62, rigidez: .0098, arrasto: .043, peso: .45 },
  { x: .83, y: .22, comprimento: .72, rigidez: .0071, arrasto: .036, peso: .55 },
  { x: .51, y: .10, comprimento: .17, rigidez: .05, arrasto: .09, peso: .12 },
];
export const PONTOS_MECHA = 5;

/**
 * Cadeia de Verlet com casamento de forma: cada ponto é puxado para onde
 * estaria se a mecha fosse rígida, e as distâncias entre pontos são mantidas.
 * O resultado publicado é só o desvio em relação à forma rígida.
 */
export class Mecha {
  private readonly p: Float64Array;
  private readonly q: Float64Array;
  private started = false;
  constructor(private readonly d: MechaDesenho, private readonly n = PONTOS_MECHA) {
    this.p = new Float64Array(n * 2);
    this.q = new Float64Array(n * 2);
  }

  private target(i: number, rx: number, ry: number, angle: number, out: number[]) {
    // A ponta cede à gravidade: com a cabeça inclinada ela tende à vertical.
    const t = i / (this.n - 1);
    const a = angle * (1 - this.d.peso * t);
    const len = this.d.comprimento * t;
    out[0] = rx + Math.sin(a) * len;
    out[1] = ry + Math.cos(a) * len;
  }

  /** Um passo fixo; `wind` é uma força lateral pequena (ar, respiração). */
  step(rx: number, ry: number, angle: number, wind: number, out: Float64Array, offset: number) {
    const tg = [0, 0];
    if (!this.started) {
      for (let i = 0; i < this.n; i++) {
        this.target(i, rx, ry, angle, tg);
        this.p[i * 2] = this.q[i * 2] = tg[0]!; this.p[i * 2 + 1] = this.q[i * 2 + 1] = tg[1]!;
      }
      this.started = true;
    }
    const seg = this.d.comprimento / (this.n - 1);
    this.p[0] = rx; this.p[1] = ry;
    for (let i = 1; i < this.n; i++) {
      const k = i * 2, t = i / (this.n - 1);
      const vx = (this.p[k]! - this.q[k]!) * (1 - this.d.arrasto);
      const vy = (this.p[k + 1]! - this.q[k + 1]!) * (1 - this.d.arrasto);
      this.q[k] = this.p[k]!; this.q[k + 1] = this.p[k + 1]!;
      this.p[k] = this.p[k]! + vx + wind * t * t;
      this.p[k + 1] = this.p[k + 1]! + vy;
      this.target(i, rx, ry, angle, tg);
      // Perto da raiz a mecha é firme; a ponta é livre e atrasa.
      const stiff = this.d.rigidez * (1.6 - t);
      this.p[k] = this.p[k]! + (tg[0]! - this.p[k]!) * stiff;
      this.p[k + 1] = this.p[k + 1]! + (tg[1]! - this.p[k + 1]!) * stiff;
    }
    for (let pass = 0; pass < 2; pass++) for (let i = 1; i < this.n; i++) {
      const a = (i - 1) * 2, b = i * 2;
      const dx = this.p[b]! - this.p[a]!, dy = this.p[b + 1]! - this.p[a + 1]!;
      const dist = Math.hypot(dx, dy) || 1e-9;
      const fix = (dist - seg) / dist;
      // A raiz é cinemática: só o ponto de baixo se corrige no primeiro elo.
      const wa = i === 1 ? 0 : .5, wb = i === 1 ? 1 : .5;
      this.p[a] = this.p[a]! + dx * fix * wa; this.p[a + 1] = this.p[a + 1]! + dy * fix * wa;
      this.p[b] = this.p[b]! - dx * fix * wb; this.p[b + 1] = this.p[b + 1]! - dy * fix * wb;
    }
    for (let i = 0; i < this.n; i++) {
      this.target(i, rx, ry, angle, tg);
      const limit = .06;
      out[offset + i * 2] = Math.max(-limit, Math.min(limit, this.p[i * 2]! - tg[0]!));
      out[offset + i * 2 + 1] = Math.max(-limit, Math.min(limit, this.p[i * 2 + 1]! - tg[1]!));
    }
  }
}
