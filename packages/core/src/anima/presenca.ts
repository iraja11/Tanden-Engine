import type { Gesto } from './estado';
import { MECHAS, Mecha, PONTOS_MECHA, ruido } from './presenca-fisica';
import { atuarReacao, REACOES_PRESENCA, type PresencaFase, type PresencaReacao } from './presenca-reacoes';
export { REACOES_PRESENCA } from './presenca-reacoes';
export type { PresencaFase, PresencaReacao } from './presenca-reacoes';
export { MECHAS, PONTOS_MECHA, ruido, type MechaDesenho } from './presenca-fisica';

/** Atuação corporal, independente de tela, relógio global ou armazenamento. */
export type PresencaAcao = 'observar' | 'aproximar' | 'desviar' | 'inclinar' | 'sorrir' | 'conferir' | 'suspirar' | 'encarar' | 'escutar';
export interface PresencaEntrada {
  gesto: Gesto;
  olhar: { x: number; y: number };
  foco: boolean;
  lendo: boolean;
  pensando: boolean;
  falando: boolean;
  texto: string;
  intensidade: number;
}
export interface PresencaQuadro {
  acao: PresencaAcao;
  sequencia: number;
  tempo: number;
  cabeca: { x: number; y: number; z: number };
  olhar: { x: number; y: number };
  corpo: { x: number; y: number; frente: number };
  cabelo: { x: number; y: number };
  palpebras: [number, number];
  sobrancelhas: [number, number];
  /** alegria, cumplicidade, tensão, tristeza; intensidades combináveis */
  emocao: [number, number, number, number];
  /** A mesma emoção por região: os olhos chegam primeiro, a boca depois e passa do ponto. */
  emocaoOlhos: [number, number, number, number];
  emocaoBoca: [number, number, number, number];
  /** Desvio de cada mecha em relação à forma rígida: [mecha][ponto][x, y], no espaço da imagem. */
  mechas: number[];
  /** A, O/U, E/I, M/P/B, F/V, repouso entreaberto */
  boca: [number, number, number, number, number, number];
  respiracao: number;
  pupila: number;
  reacao: PresencaReacao | null;
  fase: PresencaFase;
  /** Sorriso lateral assinado, biquinho, rubor e tensão da cena. */
  tracos: { sorriso: number; bico: number; rubor: number; tensao: number };
  luz: number;
  impacto: number;
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, Number.isFinite(x) ? x : 0));
const smooth = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const ACTIONS: readonly PresencaAcao[] = ['observar', 'aproximar', 'desviar', 'inclinar', 'sorrir', 'conferir', 'suspirar', 'encarar', 'escutar'];
const STEP = 1 / 120;
interface Muscle { p: number; v: number }
interface Syllable { shape: number; duration: number; stress: number }

/** Articulação visual aproximada do português, sem fingir sincronização de áudio. */
function articulation(text: string): Syllable[] {
  return [...text.slice(0, 4000).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()].map(c => {
    if (/[.!?…]/.test(c)) return { shape: -1, duration: .28, stress: 0 };
    if (/[,;:\s]/.test(c)) return { shape: -1, duration: c.trim() ? .17 : .065, stress: 0 };
    const shape = /a/.test(c) ? 0 : /[ou]/.test(c) ? 1 : /[ei]/.test(c) ? 2 : /[mpb]/.test(c) ? 3 : /[fv]/.test(c) ? 4 : 5;
    return { shape, duration: shape < 3 ? .105 : .065, stress: shape < 3 ? .85 : .55 };
  });
}

export function duracaoFalaVisual(text: string): number {
  return articulation(text).reduce((total, syllable) => total + syllable.duration, 0);
}

/**
 * Diretor com passo fixo, sorteio reprodutível e memória das últimas ações.
 * Chamadas pausadas não consomem o tempo: a volta da aba não acumula movimentos.
 */
