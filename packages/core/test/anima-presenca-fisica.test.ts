import { describe, expect, it } from 'vitest';
import { Mecha, MECHAS, PONTOS_MECHA, ruido } from '../src/anima/presenca-fisica';
import { PresencaAnima, type PresencaEntrada } from '../src/anima/presenca';

const input: PresencaEntrada = { gesto: 'neutro', olhar: { x: 0, y: 0 }, foco: false, lendo: false, pensando: false, falando: false, texto: '', intensidade: 2 };

describe('física secundária da presença', () => {
  it('o ruído é contínuo, limitado, reprodutível e não se repete', () => {
    let previous = ruido(7, 0, 0), max = 0;
    for (let i = 1; i < 4000; i++) {
      const v = ruido(7, 0, i / 100);
      expect(Math.abs(v - previous)).toBeLessThan(.08);
      max = Math.max(max, Math.abs(v));
      previous = v;
    }
    expect(max).toBeLessThanOrEqual(1);
    expect(max).toBeGreaterThan(.3);
    expect(ruido(7, 0, 3.3)).toBe(ruido(7, 0, 3.3));
    expect(ruido(7, 0, 3.3)).not.toBe(ruido(8, 0, 3.3));
    expect(ruido(7, 0, 3.3)).not.toBeCloseTo(ruido(7, 0, 4.3), 3);
  });

  it('a ponta da mecha fica para trás quando a cabeça inclina e depois assenta', () => {
    const strand = new Mecha(MECHAS[0]!);
    const out = new Float64Array(PONTOS_MECHA * 2);
    for (let i = 0; i < 60; i++) strand.step(.2, .2, 0, 0, out, 0);
    expect(Math.abs(out[out.length - 2]!)).toBeLessThan(1e-6);
    // A cabeça vira de repente; a ponta resiste no primeiro instante.
    for (let i = 0; i < 6; i++) strand.step(.24, .2, .15, 0, out, 0);
    const tip = Math.abs(out[out.length - 2]!), root = Math.abs(out[2]!);
    expect(tip).toBeGreaterThan(.004);
    expect(tip).toBeGreaterThan(root);
    for (let i = 0; i < 1200; i++) strand.step(.24, .2, .15, 0, out, 0);
    expect(Math.abs(out[out.length - 2]!)).toBeLessThan(.002);
  });

  it('os olhos mudam antes da boca e a boca passa um pouco do ponto', () => {
    const actor = new PresencaAnima(5);
    for (let i = 0; i < 240; i++) actor.advance(1 / 60, input);
    let eyesFirst = false, peak = 0;
    for (let i = 0; i < 180; i++) {
      const f = actor.advance(1 / 60, { ...input, gesto: 'raiva' });
      if (i === 8) eyesFirst = f.emocaoOlhos[2] > f.emocaoBoca[2] + .1;
      peak = Math.max(peak, f.emocaoBoca[2]);
    }
    expect(eyesFirst).toBe(true);
    expect(peak).toBeGreaterThan(.92);
    const settled = actor.advance(1 / 60, { ...input, gesto: 'raiva' });
    expect(settled.emocaoBoca[2]).toBeCloseTo(.9, 1);
  });

  it('as mechas balançam com o corpo, ficam finitas e iguais a 30 e 60 fps', () => {
    const a = new PresencaAnima(77), b = new PresencaAnima(77);
    a.reagir('riso'); b.reagir('riso');
    let moved = 0;
    for (let i = 0; i < 300; i++) {
      const fa = structuredClone(a.advance(1 / 30, input));
      b.advance(1 / 60, input);
      expect(b.advance(1 / 60, input)).toEqual(fa);
      expect(fa.mechas.every(v => Number.isFinite(v) && Math.abs(v) <= .06)).toBe(true);
      moved = Math.max(moved, ...fa.mechas.map(Math.abs));
    }
    expect(moved).toBeGreaterThan(.002);
  });
});
