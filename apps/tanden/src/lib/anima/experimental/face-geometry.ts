import type { PresencaQuadro } from '@tanden/core';
import rig from './face-rig.json';

const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
export function falloff(x: number, y: number, cx: number, cy: number, rx: number, ry: number) {
  const r = Math.hypot((x - cx) / rx, (y - cy) / ry);
  const t = clamp((r - .55) / .55);
  return 1 - t * t * (3 - 2 * t);
}
export const eyeCenters = rig.eyes.map(eye => ({
  x: (rig.positions[eye[0] * 3] + rig.positions[eye[1] * 3]) / 2,
  y: (rig.positions[eye[2] * 3 + 1] + rig.positions[eye[3] * 3 + 1]) / 2,
}));

/** Malha com profundidade e UVs registrados por anatomia, sem troca de quadros. */
export class FaceGeometry {
  readonly count = rig.positions.length / 3;
  readonly vertices = new Float32Array(this.count * 6);
  readonly uv = new Float32Array(this.count * 24);
  readonly triangles = new Uint16Array(rig.triangles);
  private readonly masks = new Float32Array(this.count * 5);
  private readonly morph = rig.morph.map(m => new Float32Array(m));
  private readonly base = new Float32Array(rig.positions);

  constructor() {
    for (let i = 0; i < this.count; i++) {
      const x = this.base[i * 3], y = this.base[i * 3 + 1];
      for (let f = 0; f < 12; f++) {
        this.uv[i * 24 + f * 2] = rig.uv[f][i * 2];
        this.uv[i * 24 + f * 2 + 1] = rig.uv[f][i * 2 + 1];
      }
      this.masks[i * 5] = falloff(x, y, .51, .46, .25, .29);
      this.masks[i * 5 + 1] = falloff(x, y, .515, .572, .17, .155);
      for (let e = 0; e < 2; e++) this.masks[i * 5 + 2 + e] = falloff(x, y, eyeCenters[e].x, eyeCenters[e].y, .095, .068);
      this.masks[i * 5 + 4] = 1 - clamp((y - .62) / .27);
    }
  }

  update(frame: Readonly<PresencaQuadro>, emotions: Float32Array, speech: Float32Array, blink: readonly number[], moving: boolean) {
    const mouthTotal = speech.reduce((a, b) => a + b, 0);
    const mouthStrength = clamp(mouthTotal / .55);
    const { cabeca: head, corpo: body, cabelo: hair } = frame;
    const yaw = moving ? head.x : 0, pitch = moving ? head.y : 0, roll = moving ? head.z : 0;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    for (let i = 0; i < this.count; i++) {
      const k = i * 3, m = i * 5, v = i * 6;
      const bx = this.base[k], by = this.base[k + 1];
      let x = bx, y = by, z = this.base[k + 2];
      const face = this.masks[m], mouth = this.masks[m + 1];
      // Mesma topologia para toda pose: a textura de cada expressão acompanha
      // seus próprios pontos, em vez de sobrepor bocas e olhos diferentes.
      const sources = [2, 1, 3, 4];
      for (let f = 0; f < 4; f++) {
        const w = emotions[f] * face * (1 - mouth * mouthStrength);
        x += this.morph[sources[f]][i * 2] * w;
        y += this.morph[sources[f]][i * 2 + 1] * w;
      }
      if (mouthTotal > .0001) for (let f = 0; f < 6; f++) {
        const w = speech[f] / mouthTotal * mouthStrength * mouth;
        x += this.morph[f + 6][i * 2] * w;
        y += this.morph[f + 6][i * 2 + 1] * w;
      }
      const lids = Math.max(blink[0] * this.masks[m + 2], blink[1] * this.masks[m + 3]);
      x += this.morph[5][i * 2] * lids;
      y += this.morph[5][i * 2 + 1] * lids;
      if (moving) {
        for (let e = 0; e < 2; e++) y -= frame.sobrancelhas[e] * .012 * falloff(bx, by, eyeCenters[e].x, eyeCenters[e].y - .055, .1, .045);
      }
      const headWeight = this.masks[m + 4];
      // Eixos do crânio em torno da base do pescoço; o torso segue com atraso.
      const px = (x - .5) * 2, py = (.62 - y) * 2;
      const rx = px * cy + z * sy;
      const rz = -px * sy + z * cy;
      const ry = py * cp - rz * sp;
      const depth = py * sp + rz * cp;
      x += ((rx * cr - ry * sr) / 2 + .5 - x) * headWeight;
      y += (.62 - (rx * sr + ry * cr) / 2 - y) * headWeight;
      z += (depth - z) * headWeight;
      if (moving) {
        const edge = Math.sin(Math.PI * bx) * Math.sin(Math.PI * by);
        const locks = (1 - face) * clamp((Math.abs(bx - .5) - .13) * 8) * edge;
        x += (hair.x * .7 + Math.sin(by * 13 + frame.tempo * .73) * .002) * locks;
        y += hair.y * locks;
        x += body.x * edge;
        y += body.y * edge * (1 - headWeight * .7);
        const lean = body.frente * edge;
        x = .5 + (x - .5) * (1 + lean);
        y = .45 + (y - .45) * (1 + lean);
        z += lean;
      }
      this.vertices[v] = (x - .5) * 2.04;
      this.vertices[v + 1] = (.5 - y) * 2.04;
      this.vertices[v + 2] = z;
      this.vertices[v + 3] = this.vertices[v + 4] = this.vertices[v + 5] = 0;
    }
    // Normais suaves recalculadas para a luz reagir à rotação e à mandíbula.
    for (let i = 0; i < this.triangles.length; i += 3) {
      const a = this.triangles[i] * 6, b = this.triangles[i + 1] * 6, c = this.triangles[i + 2] * 6;
      const abx = this.vertices[b] - this.vertices[a], aby = this.vertices[b + 1] - this.vertices[a + 1], abz = this.vertices[b + 2] - this.vertices[a + 2];
      const acx = this.vertices[c] - this.vertices[a], acy = this.vertices[c + 1] - this.vertices[a + 1], acz = this.vertices[c + 2] - this.vertices[a + 2];
      let nx = aby * acz - abz * acy, ny = abz * acx - abx * acz, nz = abx * acy - aby * acx;
      if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      for (const j of [a, b, c]) { this.vertices[j + 3] += nx; this.vertices[j + 4] += ny; this.vertices[j + 5] += nz; }
    }
    return this.vertices;
  }
}