export class PresencaAnima {
  private seed: number;
  private time = 0;
  private carry = 0;
  private muscles = new Map<string, Muscle>();
  private history: PresencaAcao[] = [];
  private action: PresencaAcao = 'observar';
  private actionStart = 0;
  private actionDuration = 4;
  private strength = .7;
  private direction = 1;
  private sequence = 0;
  private nextSaccade = .4;
  private nextBlink = 2;
  private blinkStart = -10;
  private blinkDuration = .16;
  private blinkSide = 0;
  private doubleBlink = false;
  private eyeTarget = { x: 0, y: 0 };
  private previousEye = { x: 0, y: 0 };
  private previousPointer = { x: 0, y: 0 };
  private stillPointer = 0;
  private surprise = 0;
  private breathPhase = 0;
  private breathPeriod = 4.6;
  private breathDepth = 1;
  private speech: Syllable[] = [];
  private speechText = '';
  private speechIndex = 0;
  private speechElapsed = 0;
  private previousSpeaking = false;
  private previousReading = false;
  private previousFocus = false;
  private previousThinking = false;
  private reaction: PresencaReacao | null = null;
  private reactionStart = -10;
  private reactionDuration = 1;
  private reactionSide = 1;
  private nextReaction = 9;
  private reactionHistory: PresencaReacao[] = [];
  private previousGesture: Gesto = 'neutro';
  private readonly frame: PresencaQuadro = {
    acao: 'observar', sequencia: 0, tempo: 0,
    cabeca: { x: 0, y: 0, z: 0 }, olhar: { x: 0, y: 0 }, corpo: { x: 0, y: 0, frente: 0 },
    cabelo: { x: 0, y: 0 }, palpebras: [0, 0], sobrancelhas: [0, 0], emocao: [0, 0, 0, 0],
    emocaoOlhos: [0, 0, 0, 0], emocaoBoca: [0, 0, 0, 0], mechas: new Array<number>(MECHAS.length * PONTOS_MECHA * 2).fill(0),
    boca: [0, 0, 0, 0, 0, 0], respiracao: 0, pupila: 1,
    reacao: null, fase: 'repouso', tracos: { sorriso: 0, bico: 0, rubor: 0, tensao: 0 }, luz: 0, impacto: 0,
  };

  private readonly noise: number;
  private readonly strands = MECHAS.map(d => new Mecha(d));
  private readonly strandOut = new Float64Array(MECHAS.length * PONTOS_MECHA * 2);
  private readonly mouthLag = [0, 0, 0, 0];
  private expressionTarget = [0, 0, 0, 0];
  private lastAccent = -10;

  constructor(seed = 1) { this.seed = seed >>> 0 || 1; this.noise = this.seed ^ 0x5bd1e995; }

  /** Uma nova intenção interrompe a anterior; o intervalo evita tremores por cliques repetidos. */
  reagir(reaction: PresencaReacao): boolean {
    if (this.time - this.reactionStart < .65) return false;
    this.reaction = reaction;
    this.reactionStart = this.time;
    this.reactionDuration = REACOES_PRESENCA.find(r => r.id === reaction)!.duracao;
    this.reactionSide = this.random() > .5 ? 1 : -1;
    this.nextReaction = this.time + this.reactionDuration + this.range(8, 17);
    this.reactionHistory = [...this.reactionHistory.slice(-2), reaction];
    return true;
  }

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  private range(min: number, max: number) { return min + this.random() * (max - min); }
  private muscle(key: string, target: number, stiffness = 65, damping = 15) {
    let m = this.muscles.get(key);
    if (!m) { m = { p: 0, v: 0 }; this.muscles.set(key, m); }
    m.v += ((target - m.p) * stiffness - m.v * damping) * STEP;
    m.p += m.v * STEP;
    return m.p;
  }
  /** Impulso de velocidade num músculo: um "tique" que a mola depois acomoda. */
  private kick(key: string, velocity: number) {
    const m = this.muscles.get(key);
    if (m) m.v += velocity;
  }
  private n(channel: number, rate: number) { return ruido(this.noise, channel, this.time * rate); }

