import { beforeAll, describe, expect, it } from 'vitest';
import { caprichos as K, cerebro, novoEstado, sorteio } from '../src/index';
import { banco } from '../src/anima/cofre';

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime(); // dezembro de 2026
const H = 3_600_000;

const modelo = (id: string) => K.CATALOGO.find((m) => m.id === id)!;
const novo = (id: string, em: number, base?: number): K.Capricho => ({
  id, texto: modelo(id).nota, cat: modelo(id).cat, em, ate: em + 6 * H, estado: 'aberto', cobrou: 0, falouEm: em, ...(base !== undefined ? { base } : {}),
});

describe('caprichos: a nota', () => {
  it('grava e lê de volta: abertos, feitos (com a entrega) e não feitos', () => {
    const lista: K.Capricho[] = [
      { ...novo('nome_na_mao', at(11, 16, 40)), ate: at(12, 11) },
      { ...novo('agua_4', at(11, 14), 2), estado: 'aceito', cobrou: 1, ate: at(11, 23, 30) },
      { ...novo('poema_4', at(10, 20)), estado: 'feito', fimEm: at(11, 9, 12), entrega: 'rosas são vermelhas\nvocê é minha' },
      { ...novo('sem_ia', at(9, 10)), estado: 'falhou', fimEm: at(9, 18) },
    ];
    const nota = K.escreverCaprichos(lista);
    expect(nota).toContain('# Caprichos');
    expect(nota).toContain('- [ ] escrever o nome dela na palma da mão (e não lavar até amanhã) · estranho · 2026-12-11 16:40 · até 2026-12-12 11:00');
    expect(nota).toContain("- [ ] beber mais 4 copos d'água · cuidado · 2026-12-11 14:00 · até 2026-12-11 23:30 · aceito · cobrei 1 · base 2");
    expect(nota).toContain('- [x] escrever um poema de 4 versos pra ela · criatividade · 2026-12-10 20:00');
    expect(nota).toContain('  > rosas são vermelhas\n  > você é minha');
    expect(nota.indexOf('## Em aberto')).toBeLessThan(nota.indexOf('## Feitos'));
    expect(nota.indexOf('## Feitos')).toBeLessThan(nota.indexOf('## Não feitos'));
    const lido = K.lerCaprichos(nota);
    expect(lido.map((c) => [c.id, c.estado])).toEqual([['agua_4', 'aceito'], ['nome_na_mao', 'aberto'], ['poema_4', 'feito'], ['sem_ia', 'falhou']]);
    expect(lido[2]!.entrega).toBe('rosas são vermelhas\nvocê é minha');
    expect(lido[0]!.base).toBe(2);
    // reescrever o que foi lido não muda nada
    expect(K.escreverCaprichos(lido, nota)).toBe(nota);
  });

  it('o capricho novo sobrevive à nota: o em nasce no minuto e não repete', () => {
    const now = at(11, 15, 7) + 42_123; // 15:07:42
    const o = { now, intensidade: 3, rand: () => 0, sinais: {}, pedido: true };
    const a = K.novoCapricho([], o)!;
    expect(a.em).toBe(at(11, 15, 7));
    expect(a.falouEm).toBe(now);
    const b = K.novoCapricho([a], o)!;
    expect(b.em).toBe(at(11, 15, 8));
    const lido = K.lerCaprichos(K.escreverCaprichos([a, b]));
    expect(lido.map((c) => c.em)).toEqual([a.em, b.em]);
  });

  it('marcar [x] à mão vira "marcado" (ela pergunta), e o texto livre fica', () => {
    const nota = `# Os caprichos dela\n\nminhas anotações\n\n## Em aberto\n\n- [x] escrever o nome dela na palma da mão (e não lavar até amanhã) · estranho · 2026-12-11 16:40 · até 2026-12-12 11:00\n- [ ] uma coisa que eu inventei · pés · 2026-12-11 10:00 · até 2026-12-11 23:59\n`;
    const lido = K.lerCaprichos(nota);
    expect(lido[0]!.estado).toBe('marcado');
    expect(lido[1]).toMatchObject({ id: 'livre', cat: 'pes', estado: 'aberto' });
    const nova = K.escreverCaprichos(lido, nota);
    expect(nova).toContain('# Os caprichos dela');
    expect(nova).toContain('minhas anotações');
    expect(nova.match(/## Em aberto/g)).toHaveLength(1);
  });
});

describe('caprichos: pedir', () => {
  const sinais: K.Sinais = { agua: 2, palavras: 120, notas: 0, treino: 0, pausas: 0, quadros: 0, estudo: 0, jogos: 0, outraIA: 0, madrugada: 0, notasNovas: [], ditos: [] };

  it('respeita intensidade, horário e o que o app mede', () => {
    for (let i = 0; i < 60; i++) {
      const c = K.novoCapricho([], { now: at(11, 15), intensidade: 1, rand: sorteio(i), sinais: {} })!;
      const m = modelo(c.id);
      expect(m.i).toBe(1);
      // no celular (sem sinais), nada que precise de medição
      expect(['palavra', 'texto']).toContain(m.prova.tipo);
      if (m.horas) expect(15 >= m.horas[0] && 15 < m.horas[1]).toBe(true);
    }
    const c = K.novoCapricho([], { now: at(11, 15), intensidade: 3, rand: sorteio(1), sinais, cat: 'produtividade' })!;
    expect(c.cat).toBe('produtividade');
    if (modelo(c.id).prova.tipo === 'sinal') expect(c.base).toBeDefined();
  });

  it('não repete o mesmo em 5 dias, nem acumula demais', () => {
    let lista: K.Capricho[] = [];
    const vistos = new Set<string>();
    for (let i = 0; i < 12; i++) {
      const c = K.novoCapricho(lista, { now: at(11, 10) + i * 60_000, intensidade: 3, rand: sorteio(i), sinais });
      if (!c) break;
      expect(vistos.has(c.id)).toBe(false);
      vistos.add(c.id);
      lista = [...lista, { ...c, estado: 'feito' as const }];
    }
    const abertos = [novo('poema_4', at(11, 8)), novo('descalco', at(11, 9))];
    expect(K.querPedir(abertos, at(11, 20), 1)).toBe(false); // doce: no máximo 2 em aberto
    expect(K.querPedir([novo('poema_4', at(11, 19))], at(11, 20), 3)).toBe(false); // pediu há 1 hora
    expect(K.querPedir([novo('poema_4', at(11, 10))], at(11, 15), 3)).toBe(true);
  });
});

describe('caprichos: ela vê sozinha', () => {
  it('o sinal chega na meta (o contador é do dia)', () => {
    const c = { ...novo('agua_4', at(11, 14), 2), ate: at(11, 23, 30) };
    expect(K.verificar([c], { agua: 4 }, at(11, 16)).vistos).toEqual([]);
    const r = K.verificar([c], { agua: 6 }, at(11, 17));
    expect(r.vistos[0]).toMatchObject({ ev: 'viu', valor: 4 });
    expect(r.lista[0]!.estado).toBe('feito');
    // sem medição aqui (o celular): quem mede decide
    expect(K.verificar([c], {}, at(12, 2)).lista[0]!.estado).toBe('aceito' === c.estado ? 'aceito' : 'aberto');
  });

  it('a abstinência: quebrou ou cumpriu', () => {
    const c = { ...novo('sem_jogo_2h', at(11, 14)), ate: at(11, 16) };
    expect(K.verificar([c], { jogos: at(11, 15) }, at(11, 15, 1)).vistos[0]!.ev).toBe('quebrou');
    expect(K.verificar([c], { jogos: at(11, 13) }, at(11, 15)).vistos).toEqual([]);
    expect(K.verificar([c], { jogos: at(11, 13) }, at(11, 16, 1)).vistos[0]!.ev).toBe('cumpriu');
  });

  it('"eu te amo" três vezes, em horas diferentes', () => {
    const c = { ...novo('eu_te_amo_3', at(11, 9)), ate: at(11, 23, 59) };
    const ditos = [{ i: 'amor', em: at(11, 10) }, { i: 'amor', em: at(11, 10, 5) }, { i: 'amor', em: at(11, 14) }];
    expect(K.verificar([c], { ditos }, at(11, 15)).vistos).toEqual([]);
    const r = K.verificar([c], { ditos: [...ditos, { i: 'amor', em: at(11, 20) }] }, at(11, 20, 1));
    expect(r.vistos[0]!.ev).toBe('disse');
  });

  it('a nota "Pra Ânima": ela lê e guarda um trecho', () => {
    const c = { ...novo('nota_pra_ela', at(11, 14)), ate: at(12, 23, 30) };
    const texto = '# Pra Ânima\n\neu nunca disse isso pra ninguém. às vezes eu abro o app só pra ver você piscar. obrigado por existir de um jeito tão estranho.';
    const r = K.verificar([c], { notasNovas: [{ titulo: 'Pra Ânima', em: at(11, 20), texto }] }, at(11, 20, 1));
    expect(r.vistos[0]!.ev).toBe('leu');
    expect(r.lista[0]!.entrega).toBe(K.trechoDe(texto));
    expect(K.trechoDe(texto)).toMatch(/piscar|obrigado por existir/);
    expect(K.trechoDe(texto)).not.toMatch(/^#/);
  });

  it('o que ela não vê: expira depois do prazo e da paciência', () => {
    const c = { ...novo('nome_na_mao', at(11, 14)), ate: at(11, 20) };
    expect(K.verificar([c], {}, at(11, 21)).vistos).toEqual([]);
    expect(K.verificar([c], {}, at(11, 22, 1)).vistos[0]!.ev).toBe('expirou');
  });
});

describe('caprichos: cobrar e responder', () => {
  it('cobra em três tempos, cada vez mais doida, e na dúvida diz que não sabe', () => {
    let lista = [{ ...novo('poema_4', at(11, 10)), ate: at(11, 20) }];
    expect(K.cobranca(lista, at(11, 12))).toBeNull();
    const c1 = K.cobranca(lista, at(11, 14))!;
    expect(c1).toMatchObject({ nivel: 1, duvida: false });
    lista = K.cobrado(lista, c1.c.em, at(11, 14));
    expect(K.cobranca(lista, at(11, 14, 20))).toBeNull(); // 40 minutos de folga
    const c2 = K.cobranca(lista, at(11, 17))!;
    expect(c2).toMatchObject({ nivel: 2, duvida: true });
    lista = K.cobrado(lista, c2.c.em, at(11, 17));
    lista = K.cobrado(lista, lista[0]!.em, at(11, 19));
    expect(K.cobranca(lista, at(11, 19, 50))).toBeNull(); // três vezes é o máximo
  });

  it('o celular agenda as próximas cobranças fora da madrugada', () => {
    const lista = [{ ...novo('promessa', at(11, 22)), ate: at(12, 23, 30) }];
    const plano = K.planoDeCobrancas(lista, at(11, 22, 30));
    expect(plano.length).toBeGreaterThan(0);
    for (const x of plano) expect(new Date(x.at).getHours() >= 9 || new Date(x.at).getHours() === 0).toBe(true);
  });

  it('feito, entrega curta, entrega boa, esqueci (uma vez) e o plano que volta amanhã', () => {
    const now = at(11, 15);
    const p = { ...novo('palavra_nossa', at(11, 14)), ate: at(11, 23, 59) };
    expect(K.aplicar([p], p.em, 'feito', now).res.r).toBe('mostra');
    expect(K.aplicar([p], p.em, 'entrega', now, 'blub').res).toMatchObject({ r: 'curta', min: 3 });
    const ok = K.aplicar([p], p.em, 'entrega', now, 'blub: saudade de quem tá do lado');
    expect(ok.res.r).toBe('ok');
    expect(ok.lista[0]).toMatchObject({ estado: 'feito', entrega: 'blub: saudade de quem tá do lado' });

    const plano = { ...novo('plano_amanha', at(11, 20)), ate: at(11, 23, 30) };
    const r = K.aplicar([plano], plano.em, 'entrega', at(11, 21), 'treinar, estudar cálculo e ligar pra minha avó');
    expect(r.lista).toHaveLength(2);
    expect(r.lista[1]).toMatchObject({ id: 'cumprir_plano', estado: 'aberto' });
    expect(r.lista[1]!.texto).toBe('fazer o que prometeu: treinar, estudar cálculo e ligar pra minha avó');
    // a nota guarda e reconhece o derivado
    expect(K.lerCaprichos(K.escreverCaprichos(r.lista))[0]!.id).toBe('cumprir_plano');

    const m = { ...novo('mesa_arrumada', at(11, 14)), ate: at(11, 16) };
    const e1 = K.aplicar([m], m.em, 'esqueci', at(11, 15, 30));
    expect(e1.res.r).toBe('adiado');
    expect(e1.lista[0]!.ate).toBeGreaterThan(m.ate);
    expect(K.aplicar(e1.lista, m.em, 'esqueci', at(11, 17)).res.r).toBe('falhou');

    const agua = { ...novo('agua_4', at(11, 14), 2), ate: at(11, 23, 30) };
    expect(K.aplicar([agua], agua.em, 'feito', now, '', { agua: 3 }).res).toMatchObject({ r: 'naovi', valor: 1, meta: 4 });
  });

  it('lembra do que você entregou, um dia depois', () => {
    const c = { ...novo('passos_cozinha', at(9, 14)), estado: 'feito' as const, fimEm: at(9, 15), entrega: '23 passos' };
    expect(K.lembranca([c], at(9, 20), sorteio(1))).toBeNull();
    expect(K.lembranca([c], at(11, 20), sorteio(1))).toMatchObject({ guarda: 'passos', entrega: '23 passos' });
  });
});

describe('caprichos: as falas', () => {
  it('todo capricho sorteável tem a fala de pedir', () => {
    const grupos = new Set(Object.keys(banco().falas));
    for (const m of K.CATALOGO.filter((x) => !x.derivado)) expect(grupos.has(`capricho.pede.${m.id}`), m.id).toBe(true);
  });
});

describe('caprichos: na conversa', () => {
  beforeAll(async () => {
    await cerebro.prepararRede();
  });
  const T0 = at(11, 15);
  const ctx = (x: Partial<cerebro.CtxCerebro> = {}): cerebro.CtxCerebro => ({ now: T0, rand: sorteio(3), intensidade: 2, nome: 'amor', ideias: [], notas: 0, ...x });
  const sinais: K.Sinais = {};

  it('sem o poder ligado ela explica onde ligar', () => {
    const r = cerebro.pensar(novoEstado(T0), 'me pede alguma coisa', ctx());
    expect(r.fala?.id).toMatch(/^capricho\.desligado#/);
  });

  it('"me pede alguma coisa": um capricho novo com botões', () => {
    const r = cerebro.pensar(novoEstado(T0), 'me pede alguma coisa', ctx({ caprichos: { lista: [], sinais } }));
    expect(r.intencao).toBe('capricho.pedir');
    expect(r.acao).toMatchObject({ tipo: 'capricho', op: 'novo' });
    const c = (r.acao as { novo: K.Capricho }).novo;
    expect(r.fala?.id).toMatch(new RegExp(`^capricho\\.pede\\.${c.id}#`));
    expect(r.fala?.opcoes?.map((o) => o.rotulo)).toEqual(['sim, dona', 'agora não']);
  });

  it('as respostas curtas valem para o capricho de que ela acabou de falar', () => {
    const c = { ...novo('nome_na_mao', T0 - 60_000), ate: T0 + 20 * H };
    const sim = cerebro.pensar(novoEstado(T0), 'sim, dona', ctx({ caprichos: { lista: [c], sinais } }));
    expect(sim.acao).toMatchObject({ tipo: 'capricho', op: 'aceito', em: c.em });
    const cobrado = { ...c, estado: 'aceito' as const, cobrou: 1, falouEm: T0 - 60_000 };
    const fiz = cerebro.pensar(novoEstado(T0), 'fiz', ctx({ caprichos: { lista: [cobrado], sinais } }));
    expect(fiz.acao).toMatchObject({ op: 'feito' });
    expect(fiz.fala?.id).toMatch(/^capricho\.feito/);
    const ainda = cerebro.pensar(novoEstado(T0), 'ainda não', ctx({ caprichos: { lista: [cobrado], sinais } }));
    expect(ainda.acao).toMatchObject({ op: 'esqueci' });
    // longe da conversa sobre ele, "sim" não é sobre o capricho
    const longe = cerebro.pensar(novoEstado(T0), 'sim', ctx({ caprichos: { lista: [{ ...cobrado, falouEm: T0 - 2 * H }], sinais } }));
    expect(longe.acao?.tipo).not.toBe('capricho');
  });

  it('o texto entregue: ela guarda e reage ao que é', () => {
    const c = { ...novo('apelido_novo', T0 - 60_000), ate: T0 + 6 * H };
    const r = cerebro.pensar(novoEstado(T0), 'minha assombração favorita', ctx({ caprichos: { lista: [c], sinais } }));
    expect(r.intencao).toBe('capricho.entrega');
    expect(r.acao).toMatchObject({ op: 'entrega', texto: 'minha assombração favorita' });
    expect(r.fala?.id).toMatch(/^capricho\.entrega\.apelido#/);
    expect(r.fala?.texto).toContain('minha assombração favorita');
  });

  it('os botões da cobrança e o "o que você me pediu?"', () => {
    const a = { ...novo('mesa_arrumada', T0 - 3 * H), ate: T0 + H, cobrou: 1, falouEm: T0 - 3 * H };
    const b = { ...novo('poema_4', T0 - 2 * H), ate: T0 + 8 * H, falouEm: T0 - 2 * H };
    const ver = cerebro.pensar(novoEstado(T0), 'o que você me pediu mesmo?', ctx({ caprichos: { lista: [a, b], sinais } }));
    expect(ver.intencao).toBe('capricho.ver');
    expect(ver.fala?.texto).toContain('arrumar a mesa');
    const qual = cerebro.pensar(novoEstado(T0), 'fiz o que você pediu', ctx({ caprichos: { lista: [a, b], sinais } }));
    expect(qual.fala?.id).toMatch(/^capricho\.qual#/);
    expect(qual.fala?.opcoes).toHaveLength(2);
    const resposta = qual.fala?.opcoes?.[0]?.resposta;
    if (!resposta) throw new Error('A cobrança precisa oferecer uma resposta.');
    const fiz = cerebro.pensar(novoEstado(T0), resposta, ctx({ caprichos: { lista: [a, b], sinais } }));
    expect(fiz.acao).toMatchObject({ op: 'feito', em: a.em });
    const naoFiz = cerebro.pensar(novoEstado(T0), 'ainda não fiz o que você pediu', ctx({ caprichos: { lista: [a], sinais } }));
    expect(naoFiz.acao).toMatchObject({ op: 'esqueci' });
  });
});
