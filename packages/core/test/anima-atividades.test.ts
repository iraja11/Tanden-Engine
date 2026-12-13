/*
 * Atividades juntos (anima/atividades.ts) e a vida dela com o app fechado
 * (anima/ausencia.ts). Os jogos têm regra de verdade: a jogada vale ou não,
 * alguém ganha, o placar conta; a história vira nota. A ausência planeja os
 * recados e, na volta, sabe o que chegou.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { cerebro, novoEstado, sorteio, lerEstado, type AnimaState } from '../src/index';
import * as AT from '../src/anima/atividades';
import * as AU from '../src/anima/ausencia';

const { pensar, prepararRede } = cerebro;

beforeAll(async () => {
  await prepararRede();
});

const T0 = new Date(2026, 11, 11, 21, 0).getTime();
const ctx = (now: number, intensidade: 1 | 2 | 3 = 2, semente = 7): cerebro.CtxCerebro => ({
  now, rand: sorteio(semente), intensidade, nome: 'amor', ideias: [], notas: 10, titulos: [], comandos: [], mundos: [], agenda: [],
});

/** Uma conversa em sequência pelo cérebro. */
function conversa(msgs: string[], s0?: AnimaState, intensidade: 1 | 2 | 3 = 2): { rs: cerebro.Pensamento[]; s: AnimaState; now: number } {
  let s = s0 ?? novoEstado(T0 - 20 * 86_400_000);
  let now = T0;
  const rs = msgs.map((m) => {
    now += 8_000;
    const r = pensar(s, m, ctx(now, intensidade, now % 9973));
    s = r.estado;
    return r;
  });
  return { rs, s, now };
}

const atual = (s: AnimaState, now: number) => AT.atividadeAtual(s, now);

describe('atividades: pedidos', () => {
  it('reconhece o pedido de cada atividade (e "força" não é forca)', () => {
    const casos: Array<[string, AT.TipoAtividade | null]> = [
      ['bora jogar forca', 'forca'], ['forca?', 'forca'], ['jogo da velha?', 'velha'], ['vamos de verdade ou desafio', 'verdade'],
      ['palavras encadeadas', 'encadeadas'], ['adivinha o número que eu pensei', 'numero'], ['vamos escrever uma história juntos?', 'historia'],
      ['tô sem força hoje', null], ['força!', null], ['me conta uma história', null], ['vou jogar valorant', null],
    ];
    for (const [m, esperado] of casos) {
      const t = m.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[!?.]+$/, '');
      expect(AT.pedidoDeAtividade(t, m), m).toBe(esperado);
    }
  });

  it('"vamos jogar?" mostra o cardápio do que ela joga de verdade, com botões que aparecem na conversa', () => {
    const { rs } = conversa(['vamos jogar?']);
    expect(rs[0]!.intencao).toBe('atividade.cardapio');
    expect(rs[0]!.fala!.opcoes!.length).toBe(4);
    expect(rs[0]!.fala!.opcoes!.every((o) => o.jogo && o.resposta && AT.pedidoDeAtividade(o.resposta.normalize('NFD').replace(/[̀-ͯ]/g, ''), o.resposta))).toBe(true);
  });
});

