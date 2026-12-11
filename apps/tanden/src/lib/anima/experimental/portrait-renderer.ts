import { PresencaAnima, type Gesto, type PresencaQuadro } from '@tanden/core';
import { FaceGeometry, eyeCenters } from './face-geometry';
import { vertexSource, fragmentSource } from './face-shaders';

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
}

/** Uma atuação compartilhada entre o widget e o retrato da conversa. */
export class PortraitActor {
  private director = new PresencaAnima(Math.floor(Math.random() * 0xffffffff));
  private previous = 0;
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
const sharedActor = new PortraitActor();

/** Os modelos de visão não fazem parte do app: só a malha preparada e as artes. */
export function createPortraitRenderer(canvas: HTMLCanvasElement, image: HTMLImageElement, speechImage: HTMLImageElement, actor = sharedActor) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: true, depth: true, powerPreference: 'low-power' });
  if (!gl) return null;
  const shaders: WebGLShader[] = [], buffers: WebGLBuffer[] = [], textures: WebGLTexture[] = [];
  const program = gl.createProgram();
  const dispose = () => {
    textures.forEach(t => gl.deleteTexture(t)); buffers.forEach(b => gl.deleteBuffer(b));
    shaders.forEach(s => gl.deleteShader(s)); gl.deleteProgram(program);
  };
  try {
    if (!program) throw new Error('Sem recursos para o retrato.');
    const compile = (kind: number, source: string) => {
      const shader = gl.createShader(kind);
      if (!shader) throw new Error('Não foi possível preparar a malha.');
      shaders.push(shader); gl.shaderSource(shader, source); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader incompatível.');
      gl.attachShader(program, shader);
    };
    compile(gl.VERTEX_SHADER, vertexSource); compile(gl.FRAGMENT_SHADER, fragmentSource);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Malha incompatível.');
    gl.useProgram(program);
    const geometry = new FaceGeometry();
    const buffer = (target: number, data: Float32Array | Uint16Array, usage: number) => {
      const b = gl.createBuffer(); if (!b) throw new Error('Sem memória para a malha.');
      buffers.push(b); gl.bindBuffer(target, b); gl.bufferData(target, data, usage); return b;
    };
    const attribute = (name: string, size: number, stride: number, offset: number) => {
      const location = gl.getAttribLocation(program, name);
      if (location < 0) return;
      gl.enableVertexAttribArray(location); gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset);
    };
    buffer(gl.ARRAY_BUFFER, geometry.uv, gl.STATIC_DRAW);
    ['uv01', 'uv23', 'uv45', 'uv67', 'uv89', 'uvAB'].forEach((name, i) => attribute(name, 4, 96, i * 16));
    const vertices = buffer(gl.ARRAY_BUFFER, geometry.vertices, gl.DYNAMIC_DRAW);
    attribute('position', 3, 24, 0); attribute('normal', 3, 24, 12);
    buffer(gl.ELEMENT_ARRAY_BUFFER, geometry.triangles, gl.STATIC_DRAW);
    [image, speechImage].forEach((img, i) => {
      const texture = gl.createTexture(); if (!texture) throw new Error('Sem memória para a textura.');
      textures.push(texture); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.uniform1i(gl.getUniformLocation(program, i ? 'articulation' : 'atlas'), i);
    });
    const names = ['emotions', 'speechA', 'speechB', 'lids', 'gaze', 'time', 'pupil', 'thinking', 'crying', 'motion', 'eyes'];
    const uniforms = Object.fromEntries(names.map(n => [n, gl.getUniformLocation(program, n)]));
    gl.uniform4f(uniforms.eyes, eyeCenters[0].x, eyeCenters[0].y, eyeCenters[1].x, eyeCenters[1].y);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clearColor(.063, .035, .059, 1);
    canvas.dataset.rigVertices = String(geometry.count);
    const emotions = new Float32Array(4), speech = new Float32Array(6);
    return {
      draw(now: number, input: PortraitState) {
        const frame = actor.sample(now, input);
        emotions.set(input.motion ? frame.emocao : [+(expressionFrame(input.gesto) === 2), +(expressionFrame(input.gesto) === 1), +(expressionFrame(input.gesto) === 3), +(expressionFrame(input.gesto) === 4)]);
        const sum = emotions.reduce((a, b) => a + b, 0);
        if (sum > 1) for (let i = 0; i < emotions.length; i++) emotions[i] /= sum;
        speech.set(input.motion ? frame.boca : [0, 0, 0, 0, 0, 0]);
        const blink = input.motion ? frame.palpebras : [0, 0];
        const data = geometry.update(frame, emotions, speech, blink, input.motion);
        gl.bindBuffer(gl.ARRAY_BUFFER, vertices); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
        gl.viewport(0, 0, canvas.width, canvas.height); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.uniform4fv(uniforms.emotions, emotions);
        gl.uniform4fv(uniforms.speechA, speech.subarray(0, 4)); gl.uniform2fv(uniforms.speechB, speech.subarray(4));
        gl.uniform2f(uniforms.lids, blink[0], blink[1]);
        gl.uniform2f(uniforms.gaze, input.motion ? frame.olhar.x : 0, input.motion ? frame.olhar.y : 0);
        gl.uniform1f(uniforms.time, frame.tempo);
        gl.uniform1f(uniforms.pupil, input.motion ? frame.pupila : 1);
        gl.uniform1f(uniforms.thinking, +(input.thinking || input.gesto === 'processando'));
        gl.uniform1f(uniforms.crying, +(input.crying || input.gesto === 'triste'));
        gl.uniform1f(uniforms.motion, +input.motion);
        gl.drawElements(gl.TRIANGLES, geometry.triangles.length, gl.UNSIGNED_SHORT, 0);
        canvas.dataset.action = frame.acao;
        canvas.dataset.sequence = String(frame.sequencia);
        return frame;
      },
      dispose,
    };
  } catch (error) {
    console.warn('Ânima: usando retrato estático.', error);
    dispose(); return null;
  }
}