  /**
   * Toda troca forte de expressão tem um acento: uma piscada que esconde a
   * troca dos olhos e um pequeno movimento de cabeça que a emoção pede.
   */
  private accent(target: number[], lock: boolean) {
    let change = 0;
    for (let i = 0; i < 4; i++) change += Math.abs(target[i]! - this.expressionTarget[i]!);
    this.expressionTarget = target;
    if (change < .45 || this.time - this.lastAccent < .8) return;
    this.lastAccent = this.time;
    if (!lock && this.time - this.blinkStart > .5) this.nextBlink = Math.min(this.nextBlink, this.time + .04);
    let dominant = -1, peak = .3;
    for (let i = 0; i < 4; i++) if (target[i]! > peak) { peak = target[i]!; dominant = i; }
    const side = this.direction;
    if (dominant === 0) { this.kick('headY', -.42); this.kick('headZ', side * .28); this.kick('browL', 2.2); this.kick('browR', 2); }
    else if (dominant === 1) { this.kick('headZ', side * .36); this.kick('headY', .12); this.kick('lean', .08); }
    else if (dominant === 2) { this.kick('headY', .5); this.kick('lean', .16); this.kick('browL', -2.6); this.kick('browR', -2.4); }
    else if (dominant === 3) { this.kick('headY', .22); this.kick('headZ', -side * .2); this.kick('browL', 1.4); this.kick('browR', 1.1); }
    else { this.kick('headY', -.14); this.kick('headX', side * .1); }
  }