describe('atividades: forca', () => {
  it('letra certa revela, errada tira vida, palavra inteira ganha, placar conta', () => {
    const { rs, s, now } = conversa(['bora jogar forca']);
    const a = atual(s, now)!;
    expect(a.tipo).toBe('forca');
    const palavra = a.forca!.palavra;
    const alvo = palavra.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    expect(rs[0]!.fala!.texto).toContain('_');
    // uma letra que não tem
    const fora = 'zwykqj'.split('').find((l) => !alvo.includes(l))!;
    const r1 = pensar(s, fora, ctx(now + 5000));
    expect(atual(r1.estado, now + 5000)!.forca!.erros).toBe(1);
    expect(r1.fala!.texto).toContain('🤍');
    // uma letra que tem
    const r2 = pensar(r1.estado, alvo[0]!, ctx(now + 9000));
    expect(atual(r2.estado, now + 9000)!.forca!.letras).toContain(alvo[0]);
    expect(r2.fala!.texto.split('\n').length).toBeGreaterThanOrEqual(2);
    // chuta a palavra inteira
    const r3 = pensar(r2.estado, palavra, ctx(now + 15000));
    expect(r3.intencao).toBe('atividade.forca.fim');
    expect(atual(r3.estado, now + 15000)).toBeNull();
    expect(r3.estado.memoria.cerebro.atividades.placar.forca).toEqual({ voce: 1, ela: 0 });
    expect(r3.fala!.texto).toMatch(/placar: você 1 × 0 eu/);
  });

  it('mensagem que não é jogada vai para a conversa e o jogo continua', () => {
    const { s, now } = conversa(['bora jogar forca']);
    const r = pensar(s, 'kkkkk você é muito boa nisso', ctx(now + 5000));
    expect(r.intencao.startsWith('atividade')).toBe(false);
    expect(atual(r.estado, now + 5000)?.tipo).toBe('forca');
  });

  it('seis erros: ela ganha e revela a palavra; desistir também revela', () => {
    const { s, now } = conversa(['bora jogar forca']);
    const alvo = atual(s, now)!.forca!.palavra.normalize('NFD').replace(/[̀-ͯ]/g, '');
    const erradas = 'abcdefghijlmnopqrstuvxz'.split('').filter((l) => !alvo.includes(l)).slice(0, 6);
    let st = s;
    let r: cerebro.Pensamento | null = null;
    erradas.forEach((l, i) => {
      r = pensar(st, l, ctx(now + (i + 1) * 4000));
      st = r.estado;
    });
    expect(r!.intencao).toBe('atividade.forca.fim');
    expect(r!.fala!.texto).toContain(atual(s, now)!.forca!.palavra);
    expect(st.memoria.cerebro.atividades.placar.forca).toEqual({ voce: 0, ela: 1 });
    const d = conversa(['bora jogar forca', 'desisto']);
    expect(d.rs[1]!.intencao).toBe('atividade.forca.fim');
    expect(d.rs[1]!.fala!.texto).toMatch(/a palavra era/);
  });

  it('a atividade parada há mais de 30 min some', () => {
    const { s, now } = conversa(['bora jogar forca']);
    expect(atual(s, now + 31 * 60_000)).toBeNull();
    const r = pensar(s, 'a', ctx(now + 31 * 60_000));
    expect(r.intencao.startsWith('atividade')).toBe(false);
  });
});

describe('atividades: jogo da velha', () => {
  it('sem filtro (intensidade 3) ela nunca perde', () => {
    // você sempre joga a primeira casa livre; ela joga perfeito
    for (let semente = 1; semente <= 6; semente++) {
      let s = novoEstado(T0 - 20 * 86_400_000);
      let now = T0;
      let r = pensar(s, 'jogo da velha', ctx(now, 3, semente));
      s = r.estado;
      for (let i = 0; i < 6 && AT.atividadeAtual(s, now); i++) {
        const casas = AT.atividadeAtual(s, now)!.velha!.casas;
        const livre = casas.findIndex((c) => !c);
        now += 3000;
        r = pensar(s, String(livre + 1), ctx(now, 3, semente + i));
        s = r.estado;
      }
      expect(s.memoria.cerebro.atividades.placar.velha?.voce ?? 0).toBe(0);
    }
  });

  it('casa ocupada não vale; os botões são as casas livres', () => {
    const { rs, s, now } = conversa(['jogo da velha', '5']);
    expect(rs[1]!.fala!.opcoes!.map((o) => o.rotulo)).not.toContain('5');
    const r = pensar(s, '5', ctx(now + 3000));
    expect(r.fala!.texto).toMatch(/ocupada|dono/);
  });
});

