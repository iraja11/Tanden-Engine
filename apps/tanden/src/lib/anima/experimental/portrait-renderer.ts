import { PresencaAnima, type Gesto, type PresencaQuadro, type PresencaReacao } from '@tanden/core';
import { FaceGeometry, eyeCenters, eyelids } from './face-geometry';
import { vertexSource, fragmentSource, backgroundVertex, backgroundFragment } from './face-shaders';

export const EXPRESSIONS = [
  { gesto: 'neutro', label: 'Atenta', frame: 0 },
  { gesto: 'corada', label: 'Cúmplice', frame: 1 },
  { gesto: 'sorriso', label: 'Sem filtro', frame: 2 },
  { gesto: 'raiva', label: 'Severa', frame: 3 },
  { gesto: 'triste', label: 'Vulnerável', frame: 4 },
  { gesto: 'processando', label: 'Sintética', frame: 0 },
] as const satisfies ReadonlyArray<{ gesto: Gesto; label: string; frame: number }>;

export function expressionFrame(gesto: Gesto): number {
  if (gesto === 'feliz' || gesto === 'sorriso') return 2;
  if (gesto === 'corada' || gesto === 'coracao') return 1;
  if (gesto === 'raiva' || gesto === 'olhar') return 3;
  if (gesto === 'triste' || gesto === 'tonta') return 4;
  return 0;
}

export interface PortraitState {
  gesto: Gesto; x: number; y: number; blink: boolean;
  speaking: boolean; thinking: boolean; reading: boolean; focused: boolean;
  crying: boolean; motion: boolean; text: string; intensity: number;
  atmosphere?: number;
}

/** Uma atuação compartilhada entre o widget e o retrato da conversa. */
export class PortraitActor {
  private director = new PresencaAnima(Math.floor(Math.random() * 0xffffffff));
  private previous = 0;
  react(reaction: PresencaReacao) { return this.director.reagir(reaction); }
  sample(now: number, input: PortraitState): Readonly<PresencaQuadro> {
    const elapsed = this.previous ? now - this.previous : 16;
    if (input.motion) this.previous = now;
    return this.director.advance(elapsed > 250 ? 0 : elapsed / 1000, {
      gesto: input.gesto, olhar: { x: input.x / 2.6, y: input.y / 2.6 },
      foco: input.focused, lendo: input.reading, pensando: input.thinking || input.gesto === 'processando',
      falando: input.speaking, texto: input.text, intensidade: input.intensity,
    }, input.motion);
  }
}
export const sharedActor = new PortraitActor();

export interface PortraitImages {
  atlas: HTMLImageElement; articulation: HTMLImageElement;
  /** Silhueta da personagem (alfa) e fundo limpo, de `scripts/anima-visual/regioes.py`. */
  matte: HTMLImageElement; plate: HTMLImageElement;
}

