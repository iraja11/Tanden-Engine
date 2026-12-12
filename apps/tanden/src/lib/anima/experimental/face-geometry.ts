import { MECHAS, PONTOS_MECHA, type PresencaQuadro } from '@tanden/core';
import rig from './face-rig.json';

const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export function falloff(x: number, y: number, cx: number, cy: number, rx: number, ry: number) {
  const r = Math.hypot((x - cx) / rx, (y - cy) / ry);
  const t = clamp((r - .55) / .55);
  return 1 - t * t * (3 - 2 * t);
}
export const eyeCenters = rig.eyes.map(eye => ({
  x: (rig.positions[eye[0]! * 3]! + rig.positions[eye[1]! * 3]!) / 2,
  y: (rig.positions[eye[2]! * 3 + 1]! + rig.positions[eye[3]! * 3 + 1]!) / 2,
}));
const eyeLine = (eyeCenters[0]!.y + eyeCenters[1]!.y) / 2;

/**
 * Pálpebras como curvas: cantos do olho e arcos de cima/de baixo na arte aberta,
 * e a linha dos cílios na arte de olhos fechados (pose 5). O shader faz a
 * pálpebra descer de verdade sobre o olho, em vez de dissolver uma foto na outra.
 * Por olho: cantos (x0, y0, x1, y1); forma (arco de cima, arco de baixo,
 * y dos cílios fechados nos dois cantos); e o arco dos cílios fechados.
 */
export const eyelids = rig.eyes.map(([a, b, top, bottom]) => {
  const at = (i: number) => ({ x: rig.positions[i! * 3]!, y: rig.positions[i! * 3 + 1]! });
  const closed = (i: number) => ({ x: rig.uv[5]![i! * 2]!, y: rig.uv[5]![i! * 2 + 1]! });
  let [p0, p1] = [at(a!), at(b!)], [c0, c1] = [closed(a!), closed(b!)];
  if (p0.x > p1.x) { [p0, p1] = [p1, p0]; [c0, c1] = [c1, c0]; }
  // Altura do arco, normalizada pela parábola 1 − s² no ponto medido.
  const arc = (q: { x: number; y: number }, l0: { y: number }, l1: { y: number }) => {
    const t = clamp((q.x - p0.x) / (p1.x - p0.x), .05, .95), s = t * 2 - 1;
    return ((l0.y + (l1.y - l0.y) * t) - q.y) / (1 - s * s);
  };
  const lash = { x: (closed(top!).x + closed(bottom!).x) / 2, y: (closed(top!).y + closed(bottom!).y) / 2 };
  return {
    corners: [p0.x, p0.y, p1.x, p1.y] as const,
    shape: [arc(at(top!), p0, p1), -arc(at(bottom!), p0, p1), c0.y, c1.y] as const,
    lash: arc(lash, c0, c1),
  };
});
/** Entre os olhos e a boca: acima disso a expressão segue o tempo dos olhos. */
export const EXPRESSION_SPLIT = eyeLine + (.555 - eyeLine) * .52;
const CHIN = rig.chin;
/** Topo do pescoço, um pouco atrás do rosto: é em volta dele que a cabeça gira. */
const PIVOT = { y: CHIN - .015, z: -.07 };
/** Distância da câmera, em larguras de imagem: perspectiva de retrato (lente ~85 mm). */
const CAMERA = 3;
/** Profundidade da malha em larguras de imagem (o rig guarda z ampliado). */
const DEPTH = .62;
const LIGHT = (() => { const l = [-.35, .45, 1]; const n = Math.hypot(...l); return l.map(v => v / n) as [number, number, number]; })();
const SIDE = [[0, 1], [2, 3]] as const;
/** Morfismos que a pele em volta do rosto acompanha: as quatro expressões e as seis articulações. */
const SPREAD = [1, 2, 3, 4, 6, 7, 8, 9, 10, 11];

/**
 * Malha com profundidade, UVs registrados por anatomia e regiões (personagem,
 * cabelo, franja) vindas de `scripts/anima-visual/regioes.py`.
 *
 * A pose é uma hierarquia, não uma transformação da imagem inteira:
 * fundo parado → peito que respira → pescoço com torção distribuída → crânio em
 * perspectiva → mechas com inércia. A posição de repouso é exatamente a arte;
 * só a diferença entre a pose e o repouso deforma a malha.
 */