describe('atividades: adivinha o número e palavras encadeadas', () => {
  it('mais/menos até acertar (busca binária acha em até 7)', () => {
    let { s, now } = conversa(['bora jogar adivinha o número']);
    let lo = 1, hi = 100;
    let r: cerebro.Pensamento | null = null;
    for (let i = 0; i < 8; i++) {
      const x = Math.floor((lo + hi) / 2);
      now += 4000;
      r = pensar(s, String(x), ctx(now));
      s = r.estado;
      if (r.intencao === 'atividade.numero.fim') break;
      if (/mais ⬆️/.test(r.fala!.texto)) lo = x + 1;
      else hi = x - 1;
    }
    expect(r!.intencao).toBe('atividade.numero.fim');
    expect(s.memoria.cerebro.atividades.placar.numero).toEqual({ voce: 1, ela: 0 });
  });

  it('encadeadas: letra errada e repetida não valem; ela responde com a letra certa', () => {
    const { s, now } = conversa(['palavras encadeadas']);
    const e = atual(s, now)!.encadeadas!;
    const errada = e.letra === 'z' ? 'amor' : 'zebra';
    const r1 = pensar(s, errada, ctx(now + 4000));
    expect(r1.fala!.texto).toMatch(/tem que começar com/);
    const certa = { a: 'abelha', e: 'escola', o: 'ovelha', i: 'ilha', u: 'uva', s: 'sapo', r: 'rio', l: 'lua', m: 'mar', z: 'zebra', x: 'xadrez' }[e.letra] ?? `${e.letra}aaa`;
    const r2 = pensar(r1.estado, certa, ctx(now + 8000));
    const e2 = atual(r2.estado, now + 8000)!.encadeadas!;
    expect(e2.rodadas).toBe(1);
    expect(e2.usadas).toContain(certa);
    // a palavra dela começa com a última letra da sua
    const dela = e2.usadas.at(-1)!;
    expect(dela[0]).toBe(AT.ultimaLetra(certa));
    const r3 = pensar(r2.estado, certa, ctx(now + 12000));
    expect(atual(r3.estado, now + 12000)!.encadeadas!.rodadas).toBe(1);
  });

  it('encadeadas: demorou mais de 30 s, ela comenta', () => {
    const { s, now } = conversa(['palavras encadeadas']);
    const l = atual(s, now)!.encadeadas!.letra;
    const w = { a: 'abelha', e: 'escola', o: 'ovelha', i: 'ilha', u: 'uva', s: 'sapo', r: 'rio', l: 'lua', m: 'mar', z: 'zebra', x: 'xadrez' }[l] ?? `${l}aaa`;
    const r = pensar(s, w, ctx(now + 45_000));
    expect(r.traco.join(' ')).toMatch(/45s/);
  });
});

describe('atividades: verdade ou desafio', () => {
  it('a resposta fica guardada e a voz pode reescrever só a reação', () => {
    const { rs, s } = conversa(['verdade ou desafio', 'verdade', 'uma vez eu chorei vendo up', 'desafio']);
    expect(rs[2]!.intencao).toBe('atividade.verdade.resposta');
    expect(rs[2]!.atividade?.tipo).toBe('reacao');
    expect(rs[2]!.atividade?.exato).toBe('mais uma: verdade ou desafio?');
    expect(rs[2]!.fala!.texto.endsWith('mais uma: verdade ou desafio?')).toBe(true);
    expect(s.memoria.cerebro.atividades.verdades.at(-1)?.r).toBe('uma vez eu chorei vendo up');
    expect(rs[3]!.fala!.texto).toMatch(/^desafio:/);
  });

  it('"não" é resposta (não é fuga)', () => {
    const { rs } = conversa(['verdade ou desafio', 'verdade', 'não']);
    expect(rs[2]!.intencao).toBe('atividade.verdade.resposta');
  });
});

