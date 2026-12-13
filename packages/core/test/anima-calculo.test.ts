/*
 * Cálculo falado (integral, derivada, limite) e a escolha da fala que cabe na
 * conversa. A conta é do calc do núcleo; aqui se testa a leitura da frase, o
 * jeito de escrever o resultado e a conversa que continua da última conta.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { cerebro, novoEstado, sorteio, type AnimaState } from '../src/index';
import { bonita, calculo, expressaoFalada, type Calculo, type UltimoCalculo } from '../src/anima/cerebro/calculo';
import { cabeNaConversa, pressuposto } from '../src/anima/cerebro/pertinencia';
import { dobrar } from '../src/anima/cerebro/texto';

const ok = (r: ReturnType<typeof calculo>): Calculo => {
  if (!r || 'erro' in r) throw new Error(`esperava uma conta, veio ${JSON.stringify(r)}`);
  return r;
};
const c = (frase: string, ant?: UltimoCalculo | null) => calculo(dobrar(frase), ant);

describe('cálculo falado', () => {
  it('integral indefinida e definida', () => {
    expect(ok(c('qual a integral de x²?')).resultado).toBe('x³/3 + C');
    expect(ok(c('integral de 2x + 1')).resultado).toBe('x² + x + C');
    expect(ok(c('integra x ao quadrado mais 3x de 0 a 1')).resultado).toBe('11/6 (1,8333)');
    expect(ok(c('integral de 0 a pi de sen x')).resultado).toBe('2');
    expect(ok(c('qual a integral de 1/x')).resultado).toBe('ln|x| + C');
    expect(ok(c('me ajuda com a integral de x vezes e^x')).resultado).toBe('e^x·(x - 1) + C');
  });

  it('derivada e limite', () => {
    expect(ok(c('qual a derivada de x³ + 2x')).resultado).toBe('3x² + 2');
    expect(ok(c('derivada de x³ em x = 2')).resultado).toBe('12');
    expect(ok(c('limite de sen x / x quando x tende a 0')).resultado).toBe('1');
  });

  it('a conversa continua da última conta', () => {
    const a = ok(c('qual a integral de x²?'));
    const b = ok(c('e de 0 a 3?', a.ultimo));
    expect([b.op, b.resultado, b.a, b.b]).toEqual(['integral', '9', '0', '3']);
    expect(ok(c('e a derivada?', a.ultimo))).toMatchObject({ op: 'derivada', resultado: '2x' });
    const d = ok(c('derivada de x³'));
    expect(ok(c('e a integral?', d.ultimo)).resultado).toBe('x⁴/4 + C');
    expect(ok(c('e em x = 2?', d.ultimo)).resultado).toBe('12');
    expect(ok(c('e de cos x?', a.ultimo)).resultado).toBe('sen(x) + C');
  });

  it('"pão integral" e "tempo integral" não são conta', () => {
    expect(c('eu como pão integral')).toBeNull();
    expect(c('trabalho em tempo integral')).toBeNull();
    expect(c('qual a integral?')).toMatchObject({ erro: 'ler', op: 'integral' });
    expect(c('integral de amor')).toMatchObject({ erro: 'ler' });
  });

  it('a frase vira expressão, e o resultado volta como se lê', () => {
    expect(expressaoFalada('x ao cubo menos 2x')).toBe('x^3 - 2x');
    expect(expressaoFalada('seno de x vezes x')).toBe('sen(x) * x');
    expect(expressaoFalada('minha vida')).toBeNull();
    expect(bonita('1 / 3 * x^3 + 3 / 2 * x^2 - x + C')).toBe('x³/3 + 3x²/2 - x + C');
  });
});

describe('cálculo no cérebro', () => {
  beforeAll(async () => {
    await cerebro.prepararRede();
  });
  const T0 = new Date(2026, 11, 13, 20, 0).getTime();
  function conversa(msgs: string[]) {
    let s: AnimaState = novoEstado(T0 - 30 * 86_400_000);
    let now = T0;
    return msgs.map((m) => {
      now += 40_000;
      const r = cerebro.pensar(s, m, { now, rand: sorteio(now % 9973), intensidade: 1, nome: 'amor', ideias: [], notas: 10, titulos: [], comandos: [], mundos: [], agenda: [] });
      s = r.estado;
      return r;
    });
  }

  it('integral, depois os limites, depois a derivada', () => {
    const [a, b, d] = conversa(['qual a integral de x²?', 'e de 0 a 3?', 'e a derivada?']);
    expect(a!.fala?.id).toMatch(/^responde\.integral#/);
    expect(a!.fala?.texto).toContain('x³/3 + C');
    expect(b!.fala?.id).toMatch(/^responde\.integral\.definida#/);
    expect(b!.fala?.texto).toContain('9');
    expect(d!.fala?.id).toMatch(/^responde\.derivada#/);
    expect(d!.fala?.texto).toContain('2x');
  });

  it('a conversa de conta continua por mais de uma rodada sem repetir a função', () => {
    const rs = conversa(['derivada de x³', 'e a integral?', 'e de 0 a 2?']);
    expect(rs.map((r) => r.intencao)).toEqual(['conta', 'conta', 'conta']);
    expect(rs[2]!.fala?.texto).toContain('4');
  });

  it('não lida, ela pede a função', () => {
    const [r] = conversa(['qual a integral?']);
    expect(r!.fala?.id).toMatch(/^responde\.integral\.erro#/);
  });
});

describe('a fala que cabe na conversa', () => {
  it('o fragmento de abertura é o que a linha pressupõe', () => {
    expect(pressuposto('doente? leva no veterinário.')).toEqual(['doente']);
    expect(pressuposto('filhote novo?! nome. foto. agora.')).toEqual(['filhote']);
    expect(pressuposto('conta mais! eu adoro bicho.')).toEqual([]);
    expect(pressuposto('faz um carinho nele por mim. bem atrás da orelha.')).toEqual([]);
  });

  it('só sai se a conversa falou disso (pelo começo da palavra)', () => {
    const morreu = cabeNaConversa(['meu cachorro morreu']);
    expect(morreu('doente? leva no veterinário.')).toBe(false);
    expect(morreu('conta mais! eu adoro bicho.')).toBe(true);
    expect(cabeNaConversa(['minha avó tá internada'])('internado? me conta como tá.')).toBe(true);
    expect(cabeNaConversa(['zerei o jogo finalmente'])('zerou? parabéns.')).toBe(true);
    expect(cabeNaConversa(['to jogando minecraft'])('zerou? parabéns.')).toBe(false);
  });
});