export class FaceGeometry {
  readonly count = rig.positions.length / 3;
  /** x, y, profundidade, variação de luz */
  readonly vertices = new Float32Array(this.count * 4);
  readonly uv = new Float32Array(this.count * 24);
  readonly triangles = new Uint16Array(rig.triangles);
  private readonly masks = new Float32Array(this.count * 6);
  private readonly rigging = new Float32Array(this.count * 8);
  private readonly morph = rig.morph.map(m => new Float32Array(m));
  private readonly base = new Float32Array(rig.positions);
  private readonly world = new Float32Array(this.count * 3);
  private readonly normals = new Float32Array(this.count * 3);
  private readonly restLight = new Float32Array(this.count);

  constructor() {
    const regions = rig.regions;
    for (let i = 0; i < this.count; i++) {
      const x = this.base[i * 3]!, y = this.base[i * 3 + 1]!;
      for (let f = 0; f < 12; f++) {
        this.uv[i * 24 + f * 2] = rig.uv[f]![i * 2]!;
        this.uv[i * 24 + f * 2 + 1] = rig.uv[f]![i * 2 + 1]!;
      }
      const m = i * 6;
      this.masks[m] = falloff(x, y, .51, .46, .25, .29);
      this.masks[m + 1] = falloff(x, y, .515, .572, .17, .155);
      for (let e = 0; e < 2; e++) this.masks[m + 2 + e] = falloff(x, y, eyeCenters[e]!.x, eyeCenters[e]!.y, .095, .068);
      this.masks[m + 4] = 1 - smooth(EXPRESSION_SPLIT - .04, EXPRESSION_SPLIT + .04, y);
      // Fora da abertura dos olhos (para o morfismo da pele em volta).
      this.masks[m + 5] = 1 - Math.max(...eyeCenters.map(e => falloff(x, y, e.x, e.y, .06, .028)));
      const subject = regions[i * 4]!, hair = regions[i * 4 + 1]!, bangs = regions[i * 4 + 2]!, strand = regions[i * 4 + 3]!;
      // O cabelo pende da cabeça mas a ponta descansa nos ombros; a pele do
      // pescoço passa a torção da cabeça para o peito aos poucos.
      const neck = 1 - smooth(CHIN - .03, CHIN + .17, y);
      const hanging = 1 - smooth(CHIN, 1, y) * .55;
      const head = subject * Math.max(neck, hair * hanging, bangs);
      const chest = subject * smooth(CHIN + .02, CHIN + .2, y) * (1 - hair * .6);
      const r = i * 8;
      this.rigging[r] = subject; this.rigging[r + 1] = head; this.rigging[r + 2] = chest;
      this.rigging[r + 3] = hair; this.rigging[r + 4] = bangs; this.rigging[r + 5] = strand;
      // Duas mechas laterais mais próximas, interpoladas pela posição horizontal.
      const [a, b] = SIDE[x < .5 ? 0 : 1];
      const span = MECHAS[b]!.x - MECHAS[a]!.x;
      this.rigging[r + 6] = a;
      this.rigging[r + 7] = clamp((x - MECHAS[a]!.x) / span);
    }
    this.spreadMorphs();
    this.pose(null, new Float32Array(4), new Float32Array(4), new Float32Array(6), [0, 0], false);
    this.computeNormals();
    for (let i = 0; i < this.count; i++) this.restLight[i] = this.lightAt(i);
  }

  /**
   * Os pontos da grade fora do oval do rosto (pescoço, papada) não têm landmark e
   * o rig guarda movimento zero para eles. Com a boca bem aberta o queixo e a
   * linha da mandíbula descem e passam por cima desses pontos parados: os
   * triângulos da mandíbula se invertem e o contorno do rosto dobra. Aqui eles
   * herdam o movimento das articulações dos landmarks vizinhos, sumindo com a
   * distância, como a pele do pescoço que acompanha o queixo.
   */
  private spreadMorphs() {
    const LANDMARKS = rig.landmarks, REACH = .06;
    const regions = rig.regions;
    for (let i = LANDMARKS; i < this.count; i++) {
      const x = this.base[i * 3]!, y = this.base[i * 3 + 1]!;
      // Só a metade de baixo: têmporas e cabelo ficam como estão.
      const skin = regions[i * 4]! * (1 - regions[i * 4 + 1]!) * (1 - regions[i * 4 + 2]!) * smooth(EXPRESSION_SPLIT, EXPRESSION_SPLIT + .06, y);
      if (skin < .01) continue;
      let total = 0, nearest = Infinity;
      const weights: Array<[number, number]> = [];
      for (let l = 0; l < LANDMARKS; l++) {
        const d = Math.hypot(this.base[l * 3]! - x, this.base[l * 3 + 1]! - y);
        nearest = Math.min(nearest, d);
        if (d >= REACH) continue;
        const w = (1 - d / REACH) ** 2;
        weights.push([l, w]); total += w;
      }
      if (!total) continue;
      const keep = skin * (1 - smooth(0, REACH, nearest));
      for (const f of SPREAD) {
        const morph = this.morph[f]!;
        let dx = 0, dy = 0;
        for (const [l, w] of weights) { dx += morph[l * 2]! * w; dy += morph[l * 2 + 1]! * w; }
        morph[i * 2] = dx / total * keep;
        morph[i * 2 + 1] = dy / total * keep;
      }
    }
  }