describe('atividades: história a quatro mãos', () => {
  it('cada frase sua ganha uma dela; "fim" fecha e vira nota', () => {
    const { rs, s, now } = conversa([
      'vamos escrever uma história juntos?',
      'de repente, a porta rangeu sozinha.',
      'kkk',
      'a menina pegou a vela e desceu até o porão.',
      'fim',
    ]);
    expect(rs[1]!.atividade?.tipo).toBe('historia');
    expect(rs[1]!.atividade?.contexto).toContain('a porta rangeu sozinha.');
    // "kkk" não é frase da história
    expect(rs[2]!.intencao.startsWith('atividade')).toBe(false);
    const fim = rs[4]!;
    expect(fim.intencao).toBe('atividade.historia.fim');
    expect(fim.acao?.tipo).toBe('escreverNota');
    if (fim.acao?.tipo !== 'escreverNota') throw new Error('sem nota');
    expect(fim.acao.pasta).toBe('Ânima/Histórias');
    expect(fim.acao.texto).toContain('a menina pegou a vela e desceu até o porão.');
    expect(fim.acao.texto).toMatch(/^# /);
    expect(fim.acao.texto).toMatch(/\*[^*]+\*/);
    expect(atual(s, now)).toBeNull();
    expect(s.memoria.cerebro.atividades.historias).toBe(1);
  });

  it('a frase da voz entra na história no lugar da pronta; o final da voz troca na nota', () => {
    const { s, now } = conversa(['vamos escrever uma história juntos?', 'o vento derrubou o quadro da sala.']);
    const s2 = AT.registrarFraseDela(s, 'atrás do quadro, havia uma porta pequena.', now);
    expect(AT.historiaTexto(atual(s2, now)!.historia!)).toContain('atrás do quadro, havia uma porta pequena.');
    const e = AT.escritoDaHistoria('a porta', [{ de: 'voce', t: 'oi.' }, { de: 'ela', t: 'velho final.' }], now);
    const n = AT.finalDaVoz(e, 'velho final.', 'final novo.', 'o quadro torto');
    expect(n.texto).toContain('*final novo.*');
    expect(n.titulo).toBe('O quadro torto');
    expect(n.texto).toMatch(/^# O quadro torto/);
  });

  it('título: o substantivo que mais aparece, com artigo', () => {
    expect(AT.tituloDaHistoria('a vela caiu. a menina pegou a vela de novo. o piano tocou.')).toBe('a vela');
    expect(AT.tituloDaHistoria('o piano tocava e o piano chorava.')).toBe('o piano');
  });
});

describe('atividades: memória', () => {
  it('sobrevive a salvar e ler o estado (e lixo vira vazio)', () => {
    const { s, now } = conversa(['bora jogar forca', 'a']);
    const lido = lerEstado(JSON.parse(JSON.stringify(s)), now);
    expect(AT.atividadeAtual(lido, now)?.tipo).toBe('forca');
    expect(AT.lerAtividades({ atual: { tipo: 'xadrez' }, placar: 3 })).toEqual(AT.novasAtividades());
  });

  it('revanche logo depois recomeça o mesmo jogo', () => {
    const { rs } = conversa(['jogo da velha', 'desisto', 'revanche']);
    expect(rs[2]!.intencao).toBe('atividade.velha');
  });
});

describe('ausência: o plano com o app fechado', () => {
  const ctxA = (now: number, intensidade: 1 | 2 | 3 = 2): AU.CtxAusencia => ({ now, rand: sorteio(5), intensidade, nome: 'amor', silencio: false });

  it('tem convite, chamado com prazo e a cobrança logo depois, sem dois recados juntos', () => {
    const from = new Date(2026, 11, 11, 10, 0).getTime();
    const plano = AU.planoDeAusencia(novoEstado(from - 20 * 86_400_000), from, ctxA(from));
    const tipos = plano.map((r) => r.tipo);
    expect(tipos).toContain('saudade');
    expect(tipos).toContain('convite');
    expect(tipos).toContain('chamado');
    expect(tipos).toContain('cobrou');
    const c = plano.find((r) => r.tipo === 'chamado')!;
    const cob = plano.find((r) => r.tipo === 'cobrou')!;
    expect(c.ate).toBeGreaterThan(c.at);
    expect(cob.at).toBeGreaterThan(c.ate!);
    expect(c.corpo).toMatch(/\d+h/);
    for (let i = 1; i < plano.length; i++) {
      const juntos = plano[i]!.at - plano[i - 1]!.at < 40 * 60_000;
      if (juntos) expect([plano[i - 1]!.tipo, plano[i]!.tipo].sort()).toEqual(['chamado', 'cobrou']);
    }
    expect(new Set(plano.map((r) => r.id)).size).toBe(plano.length);
    for (const r of plano) expect(AU.idsAusencia()).toContain(r.id);
  });

  it('recados novos não chegam de madrugada', () => {
    const from = new Date(2026, 11, 11, 22, 30).getTime();
    const plano = AU.planoDeAusencia(novoEstado(from - 20 * 86_400_000), from, ctxA(from));
    for (const r of plano.filter((x) => x.tipo !== 'saudade' && x.tipo !== 'cobrou')) {
      const h = new Date(r.at).getHours();
      expect(h >= 8 && h < 23, `${r.tipo} às ${h}h`).toBe(true);
    }
    expect(plano.some((r) => r.tipo === 'bomdia')).toBe(true);
  });

  it('o assunto da conversa vira recado; o recado escrito pela voz tem prioridade', () => {
    // (a rede lê "eco" aqui; as palavras dizem que é trabalho)
    const { s, now } = conversa(['meu chefe pegou no meu pé por causa de um relatório']);
    expect(AU.assuntoParaPuxar(s, now)).toBe('trabalho');
    expect(AU.assuntoParaPuxar(conversa(['oi', 'tudo bem?']).s, now)).toBeNull();
    const p1 = AU.planoDeAusencia(s, now, ctxA(now));
    expect(p1.some((r) => r.tipo === 'assunto')).toBe(true);
    const s2 = AU.guardarRecado(s, 'e o relatório, saiu?', now);
    const p2 = AU.planoDeAusencia(s2, now, ctxA(now));
    expect(p2.find((r) => r.tipo === 'assunto')?.corpo).toBe('e o relatório, saiu?');
  });

  it('na volta: dentro do prazo ela comemora; atrasado ela cobra; o plano se apaga', () => {
    const from = new Date(2026, 11, 11, 10, 0).getTime();
    const s0 = novoEstado(from - 20 * 86_400_000);
    const plano = AU.planoDeAusencia(s0, from, ctxA(from));
    const s1 = AU.registrarPlano(s0, plano, from);
    const c = plano.find((r) => r.tipo === 'chamado')!;
    const dentro = AU.voltou(s1, c.at + 10 * 60_000, ctxA(c.at + 10 * 60_000));
    expect(dentro.motivo).toBe('prazo');
    expect(dentro.estado.memoria.cerebro.ausencia.cumpridos).toBe(1);
    expect(dentro.estado.memoria.cerebro.ausencia.plano).toEqual([]);
    const tarde = AU.voltou(s1, c.ate! + 3 * 3_600_000, ctxA(c.ate! + 3 * 3_600_000));
    expect(tarde.motivo).toBe('atrasado');
    expect(tarde.estado.memoria.cerebro.ausencia.falhados).toBe(1);
    expect(tarde.fala?.texto).toBeTruthy();
    // e o próximo plano não traz outro chamado tão cedo
    const depois = AU.planoDeAusencia(dentro.estado, c.at + 20 * 60_000, ctxA(c.at + 20 * 60_000));
    expect(depois.some((r) => r.tipo === 'chamado')).toBe(false);
  });

  it('na volta logo depois do convite: ela chama para jogar, com botão', () => {
    const from = new Date(2026, 11, 11, 10, 0).getTime();
    const s0 = novoEstado(from - 20 * 86_400_000);
    const plano = AU.planoDeAusencia(s0, from, ctxA(from));
    const conv = plano.find((r) => r.tipo === 'convite')!;
    // só o convite chegou (volta antes do chamado)
    const v = AU.voltou(AU.registrarPlano(s0, plano.filter((r) => r.at <= conv.at), from), conv.at + 15 * 60_000, ctxA(conv.at + 15 * 60_000));
    expect(v.motivo).toBe('convite');
    expect(v.fala?.opcoes?.[0]?.resposta).toBe(AT.ATIVIDADES[conv.atividade!].pedido);
  });

  it('nada chegou: a chegada de sempre', () => {
    const from = new Date(2026, 11, 11, 10, 0).getTime();
    const s0 = novoEstado(from - 20 * 86_400_000);
    const s1 = AU.registrarPlano(s0, AU.planoDeAusencia(s0, from, ctxA(from)), from);
    expect(AU.voltou(s1, from + 10 * 60_000, ctxA(from + 10 * 60_000)).fala).toBeNull();
  });
});
