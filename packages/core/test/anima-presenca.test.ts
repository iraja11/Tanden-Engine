import { describe, expect, it } from 'vitest';
import { PresencaAnima, REACOES_PRESENCA, type PresencaEntrada } from '../src/anima/presenca';

const input: PresencaEntrada = { gesto: 'neutro', olhar: { x: 0, y: 0 }, foco: false, lendo: false, pensando: false, falando: false, texto: '', intensidade: 3 };
const snapshot = (actor: PresencaAnima, frames: number, dt: number, value = input) => {
  for (let i = 0; i < frames; i++) actor.advance(dt, value);
  return structuredClone(actor.advance(0, value));
};

describe('presença corporal da Ânima', () => {
  it('carinho fecha os olhos antes de sustentar o sorriso e o olhar ameaçador', () => {
    const actor = new PresencaAnima(82);
    actor.reagir('carinho');
    const tender = snapshot(actor, 40, 1 / 30);
    expect(tender.palpebras[0]).toBeGreaterThan(.5);
    expect(tender.tracos.tensao).toBeLessThan(.01);
    const possessive = snapshot(actor, 65, 1 / 30);
    expect(Math.abs(possessive.tracos.sorriso)).toBeGreaterThan(.65);
    expect(possessive.tracos.tensao).toBeGreaterThan(.3);
    expect(possessive.palpebras[0]).toBeLessThan(.3);
  });
  it('a falsa mágoa revela a piscadela depois do biquinho', () => {
    const actor = new PresencaAnima(8);
    actor.reagir('manha');
    const pout = snapshot(actor, 30, 1 / 30);
    expect(pout.tracos.bico).toBeGreaterThan(.6);
    const reveal = snapshot(actor, 63, 1 / 30);
    expect(reveal.tracos.bico).toBeLessThan(.05);
    expect(reveal.palpebras[0] - reveal.palpebras[1]).toBeGreaterThan(.5);
    expect(Math.abs(reveal.tracos.sorriso)).toBeGreaterThan(.5);
  });
  it('recusa rajadas de interação, permite interrupção e não acumula reações na pausa', () => {
    const actor = new PresencaAnima(1);
    expect(actor.reagir('riso')).toBe(true);
    expect(actor.reagir('susto')).toBe(false);
    const before = snapshot(actor, 30, 1 / 30);
    expect(actor.advance(300, input, false)).toEqual(before);
    expect(actor.reagir('susto')).toBe(true);
    expect(snapshot(actor, 1, 1 / 30).reacao).toBe('susto');
    const end = snapshot(actor, 120, 1 / 30);
    expect(end.reacao).toBeNull();
    expect(Math.abs(end.tracos.sorriso)).toBeLessThan(.01);
  });
  it('todas as cenas são reprodutíveis e se acomodam sem ultrapassar os limites da malha', () => {
    for (const scene of REACOES_PRESENCA) {
      const a = new PresencaAnima(54), b = new PresencaAnima(54);
      a.reagir(scene.id); b.reagir(scene.id);
      for (let i = 0; i < 220; i++) {
        const fa = structuredClone(a.advance(1 / 30, input));
        b.advance(1 / 60, input);
        expect(b.advance(1 / 60, input)).toEqual(fa);
        expect(Math.abs(fa.cabeca.z)).toBeLessThan(.3);
        expect(Math.abs(fa.corpo.frente)).toBeLessThan(.2);
        expect(fa.palpebras.every(x => x >= 0 && x <= 1)).toBe(true);
        expect(Object.values(fa.tracos).every(Number.isFinite)).toBe(true);
      }
      expect(a.advance(0, input).reacao).toBeNull();
    }
  });
  it('não inicia brincadeiras autônomas enquanto ela fala, lê ou está triste', () => {
    for (const context of [{ falando: true }, { lendo: true }, { pensando: true }, { gesto: 'triste' as const }]) {
      const actor = new PresencaAnima(19);
      for (let i = 0; i < 1500; i++) expect(actor.advance(1 / 30, { ...input, ...context }).reacao).toBeNull();
    }
  });
  it('continua variando a atuação mesmo quando o humor limita o repertório', () => {
    const actor = new PresencaAnima(19);
    const seen: string[] = [];
    let previous: string | null = null;
    for (let i = 0; i < 5400; i++) {
      const current = actor.advance(1 / 30, { ...input, gesto: 'raiva' }).reacao;
      if (current && current !== previous) seen.push(current);
      previous = current;
    }
    expect(seen.length).toBeGreaterThan(5);
    expect(new Set(seen)).toEqual(new Set(['ironia', 'ameaca']));
    for (let i = 1; i < seen.length; i++) expect(seen[i]).not.toBe(seen[i - 1]);
  });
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
  it('a risada abre o sorriso (E) em vez da mandíbula (A)', () => {
    // O "A" redondo sobre a arte do sorriso deixa dentes duplicados e o queixo dobrado.
    const actor = new PresencaAnima(5);
    actor.reagir('riso');
    let grin = 0, jaw = 0;
    for (let i = 0; i < 120; i++) {
      const f = actor.advance(1 / 30, { ...input, gesto: 'feliz' });
      grin = Math.max(grin, f.boca[2]); jaw = Math.max(jaw, f.boca[0]);
    }
    expect(grin).toBeGreaterThan(.4);
    expect(jaw).toBeLessThan(.001);
    expect(snapshot(actor, 60, 1 / 30).boca.every(x => x < .001)).toBe(true);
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
