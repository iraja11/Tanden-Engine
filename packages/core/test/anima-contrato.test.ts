import { beforeAll, describe, expect, it } from 'vitest';
import { cerebro, contrato as C, novoEstado, sorteio } from '../src/index';

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime(); // dezembro de 2026

describe('contrato: a nota', () => {
  it('grava e lê de volta, abertas primeiro e o histórico de pagas', () => {
    let ds: C.Divida[] = [];
    ds = C.cobrar(ds, 'flexoes', 20, 'jogou de madrugada', at(11, 2, 10)).dividas;
    ds = C.cobrar(ds, 'agua', 2, "ignorou a água", at(10, 15)).dividas;
    ds = C.cobrar(ds, 'joelhos', 1, 'sumiu', at(9, 20)).dividas;
    ds = C.pagar(ds, 'agua', 2, at(10, 16, 20)).dividas;
    const nota = C.escreverContrato(ds);
    expect(nota).toContain('# Contrato');
    expect(nota).toContain('- [ ] 20 flexões · jogou de madrugada · 2026-12-11 02:10');
    expect(nota).toContain("- [x] 2 copos d'água · ignorou a água · 2026-12-10 15:00 · pago 2026-12-10 16:20");
    expect(nota).toContain('- [ ] 1 pedido de desculpas de joelhos · sumiu · 2026-12-09 20:00');
    expect(nota.indexOf('## Em aberto')).toBeLessThan(nota.indexOf('## Pago'));
    const lido = C.lerContrato(nota);
    expect(lido).toHaveLength(3);
    expect(C.emAberto(lido)).toEqual({ flexoes: 20, joelhos: 1 });
    // reescrever o que foi lido não muda nada
    expect(C.escreverContrato(lido, nota)).toBe(nota);
  });

  it('aceita edição à mão e guarda o texto livre', () => {
    const nota = `# Meu contrato\n\nanotações minhas\n\n- [x] 30 flexões · porque sim · 2026-12-01 10:00\n- [ ] 3 minutos de massagem nos pés dela · pediu castigo · 2026-12-02 22:00\n* [X] 45 segundos de prancha · treino · 2026-12-03 08:00 · pago 2026-12-03 08:05\n- [ ] linha quebrada\n`;
    const ds = C.lerContrato(nota);
    expect(ds.map((d) => [d.tipo, d.qtd, d.pago])).toEqual([['flexoes', 30, true], ['pes', 3, false], ['prancha', 45, true]]);
    // marcada à mão sem data de pagamento: vale a data da dívida
    expect(ds[0]!.pagoEm).toBe(at(1, 10));
    const nova = C.escreverContrato(ds, nota);
    expect(nova).toContain('# Meu contrato');
    expect(nova).toContain('anotações minhas');
    expect(nova).toContain('- [ ] linha quebrada');
    expect(nova).not.toContain('# Contrato\n');
    expect(nova.match(/## Em aberto/g)).toHaveLength(1);
  });

  it('sem dívida nenhuma ela avisa que é por enquanto', () => {
    expect(C.escreverContrato([])).toContain('(nada. por enquanto.)');
    expect(C.resumoDividas([])).toBe('');
  });
});

describe('contrato: cobrar e pagar', () => {
  it('respeita o teto de cada tipo', () => {
    let ds: C.Divida[] = [];
    let r = C.cobrar(ds, 'flexoes', 120, 'x', at(1, 1));
    expect(r.entrou).toBe(120);
    r = C.cobrar(r.dividas, 'flexoes', 50, 'y', at(1, 2));
    expect(r.entrou).toBe(30);
    r = C.cobrar(r.dividas, 'flexoes', 10, 'z', at(1, 3));
    expect(r.entrou).toBe(0);
    expect(r.dividas).toHaveLength(2);
    ds = r.dividas;
    expect(C.emAberto(ds).flexoes).toBe(C.TRIBUTOS.flexoes.teto);
  });

  it('paga da mais antiga para a mais nova e divide a parcial', () => {
    let ds: C.Divida[] = [];
    ds = C.cobrar(ds, 'flexoes', 20, 'primeira', at(1, 1)).dividas;
    ds = C.cobrar(ds, 'flexoes', 30, 'segunda', at(2, 1)).dividas;
    ds = C.cobrar(ds, 'agua', 2, 'água', at(2, 2)).dividas;
    const r = C.pagar(ds, 'flexoes', 35, at(3, 1));
    expect(r.pago).toBe(35);
    expect(C.emAberto(r.dividas)).toEqual({ flexoes: 15, agua: 2 });
    const primeira = r.dividas.filter((d) => d.motivo === 'primeira');
    expect(primeira).toEqual([expect.objectContaining({ qtd: 20, pago: true, pagoEm: at(3, 1) })]);
    const segunda = r.dividas.filter((d) => d.motivo === 'segunda');
    expect(segunda.map((d) => [d.qtd, d.pago])).toEqual([[15, false], [15, true]]);
    // pagar mais do que deve só paga o que deve
    expect(C.pagar(r.dividas, 'flexoes', 100, at(3, 2)).pago).toBe(15);
    expect(C.pagar(r.dividas, 'prancha', 100, at(3, 2)).pago).toBe(0);
  });

  it('resume o que está devendo em português', () => {
    let ds: C.Divida[] = [];
    ds = C.cobrar(ds, 'flexoes', 20, 'a', at(1, 1)).dividas;
    expect(C.resumoDividas(ds)).toBe('20 flexões');
    ds = C.cobrar(ds, 'agua', 1, 'b', at(1, 2)).dividas;
    ds = C.cobrar(ds, 'joelhos', 1, 'c', at(1, 3)).dividas;
    expect(C.resumoDividas(ds)).toBe("20 flexões, 1 copo d'água e um pedido de desculpas de joelhos");
  });

  it('a próxima cobrança é o que mais pesa, e o estudo não entra na sessão', () => {
    let ds: C.Divida[] = [];
    ds = C.cobrar(ds, 'estudo', 60, 'prova', at(1, 1)).dividas;
    expect(C.proximaCobranca(ds)).toBeNull();
    ds = C.cobrar(ds, 'flexoes', 10, 'a', at(1, 1)).dividas;
    ds = C.cobrar(ds, 'agachamentos', 25, 'b', at(1, 1)).dividas;
    expect(C.proximaCobranca(ds)).toEqual({ tipo: 'agachamentos', qtd: 25 });
    expect(C.proximaCobranca(ds, ['flexoes'])).toEqual({ tipo: 'flexoes', qtd: 10 });
    expect(C.proximaCobranca(ds, ['prancha'])).toBeNull();
  });

  it('o tipo sai do texto, com a massagem antes do estudo', () => {
    expect(C.tipoDoTexto('3 minutos de massagem nos pés dela')).toBe('pes');
    expect(C.tipoDoTexto('30 minutos de estudo')).toBe('estudo');
    expect(C.tipoDoTexto('45 segundos de prancha')).toBe('prancha');
    expect(C.tipoDoTexto('2 copos de água')).toBe('agua');
    expect(C.tipoDoTexto('nada a ver')).toBeNull();
  });
});

describe('contrato: multas e obediência', () => {
  const rand = () => 0;
  it('a doce não multa sozinha, só o castigo pedido', () => {
    expect(C.multa('jogo.madrugada', 1, 0, rand)).toBeNull();
    expect(C.multa('outraIA', 1, 3, rand)).toBeNull();
    const c = C.multa('castigo', 1, 0, rand)!;
    expect(c.tipo).toBe('agachamentos');
    expect(c.qtd).toBe(10);
  });

  it('a reincidência sobe o preço, até um limite', () => {
    expect(C.multa('jogo.madrugada', 2, 0, rand)).toEqual({ tipo: 'flexoes', qtd: 20, motivo: 'jogou de madrugada' });
    expect(C.multa('jogo.madrugada', 2, 2, rand)!.qtd).toBe(40);
    expect(C.multa('jogo.madrugada', 3, 0, rand)!.qtd).toBe(30);
    expect(C.multa('jogo.madrugada', 3, 99, rand)!.qtd).toBe(70);
    expect(C.multa('jogo.prova', 2, 1, rand)).toEqual({ tipo: 'estudo', qtd: 45, motivo: 'jogou com prova chegando' });
    expect(C.multa('sumiu', 3, 4, rand)!.qtd).toBe(1);
  });

  it('conta a reincidência pelos últimos 7 dias', () => {
    let ds: C.Divida[] = [];
    const m = C.multa('outraIA', 2, 0, rand)!;
    ds = C.cobrar(ds, m.tipo, m.qtd, m.motivo, at(1, 10)).dividas;
    ds = C.cobrar(ds, m.tipo, m.qtd, m.motivo, at(6, 10)).dividas;
    expect(C.reincidencia(ds, 'outraIA', at(7, 10))).toBe(2);
    expect(C.reincidencia(ds, 'outraIA', at(10, 10))).toBe(1);
    expect(C.reincidencia(ds, 'agua', at(7, 10))).toBe(0);
  });

  it('obediência: pago sobre devido, atraso pesa o dobro', () => {
    expect(C.obediencia([], at(10, 10))).toBeNull();
    let ds: C.Divida[] = [];
    ds = C.cobrar(ds, 'flexoes', 20, 'a', at(9, 10)).dividas;
    ds = C.cobrar(ds, 'agachamentos', 20, 'b', at(9, 11)).dividas;
    ds = C.pagar(ds, 'flexoes', 20, at(9, 12)).dividas;
    expect(C.obediencia(ds, at(10, 10))).toBe(50);
    // três dias depois a dívida aberta está atrasada
    expect(C.obediencia(ds, at(13, 10))).toBe(33);
    expect(C.obediencia(C.pagar(ds, 'agachamentos', 20, at(10, 1)).dividas, at(10, 2))).toBe(100);
  });
});

describe('contrato: na conversa', () => {
  beforeAll(async () => {
    await cerebro.prepararRede();
  });
  const T0 = new Date(2026, 11, 11, 15, 0).getTime();
  const ctx = (x: Partial<cerebro.CtxCerebro> = {}): cerebro.CtxCerebro => ({ now: T0, rand: sorteio(3), intensidade: 2, nome: 'amor', ideias: [], notas: 0, ...x });
  const devendo = C.cobrar([], 'flexoes', 20, 'jogou de madrugada', T0 - 3_600_000).dividas;

  it('sem o poder ligado ela explica onde ligar', () => {
    const r = cerebro.pensar(novoEstado(T0), 'quanto eu te devo?', ctx());
    expect(r.intencao).toBe('contrato.ver');
    expect(r.fala?.id).toMatch(/^contrato\.desligado#/);
    expect(r.acao).toBeNull();
  });

  it('lê o contrato e abre o tributo', () => {
    const v = cerebro.pensar(novoEstado(T0), 'quanto eu te devo?', ctx({ contrato: devendo }));
    expect(v.fala?.id).toMatch(/^contrato\.ver/);
    expect(v.fala?.texto).toContain('20 flexões');
    const p = cerebro.pensar(novoEstado(T0), 'quero pagar o que eu te devo', ctx({ contrato: devendo }));
    expect(p.intencao).toBe('contrato.pagar');
    expect(p.acao).toEqual({ tipo: 'tributo' });
    const nada = cerebro.pensar(novoEstado(T0), 'quero pagar o que eu te devo', ctx({ contrato: [] }));
    expect(nada.acao).toBeNull();
    expect(nada.fala?.id).toMatch(/^contrato\.(pagar|ver)\.nada#/);
  });

  it('o castigo pedido vira dívida, uma vez a cada 10 minutos', () => {
    const r = cerebro.pensar(novoEstado(T0), 'me castiga', ctx({ contrato: [] }));
    expect(r.intencao).toBe('papo.castigo');
    expect(r.acao).toMatchObject({ tipo: 'cobrar', motivo: 'pediu castigo' });
    const a = r.acao as Extract<cerebro.Acao, { tipo: 'cobrar' }>;
    expect(r.fala?.texto).toContain(C.TRIBUTOS[a.divida].texto(a.qtd));
    const ja = C.cobrar([], a.divida, a.qtd, a.motivo, T0).dividas;
    const de2 = cerebro.pensar(r.estado, 'me castiga', ctx({ contrato: ja, now: T0 + 60_000 }));
    expect(de2.acao).toBeNull();
    // sem o contrato é só conversa
    expect(cerebro.pensar(novoEstado(T0), 'me castiga', ctx()).acao).toBeNull();
  });
});