/** Os modelos de visão não fazem parte do app: só a malha preparada e as artes. */
export function createPortraitRenderer(canvas: HTMLCanvasElement, images: PortraitImages, actor = sharedActor) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: true, depth: true, powerPreference: 'low-power' });
  if (!gl) return null;
  const shaders: WebGLShader[] = [], buffers: WebGLBuffer[] = [], textures: WebGLTexture[] = [], programs: WebGLProgram[] = [];
  const dispose = () => {
    textures.forEach(t => gl.deleteTexture(t)); buffers.forEach(b => gl.deleteBuffer(b));
    shaders.forEach(s => gl.deleteShader(s)); programs.forEach(p => gl.deleteProgram(p));
  };
  try {
    const link = (vertex: string, fragment: string) => {
      const program = gl.createProgram();
      if (!program) throw new Error('Sem recursos para o retrato.');
      programs.push(program);
      for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
        const shader = gl.createShader(kind);
        if (!shader) throw new Error('Não foi possível preparar a malha.');
        shaders.push(shader); gl.shaderSource(shader, source); gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader incompatível.');
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Malha incompatível.');
      return program;
    };
    const program = link(vertexSource, fragmentSource);
    const backdrop = link(backgroundVertex, backgroundFragment);
    const geometry = new FaceGeometry();
    const buffer = (target: number, data: Float32Array | Uint16Array, usage: number) => {
      const b = gl.createBuffer(); if (!b) throw new Error('Sem memória para a malha.');
      buffers.push(b); gl.bindBuffer(target, b); gl.bufferData(target, data, usage); return b;
    };
    const attribute = (prog: WebGLProgram, name: string, size: number, stride: number, offset: number) => {
      const location = gl.getAttribLocation(prog, name);
      if (location < 0) return -1;
      gl.enableVertexAttribArray(location); gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset);
      return location;
    };
    const uvBuffer = buffer(gl.ARRAY_BUFFER, geometry.uv, gl.STATIC_DRAW);
    const vertices = buffer(gl.ARRAY_BUFFER, geometry.vertices, gl.DYNAMIC_DRAW);
    const quad = buffer(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const indices = buffer(gl.ELEMENT_ARRAY_BUFFER, geometry.triangles, gl.STATIC_DRAW);
    const sources = [images.atlas, images.articulation, images.matte, images.plate];
    sources.forEach((img, i) => {
      const texture = gl.createTexture(); if (!texture) throw new Error('Sem memória para a textura.');
      textures.push(texture); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    });
    gl.useProgram(program);
    ['atlas', 'articulation', 'matte'].forEach((name, i) => gl.uniform1i(gl.getUniformLocation(program, name), i));
    const names = ['emotionsEyes', 'emotionsMouth', 'speechA', 'speechB', 'lids', 'gaze', 'time', 'pupil', 'thinking', 'crying', 'motion', 'eyes', 'traits', 'glow', 'atmosphere', 'resolution', 'lidArc', 'lidCornersL', 'lidCornersR', 'lidShapeL', 'lidShapeR'];
    const uniforms = Object.fromEntries(names.map(n => [n, gl.getUniformLocation(program, n)]));
    gl.uniform4f(uniforms.eyes!, eyeCenters[0]!.x, eyeCenters[0]!.y, eyeCenters[1]!.x, eyeCenters[1]!.y);
    gl.uniform4fv(uniforms.lidCornersL!, eyelids[0]!.corners); gl.uniform4fv(uniforms.lidCornersR!, eyelids[1]!.corners);
    gl.uniform4fv(uniforms.lidShapeL!, eyelids[0]!.shape); gl.uniform4fv(uniforms.lidShapeR!, eyelids[1]!.shape);
    gl.uniform2f(uniforms.lidArc!, eyelids[0]!.lash, eyelids[1]!.lash);
    gl.useProgram(backdrop);
    gl.uniform1i(gl.getUniformLocation(backdrop, 'plate'), 3);
    const back = Object.fromEntries(['time', 'motion', 'glow', 'atmosphere', 'drift'].map(n => [n, gl.getUniformLocation(backdrop, n)]));
    const corner = gl.getAttribLocation(backdrop, 'corner');
    const meshAttributes: number[] = [];
    gl.depthFunc(gl.LEQUAL); gl.clearColor(.063, .035, .059, 1);
    canvas.dataset.rigVertices = String(geometry.count);
    const eyes = new Float32Array(4), mouth = new Float32Array(4), speech = new Float32Array(6);
    const still = new Float32Array(4);
    return {
      draw(now: number, input: PortraitState) {
        const frame = actor.sample(now, input);
        const live = input.motion;
        const pose = expressionFrame(input.gesto);
        still.set([+(pose === 2), +(pose === 1), +(pose === 3), +(pose === 4)]);
        eyes.set(live ? frame.emocaoOlhos : still);
        mouth.set(live ? frame.emocaoBoca : still);
        for (const e of [eyes, mouth]) {
          const sum = e.reduce((a, b) => a + Math.max(0, b), 0);
          if (sum > 1) for (let i = 0; i < e.length; i++) e[i] = e[i]! / sum;
        }
        speech.set(live ? frame.boca : [0, 0, 0, 0, 0, 0]);
        const blink = live ? frame.palpebras : [0, 0];
        const data = geometry.update(frame, eyes, mouth, speech, blink, live);
        gl.viewport(0, 0, canvas.width, canvas.height); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        const glow = live ? frame.luz : 0, atmosphere = input.atmosphere ?? .65;

        // 1. Fundo limpo, parado, com poeira e uma paralaxe mínima do corpo.
        gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(false);
        gl.useProgram(backdrop);
        meshAttributes.forEach(l => gl.disableVertexAttribArray(l)); meshAttributes.length = 0;
        gl.bindBuffer(gl.ARRAY_BUFFER, quad);
        gl.enableVertexAttribArray(corner); gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 8, 0);
        gl.uniform1f(back.time!, frame.tempo); gl.uniform1f(back.motion!, +live);
        gl.uniform1f(back.glow!, glow); gl.uniform1f(back.atmosphere!, atmosphere);
        gl.uniform2f(back.drift!, live ? -frame.corpo.x * .25 - frame.cabeca.x * .004 : 0, live ? frame.cabeca.y * .003 : 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disableVertexAttribArray(corner);

        // 2. A personagem, recortada pela silhueta, por cima.
        gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(program);
        gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
        ['uv01', 'uv23', 'uv45', 'uv67', 'uv89', 'uvAB'].forEach((name, i) => meshAttributes.push(attribute(program, name, 4, 96, i * 16)));
        gl.bindBuffer(gl.ARRAY_BUFFER, vertices); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
        meshAttributes.push(attribute(program, 'position', 4, 16, 0));
        for (let i = meshAttributes.length - 1; i >= 0; i--) if (meshAttributes[i]! < 0) meshAttributes.splice(i, 1);
        gl.uniform4fv(uniforms.emotionsEyes!, eyes);
        gl.uniform4fv(uniforms.emotionsMouth!, mouth);
        gl.uniform4fv(uniforms.speechA!, speech.subarray(0, 4)); gl.uniform2fv(uniforms.speechB!, speech.subarray(4));
        gl.uniform2f(uniforms.lids!, blink[0]!, blink[1]!);
        gl.uniform2f(uniforms.gaze!, live ? frame.olhar.x : 0, live ? frame.olhar.y : 0);
        gl.uniform1f(uniforms.time!, frame.tempo);
        gl.uniform1f(uniforms.pupil!, live ? frame.pupila : 1);
        gl.uniform1f(uniforms.thinking!, +(input.thinking || input.gesto === 'processando'));
        gl.uniform1f(uniforms.crying!, +(input.crying || input.gesto === 'triste'));
        gl.uniform1f(uniforms.motion!, +live);
        const traits = frame.tracos;
        gl.uniform4f(uniforms.traits!, live ? traits.sorriso : 0, live ? traits.bico : 0, live ? traits.rubor : 0, live ? traits.tensao : 0);
        gl.uniform1f(uniforms.glow!, glow);
        gl.uniform1f(uniforms.atmosphere!, atmosphere);
        gl.uniform2f(uniforms.resolution!, canvas.width, canvas.height);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
        gl.drawElements(gl.TRIANGLES, geometry.triangles.length, gl.UNSIGNED_SHORT, 0);
        canvas.dataset.action = frame.acao;
        canvas.dataset.sequence = String(frame.sequencia);
        canvas.dataset.reaction = frame.reacao ?? 'repouso';
        canvas.dataset.phase = frame.fase;
        return frame;
      },
      dispose,
    };
  } catch (error) {
    console.warn('Ânima: usando retrato estático.', error);
    dispose(); return null;
  }
}