  private begin(action: PresencaAcao, duration?: number) {
    this.action = action;
    this.actionStart = this.time;
    this.actionDuration = duration ?? this.range(3.8, action === 'encarar' ? 10 : 7.4);
    this.strength = this.range(.55, 1);
    this.direction = this.random() > .5 ? 1 : -1;
    this.sequence++;
    this.history.push(action);
    this.history = this.history.slice(-3);
  }
  private choose(input: PresencaEntrada) {
    const options = ACTIONS.filter(a => !this.history.includes(a));
    const weights = options.map(a => {
      if (input.pensando) return a === 'desviar' || a === 'conferir' ? 5 : .4;
      if (input.lendo) return a === 'escutar' || a === 'aproximar' ? 5 : .35;
      if (a === 'encarar') return clamp(input.intensidade, 0, 3) * (input.foco ? 2 : .6);
      if (input.foco && (a === 'sorrir' || a === 'inclinar')) return 3;
      return a === 'suspirar' && this.stillPointer > 12 ? 4 : 1;
    });
    let draw = this.random() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < options.length; i++) {
      draw -= weights[i]!;
      if (draw <= 0) { this.begin(options[i]!); return; }
    }
    this.begin(options[0] ?? 'observar');
  }

  advance(seconds: number, input: PresencaEntrada, moving = true): Readonly<PresencaQuadro> {
    if (!moving) return this.frame;
    this.carry += clamp(seconds, 0, .1);
    while (this.carry + 1e-9 >= STEP) { this.tick(input); this.carry -= STEP; }
    return this.frame;
  }

  private tick(input: PresencaEntrada) {
    this.time += STEP;
    const pointer = { x: clamp(input.olhar.x, -1, 1), y: clamp(input.olhar.y, -1, 1) };
    const movement = Math.hypot(pointer.x - this.previousPointer.x, pointer.y - this.previousPointer.y);
    this.previousPointer = pointer;
    this.stillPointer = movement > .006 ? 0 : this.stillPointer + STEP;
    this.surprise = Math.max(this.surprise * .982, movement > .45 ? .65 : 0);
    if (movement > .12 || (input.foco && !this.previousFocus)) this.nextSaccade = Math.min(this.nextSaccade, this.time + .085);
    if (input.lendo && !this.previousReading) this.begin('escutar', this.range(3.5, 6));
    else if (input.pensando && !this.previousThinking) this.begin('desviar', this.range(2, 4));
    else if (input.foco && !this.previousFocus && this.time - this.actionStart > 1.8) this.begin('aproximar', this.range(3, 5));
    else if (this.time - this.actionStart >= this.actionDuration) this.choose(input);
    this.previousReading = input.lendo;
    this.previousFocus = input.foco;
    this.previousThinking = input.pensando;

    if (this.time - this.reactionStart >= this.reactionDuration) this.reaction = null;
    // Mudanças emocionais ganham uma entrada corporal, sem reiniciar a cada quadro.
    if (input.gesto !== this.previousGesture) {
      if (input.gesto === 'coracao' || input.gesto === 'corada') this.reagir('carinho');
      else if (input.gesto === 'olhar' || input.gesto === 'vazia') this.reagir('ameaca');
      else if (input.gesto === 'sorriso') this.reagir('malicia');
      this.previousGesture = input.gesto;
    }
    if (!this.reaction && this.time >= this.nextReaction && !input.falando && !input.lendo && !input.pensando) {
      const choices: PresencaReacao[] = input.gesto === 'raiva' || input.gesto === 'olhar' || input.gesto === 'vazia'
        ? ['ameaca', 'ironia'] : input.gesto === 'triste' || input.gesto === 'tonta' ? []
        : input.foco ? ['ironia', 'malicia', 'manha', 'carinho'] : ['ironia', 'malicia', 'manha', 'riso'];
      const recent = choices.length > 1 ? this.reactionHistory.slice(1 - choices.length) : [];
      const fresh = choices.filter(r => !recent.includes(r));
      if (fresh.length) this.reagir(fresh[Math.floor(this.random() * fresh.length)]!);
      else this.nextReaction = this.time + this.range(7, 12);
    }
    const act = atuarReacao(this.reaction, (this.time - this.reactionStart) / this.reactionDuration, this.reactionSide);
    const energy = .6 + clamp(input.intensidade, 0, 3) * .2;

    const elapsed = this.time - this.actionStart;
    const phase = elapsed / this.actionDuration;
    const envelope = smooth(phase / .2) * (1 - smooth((phase - .78) / .22)) * this.strength;
    const glance = this.action === 'desviar' || this.action === 'conferir';
    const lock = this.action === 'encarar' || input.gesto === 'olhar' || input.gesto === 'vazia';
    if (this.time >= this.nextSaccade) {
      const attention = input.foco || input.lendo || this.stillPointer < 3;
      this.eyeTarget = lock ? { x: 0, y: 0 } : input.lendo ? { x: this.range(-.32, .3), y: .35 }
        : glance ? { x: this.direction * this.range(.3, .85), y: this.range(-.35, .15) }
        : attention ? { x: pointer.x * .75 + this.range(-.05, .05), y: pointer.y * .7 + this.range(-.04, .04) }
        : { x: this.range(-.65, .65), y: this.range(-.35, .35) };
      this.nextSaccade = this.time + this.range(input.lendo ? .14 : .3, lock ? 2.5 : 1.4);
      // Grandes mudanças de olhar costumam vir com uma piscada.
      const jump = Math.hypot(this.eyeTarget.x - this.previousEye.x, this.eyeTarget.y - this.previousEye.y);
      if (jump > .55 && this.time - this.blinkStart > 1.2 && this.random() < .5) this.nextBlink = Math.min(this.nextBlink, this.time + .015);
      this.previousEye = this.eyeTarget;
    }
    // Deriva de fixação: o olho nunca para completamente, nem no olhar fixo.
    const drift = 1 - act.lock * .6;
    const gx = this.muscle('eyeX', this.eyeTarget.x * (1 - act.lock) + this.n(4, 1.7) * .02 * drift, 1000, 58);
    const gy = this.muscle('eyeY', this.eyeTarget.y * (1 - act.lock) - act.tension * .12 + this.n(5, 1.9) * .016 * drift, 1000, 58);
    const tilt = (this.action === 'inclinar' ? .12 : this.action === 'escutar' ? .055 : .025) * this.direction * envelope;
    const nod = input.falando ? this.n(9, 2.3) * .008 : this.action === 'escutar' ? Math.sin(phase * Math.PI * 3) * .027 * envelope : 0;
    // Micromovimento sem período; o olhar fixo aquieta o corpo (fica mais ameaçador).
    const calm = 1 - act.lock * .7;
    const hx = this.muscle('headX', (gx * .23 + (glance ? this.direction * .09 * envelope : 0)) * (1 - act.lock) + act.yaw * energy + this.n(0, .21) * .022 * calm, 26, 10);
    const hy = this.muscle('headY', gy * .14 + nod + (lock ? -.035 * envelope : 0) + act.pitch * energy + this.n(1, .17) * .014 * calm, 32, 11);
    const hz = this.muscle('headZ', tilt * (1 - act.lock) + act.roll * energy + this.n(2, .13) * .02 * calm, 30, 10);
    this.breathPhase += STEP * Math.PI * 2 / this.breathPeriod;
    if (this.breathPhase >= Math.PI * 2) {
      this.breathPhase -= Math.PI * 2;
      this.breathPeriod = this.range(input.falando ? 2.7 : 3.5, 6.2);
      this.breathDepth = this.range(.65, 1.15);
    }
    const breath = Math.sin(this.breathPhase) * this.breathDepth * (this.action === 'suspirar' ? 1 + envelope : 1);

    if (this.time >= this.nextBlink && (!lock || phase > .8) && act.tension < .5) {
      this.blinkStart = this.time;
      this.blinkDuration = this.range(.12, .23);
      this.blinkSide = this.range(-.018, .018);
      const again = !this.doubleBlink && this.random() < .18;
      this.nextBlink = this.time + (again ? .27 : this.range(input.lendo ? 3 : 2.2, input.lendo ? 7 : 6));
      this.doubleBlink = again;
    }
    const blink = (delay: number) => {
      const p = (this.time - this.blinkStart - delay) / this.blinkDuration;
      return p < 0 || p > 1 ? 0 : p < .35 ? smooth(p / .35) : 1 - smooth((p - .35) / .65);
    };
    const happiness = input.gesto === 'sorriso' || input.gesto === 'feliz' ? .85 : 0;
    const affection = input.gesto === 'corada' || input.gesto === 'coracao' ? .8 : 0;
    const anger = input.gesto === 'raiva' ? .9 : input.gesto === 'olhar' ? .5 : 0;
    const sadness = input.gesto === 'triste' || input.gesto === 'tonta' ? .8 : 0;
    const smile = this.action === 'sorrir' ? envelope * .6 : lock ? envelope * .18 : 0;
    const expression = [Math.max(happiness, act.joy), Math.max(affection, smile, act.affection), anger, Math.max(sadness, act.sadness)];
    this.accent(expression, lock);

    if (input.texto !== this.speechText || (input.falando && !this.previousSpeaking)) {
      this.speechText = input.texto;
      this.speech = articulation(input.texto);
      this.speechIndex = 0;
      this.speechElapsed = 0;
    }
    this.previousSpeaking = input.falando;
    let syllable = this.speech[this.speechIndex];
    if (input.falando && syllable) {
      this.speechElapsed += STEP;
      if (this.speechElapsed > syllable.duration) {
        this.speechElapsed -= syllable.duration;
        syllable = this.speech[++this.speechIndex];
        // Batidas da fala: algumas tônicas levam um aceno curto e as
        // sobrancelhas; o fim da frase assenta a cabeça.
        if (syllable && syllable.stress > .8 && this.random() < .3) { this.kick('headY', .09); this.kick('browL', .5); this.kick('browR', .45); }
        else if (syllable && syllable.shape < 0 && syllable.duration > .2) this.kick('headY', .16);
      }
    }
    // Coarticulação: no fim de cada sílaba a boca já começa a próxima forma.
    const next = input.falando && syllable ? this.speech[this.speechIndex + 1] : undefined;
    const ahead = syllable && next ? smooth((this.speechElapsed / syllable.duration - .55) / .45) * .45 : 0;
    const f = this.frame;
    f.acao = this.action; f.sequencia = this.sequence; f.tempo = this.time;
    f.reacao = this.reaction; f.fase = act.fase;
    f.cabeca = { x: hx, y: hy, z: hz };
    f.olhar = { x: gx, y: gy };
    f.corpo = {
      x: this.muscle('bodyX', hx * .1 + this.n(3, .11) * .004, 8, 5),
      y: breath * .004 + act.shoulders * energy,
      frente: this.muscle('lean', (this.action === 'aproximar' ? .065 : lock ? .035 : 0) * envelope + act.lean * energy, 18, 8),
    };
    f.cabelo = { x: this.muscle('hairX', -hx * .18 - hz * .25, 14, 3.7), y: this.muscle('hairY', -hy * .12, 12, 4) };
    // As raízes seguem o crânio (giro em torno do pescoço, paralaxe do giro
    // lateral); as pontas ficam para trás por inércia.
    const cr = Math.cos(hz), sr = Math.sin(hz);
    const wind = this.n(8, .35) * 6e-6 + breath * 1.5e-6;
    MECHAS.forEach((d, i) => {
      const X = d.x - .5, Y = .6 - d.y;
      const rx = .5 + X * cr - Y * sr - hx * .07 + f.corpo.x;
      const ry = .6 - (X * sr + Y * cr) + hy * .05 + f.corpo.y;
      this.strands[i]!.step(rx, ry, hz, wind, this.strandOut, i * PONTOS_MECHA * 2);
    });
    for (let i = 0; i < this.strandOut.length; i++) f.mechas[i] = this.strandOut[i]!;
    // A pálpebra de cima acompanha o olhar para baixo, como num rosto de verdade.
    const lidFollow = clamp(gy, 0, 1) * .3;
    f.palpebras = [
      Math.max(blink(0), clamp(this.muscle('lidL', act.lidL + lidFollow, 130, 22), 0, 1)),
      Math.max(blink(this.blinkSide), clamp(this.muscle('lidR', act.lidR + lidFollow, 130, 22), 0, 1)),
    ];
    f.sobrancelhas = [
      this.muscle('browL', this.surprise * .7 + act.browL + (this.action === 'conferir' ? envelope * .5 : 0) + this.n(6, .5) * .06),
      this.muscle('browR', this.surprise * .5 + act.browR + (this.action === 'inclinar' ? envelope * .4 : 0) + this.n(7, .45) * .06),
    ];
    f.emocao = [this.muscle('happy', expression[0]!), this.muscle('affection', expression[1]!), this.muscle('angry', expression[2]!), this.muscle('sad', expression[3]!)];
    for (let i = 0; i < 4; i++) {
      // Olhos: mola firme, quase sem passar do ponto. Boca: atraso de ~110 ms e
      // mola mais solta, que ultrapassa um pouco o alvo antes de assentar.
      f.emocaoOlhos[i] = clamp(this.muscle(`eyes${i}`, expression[i]!, 120, 17), -.05, 1.1);
      this.mouthLag[i] = this.mouthLag[i]! + (expression[i]! - this.mouthLag[i]!) * (STEP / .11);
      f.emocaoBoca[i] = clamp(this.muscle(`lips${i}`, this.mouthLag[i]!, 60, 9.5), -.05, 1.1);
    }
    for (let i = 0; i < f.boca.length; i++) {
      const rest = i === 0 ? act.jaw : i === 2 ? act.grin : i === 3 ? act.pout * .16 : i === 5 && this.action === 'suspirar' ? envelope * .35 : 0;
      const spoken = (syllable && syllable.shape === i ? syllable.stress * (1 - ahead) : 0) + (next && next.shape === i ? next.stress * ahead : 0);
      const target = input.falando && syllable ? (spoken || (syllable.shape < 0 ? rest : 0)) : rest;
      f.boca[i] = clamp(this.muscle(`mouth${i}`, target, 700, 43), 0, 1);
    }
    f.respiracao = breath;
    f.pupila = 1 + this.muscle('pupil', (input.foco ? .2 : -.06) + act.warmth * .12 - act.tension * .18, 8, 5);
    f.tracos = {
      sorriso: this.muscle('smirk', act.smile), bico: this.muscle('pout', act.pout),
      rubor: this.muscle('warmth', Math.max(act.warmth, affection * .55), 12, 7),
      tensao: this.muscle('tension', act.tension, 18, 8),
    };
    f.luz = this.muscle('glow', act.glow, 24, 9);
    f.impacto = act.impulse;
  }
}
