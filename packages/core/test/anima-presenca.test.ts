import { describe, expect, it } from 'vitest';
import { PresencaAnima, type PresencaEntrada } from '../src/anima/presenca';

const input: PresencaEntrada = { gesto: 'neutro', olhar: { x: 0, y: 0 }, foco: false, lendo: false, pensando: false, falando: false, texto: '', intensidade: 3 };
const snapshot = (actor: PresencaAnima, frames: number, dt: number, value = input) => {
  for (let i = 0; i < frames; i++) actor.advance(dt, value);
  return structuredClone(actor.advance(0, value));
};

describe('presença corporal da Ânima', () => {
  it('mantém a mesma atuação a 30 e a 60 quadros por segundo', () => {
    const a = snapshot(new PresencaAnima(123), 600, 1 / 30);
    const b = snapshot(new PresencaAnima(123), 1200, 1 / 60);
    expect(a).toEqual(b);
  });
  it('não repete as três ações autônomas mais recentes', () => {
    const actor = new PresencaAnima(332);
    const actions: string[] = [];
    let sequence = 0;
    for (let i = 0; i < 9000; i++) {
      const f = actor.advance(1 / 30, input);
      if (f.sequencia !== sequence) {
        expect(actions.slice(-3)).not.toContain(f.acao);
        actions.push(f.acao);
        sequence = f.sequencia;
      }
    }
    expect(new Set(actions).size).toBeGreaterThanOrEqual(8);
    expect(actions.length).toBeGreaterThan(30);
  });
  it('pausa sem consumir ações e limita o salto ao retomar', () => {
    const actor = new PresencaAnima(34);
    const before = snapshot(actor, 120, 1 / 60);
    expect(actor.advance(10000, input, false)).toEqual(before);
    const after = actor.advance(10000, input);
    expect(after.tempo - before.tempo).toBeLessThanOrEqual(.101);
    expect(Math.abs(after.cabeca.x - before.cabeca.x)).toBeLessThan(.1);
  });
  it('antecipa a cabeça com o olhar, sem colar os dois movimentos', () => {
    const actor = new PresencaAnima(91);
    snapshot(actor, 30, 1 / 60);
    const f = snapshot(actor, 20, 1 / 60, { ...input, foco: true, olhar: { x: 1, y: .4 } });
    expect(f.olhar.x).toBeGreaterThan(.2);
    expect(f.cabeca.x).toBeLessThan(f.olhar.x * .23);
  });
  it('a leitura pede atenção e o pensamento desvia o olhar', () => {
    const actor = new PresencaAnima(17);
    expect(snapshot(actor, 3, 1 / 60, { ...input, lendo: true }).acao).toBe('escutar');
    expect(snapshot(actor, 3, 1 / 60, { ...input, pensando: true }).acao).toBe('desviar');
  });
  it('articula o conteúdo e fecha a boca quando a fala termina', () => {
    const a = snapshot(new PresencaAnima(1), 10, 1 / 60, { ...input, falando: true, texto: 'aaaaaaa' });
    const b = snapshot(new PresencaAnima(1), 10, 1 / 60, { ...input, falando: true, texto: 'ooooooo' });
    expect(a.boca[0]).toBeGreaterThan(.6);
    expect(b.boca[1]).toBeGreaterThan(.6);
    expect(a.boca[1]).toBe(0);
    const actor = new PresencaAnima(2);
    snapshot(actor, 30, 1 / 60, { ...input, falando: true, texto: 'aaaaa' });
    expect(snapshot(actor, 120, 1 / 60).boca.every(x => x < .001)).toBe(true);
  });
  it('termina a frase em vez de repetir a articulação em ciclo', () => {
    const f = snapshot(new PresencaAnima(9), 90, 1 / 60, { ...input, falando: true, texto: 'oi.' });
    expect(f.boca.every(x => x < .001)).toBe(true);
  });
  it('mantém os músculos finitos e os limites das pálpebras sob entrada extrema', () => {
    const actor = new PresencaAnima(98);
    let blinkSeen = false;
    for (let i = 0; i < 1500; i++) {
      const f = actor.advance(1 / 30, { ...input, olhar: { x: Infinity, y: i % 2 ? 900 : -900 } });
      expect(Number.isFinite(f.cabeca.x + f.cabeca.y + f.cabeca.z + f.pupila)).toBe(true);
      expect(Math.abs(f.cabeca.x)).toBeLessThan(.5);
      for (const lid of f.palpebras) { expect(lid).toBeGreaterThanOrEqual(0); expect(lid).toBeLessThanOrEqual(1); }
      if (f.palpebras[0] > .8) blinkSeen = true;
    }
    expect(blinkSeen).toBe(true);
  });
});