  private lightAt(i: number) {
    const k = i * 3;
    return this.normals[k]! * LIGHT[0] + this.normals[k + 1]! * LIGHT[1] + this.normals[k + 2]! * LIGHT[2];
  }

  private computeNormals() {
    const w = this.world, n = this.normals;
    n.fill(0);
    for (let i = 0; i < this.triangles.length; i += 3) {
      const a = this.triangles[i]! * 3, b = this.triangles[i + 1]! * 3, c = this.triangles[i + 2]! * 3;
      const abx = w[b]! - w[a]!, aby = w[b + 1]! - w[a + 1]!, abz = w[b + 2]! - w[a + 2]!;
      const acx = w[c]! - w[a]!, acy = w[c + 1]! - w[a + 1]!, acz = w[c + 2]! - w[a + 2]!;
      let nx = aby * acz - abz * acy, ny = abz * acx - abx * acz, nz = abx * acy - aby * acx;
      if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      n[a] = n[a]! + nx; n[a + 1] = n[a + 1]! + ny; n[a + 2] = n[a + 2]! + nz;
      n[b] = n[b]! + nx; n[b + 1] = n[b + 1]! + ny; n[b + 2] = n[b + 2]! + nz;
      n[c] = n[c]! + nx; n[c + 1] = n[c + 1]! + ny; n[c + 2] = n[c + 2]! + nz;
    }
    for (let i = 0; i < n.length; i += 3) {
      const len = Math.hypot(n[i]!, n[i + 1]!, n[i + 2]!) || 1;
      n[i] = n[i]! / len; n[i + 1] = n[i + 1]! / len; n[i + 2] = n[i + 2]! / len;
    }
  }

  /** Mecha lateral (ou franja) interpolada ao longo do fio. */
  private strand(frame: Readonly<PresencaQuadro>, chain: number, t: number, axis: number) {
    const s = t * (PONTOS_MECHA - 1), i = Math.min(PONTOS_MECHA - 2, Math.floor(s)), f = s - i;
    const o = chain * PONTOS_MECHA * 2 + i * 2 + axis;
    return frame.mechas[o]! * (1 - f) + frame.mechas[o + 2]! * f;
  }

  update(frame: Readonly<PresencaQuadro>, eyes: Float32Array, mouthEmotion: Float32Array, speech: Float32Array, blink: readonly number[], moving: boolean) {
    this.pose(frame, eyes, mouthEmotion, speech, blink, moving);
    this.computeNormals();
    for (let i = 0; i < this.count; i++) this.vertices[i * 4 + 3] = this.lightAt(i) - this.restLight[i]!;
    return this.vertices;
  }

  private pose(frame: Readonly<PresencaQuadro> | null, eyes: Float32Array, mouthEmotion: Float32Array, speech: Float32Array, blink: readonly number[], moving: boolean) {
    const live = moving && !!frame;
    const mouthTotal = speech.reduce((a, b) => a + b, 0);
    const mouthStrength = clamp(mouthTotal / .55);
    const sources = [2, 1, 3, 4];
    const head = frame?.cabeca ?? { x: 0, y: 0, z: 0 };
    const yaw = live ? head.x : 0, pitch = live ? head.y : 0, roll = live ? head.z : 0;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    const smirkSigned = live ? frame!.tracos.sorriso : 0;
    const breath = live ? frame!.respiracao : 0;
    const body = live ? frame!.corpo : { x: 0, y: 0, frente: 0 };
    for (let i = 0; i < this.count; i++) {
      const k = i * 3, m = i * 6, v = i * 4, r = i * 8;
      const bx = this.base[k]!, by = this.base[k + 1]!;
      let x = bx, y = by;
      const face = this.masks[m]!, mouth = this.masks[m + 1]!, upper = this.masks[m + 4]!;
      // Mesma topologia para toda pose. Os olhos e a boca têm tempos próprios:
      // a região de cima usa a emoção dos olhos, a de baixo a da boca.
      const smirk = live ? Math.abs(smirkSigned) * .46 * clamp(.5 + (bx - .515) * Math.sign(smirkSigned) * 18) * (1 - upper) : 0;
      let total = smirk;
      for (let f = 0; f < 4; f++) total += Math.max(0, eyes[f]! * upper + mouthEmotion[f]! * (1 - upper));
      for (let f = 0; f < 4; f++) {
        const e = eyes[f]! * upper + mouthEmotion[f]! * (1 - upper) + (f === 0 ? smirk : 0);
        const w = e / Math.max(1, total) * face * (1 - mouth * mouthStrength);
        x += this.morph[sources[f]!]![i * 2]! * w;
        y += this.morph[sources[f]!]![i * 2 + 1]! * w;
      }
      if (mouthTotal > .0001) for (let f = 0; f < 6; f++) {
        const w = speech[f]! / mouthTotal * mouthStrength * mouth;
        x += this.morph[f + 6]![i * 2]! * w;
        y += this.morph[f + 6]![i * 2 + 1]! * w;
      }
      // A pálpebra em si é desenhada no shader. Aqui só a pele em volta (sobrancelha,
      // bochecha) acompanha um pouco a pose de olhos fechados; a abertura do olho
      // não é esmagada.
      const lids = Math.max(blink[0]! * this.masks[m + 2]! * this.masks[m + 5]!, blink[1]! * this.masks[m + 3]! * this.masks[m + 5]!) * .35;
      x += this.morph[5]![i * 2]! * lids;
      y += this.morph[5]![i * 2 + 1]! * lids;
      if (live) {
        for (let e = 0; e < 2; e++) y -= frame!.sobrancelhas[e]! * .012 * falloff(bx, by, eyeCenters[e]!.x, eyeCenters[e]!.y - .055, .1, .045);
        // Leve biquinho com cantos abaixados; a fala tem prioridade na mandíbula.
        const pout = frame!.tracos.bico * (1 - mouthStrength);
        x += (.515 - bx) * pout * .14 * mouth;
        y += pout * .009 * falloff(bx, by, .515, .59, .11, .04);
      }
      const subject = this.rigging[r]!, headW = this.rigging[r + 1]!, chest = this.rigging[r + 2]!;
      // Espaço do mundo: x para a direita, y para cima, z para a câmera, em
      // larguras de imagem, com origem no topo do pescoço.
      const z0 = this.base[k + 2]! * DEPTH - PIVOT.z;
      let X = x - .5, Y = PIVOT.y - y, Z = z0;
      const restX = X, restY = Y, restZ = Z;
      if (live && subject > .001) {
        // Crânio: guinada, arfagem e rolagem, em volta do pescoço.
        const rx = X * cy + Z * sy, rz = -X * sy + Z * cy;
        const ry = Y * cp - rz * sp, dz = Y * sp + rz * cp;
        const hx = rx * cr - ry * sr, hy = rx * sr + ry * cr;
        X += (hx - X) * headW; Y += (hy - Y) * headW; Z += (dz - Z) * headW;
        // Peito respira (sobe), a cabeça vai junto um pouco; nada é escalado.
        Y += (breath * .0042 * chest + breath * .0016 * headW - body.y) * subject;
        X += body.x * subject;
        // Inclinação a partir do quadril: quanto mais alto, mais perto da câmera.
        const lean = body.frente * subject * (.3 + .7 * clamp(1 - by));
        Z += lean * 2.6; Y -= lean * .12;
      }
      const s0 = CAMERA / (CAMERA - restZ), s1 = CAMERA / (CAMERA - Z);
      x += X * s1 - restX * s0;
      y -= Y * s1 - restY * s0;
      if (live && subject > .001) {
        // Mechas: desvio da forma rígida vindo da física, maior na ponta.
        const hair = this.rigging[r + 3]!, bangs = this.rigging[r + 4]!, t = this.rigging[r + 5]!;
        if (hair > .01) {
          const a = this.rigging[r + 6]!, mix = this.rigging[r + 7]!;
          const w = hair * subject * smooth(0, .35, t);
          x += (this.strand(frame!, a, t, 0) * (1 - mix) + this.strand(frame!, a + 1, t, 0) * mix) * w;
          y += (this.strand(frame!, a, t, 1) * (1 - mix) + this.strand(frame!, a + 1, t, 1) * mix) * w * .5;
        }
        if (bangs > .01) {
          const w = bangs * subject * t * t;
          x += this.strand(frame!, 4, t, 0) * w * (1 + (bx - .5) * 1.5);
          y += this.strand(frame!, 4, t, 1) * w * .4;
        }
      }
      this.world[k] = X * s1; this.world[k + 1] = Y * s1; this.world[k + 2] = Z;
      this.vertices[v] = (x - .5) * 2.04;
      this.vertices[v + 1] = (.5 - y) * 2.04;
      // Fundo bem atrás; a personagem ocupa a profundidade da cabeça.
      this.vertices[v + 2] = subject > .5 ? clamp(.5 - Z * .8, .02, .98) : .99;
    }
  }
}
