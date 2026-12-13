/*
 * A leitura (cerebro/leitura.ts): o palpite da rede tem de se sustentar na
 * própria frase. As frases daqui vieram de conversas em que ela respondia
 * "nada a ver": ordem cumprida sem ninguém pedir, assunto sem nenhuma palavra
 * do assunto, pergunta sobre o mundo respondida com "sim!".
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { cerebro, novoEstado, sorteio, type AnimaState } from '../src/index';
import { deAssunto, opiniao, ordemSemPedido, pede, perguntaDeSaber, relata, temAncora } from '../src/anima/cerebro/leitura';
import { classificar, lexicoBase } from '../src/anima/cerebro/modelo';

const { pensar, normalizar, prepararRede } = cerebro;

beforeAll(async () => {
  await prepararRede();
});

const T0 = new Date(2026, 11, 10, 21, 0).getTime();
const ctx = (now = T0, x: Partial<cerebro.CtxCerebro> = {}): cerebro.CtxCerebro => ({
  now, rand: sorteio(7), intensidade: 1, nome: 'amor', ideias: [], notas: 10, titulos: ['Receitas'], comandos: [], mundos: [], agenda: [], ...x,
});
const tx = (s: string) => normalizar(s, lexicoBase());

/** Uma conversa em sequência; devolve cada pensamento. */
function conversa(msgs: string[]): cerebro.Pensamento[] {
  let s: AnimaState = novoEstado(T0 - 30 * 86_400_000);
  let now = T0;
  return msgs.map((m) => {
    now += 40_000;
    const r = pensar(s, m, ctx(now));
    s = r.estado;
    return r;
  });
}

describe('leitura: pedido e relato', () => {
  it('reconhece pedido em qualquer forma', () => {
    for (const m of ['coloca na agenda reunião sexta', 'me lembra de beber água', 'pode marcar dentista amanhã?', 'anima, abre minha nota', 'tenho prova dia 2, coloca no calendário', 'onde eu anotei a receita?'])
      expect(pede(tx(m)), m).toBe(true);
    for (const m of ['meu amigo me chamou pra jogar', 'fui no mercado', 'ela tá internada desde segunda']) expect(pede(tx(m)), m).toBe(false);
  });

  it('reconhece relato (passado, estado)', () => {
    for (const m of ['meu professor passou uma lista enorme', 'tô pensando em trocar de curso', 'ela tá internada desde segunda', 'esqueci o que fui comprar']) expect(relata(tx(m)), m).toBe(true);
    expect(relata(tx('prova de cálculo quinta às 10'))).toBe(false);
  });

  it('ordem sem pedido: relato não manda; telegráfico e registro continuam valendo', () => {
    expect(ordemSemPedido('cmd.agenda', tx('meu amigo me chamou pra jogar valorant mas eu tenho prova sexta'), 0.82)).toBe(true);
    expect(ordemSemPedido('cmd.agenda', tx('prova de cálculo quinta às 10'), 0.9)).toBe(false);
    expect(ordemSemPedido('cmd.agua', tx('acabei de tomar água'), 0.9)).toBe(false);
    expect(ordemSemPedido('cmd.calar', tx('calma'), 1)).toBe(true);
    expect(ordemSemPedido('cmd.calar', tx('fica quieta um pouco'), 0.9)).toBe(false);
  });

  it('pergunta de opinião não é ordem ("você acha que dá pra voltar no tempo?")', () => {
    for (const m of ['você acha que dá pra voltar no tempo?', 'será que existe vida em marte?', 'e se a gente treinar junto?', 'é possível apagar uma memória?'])
      expect(opiniao(tx(m)), m).toBe(true);
    expect(ordemSemPedido('cmd.voltar', tx('você acha que dá pra voltar no tempo?'), 0.95)).toBe(true);
    expect(opiniao(tx('volta pra tela inicial'))).toBe(false);
    // "são 40 exercícios" conta, não manda treinar
    expect(relata(tx('são 40 exercícios'))).toBe(true);
  });
});

describe('leitura: âncoras dos assuntos', () => {
  it('assunto precisa de palavra do assunto; intenção de forma não', () => {
    expect(deAssunto('papo.transito')).toBe(true);
    expect(temAncora('papo.transito', tx('o final é muito doido'))).toBe(false);
    expect(temAncora('papo.transito', tx('o ônibus atrasou de novo'))).toBe(true);
    expect(temAncora('papo.filme', tx('assisti interestelar ontem'))).toBe(true);
    expect(temAncora('sim', tx('aham'))).toBe(true);
  });

  it('não derruba nenhum acerto da rede nos conjuntos rotulados', { timeout: 60_000 }, () => {
    const lx = lexicoBase();
    const perdidas: string[] = [];
    for (const f of readdirSync('test/fixtures').filter((x) => x.startsWith('anima-intencoes'))) {
      for (const l of readFileSync(`test/fixtures/${f}`, 'utf8').split('\n')) {
        if (!l || l.startsWith('#') || !l.includes('\t')) continue;
        const [gold, frase] = l.split('\t') as [string, string];
        if (!frase.trim()) continue;
        const t = normalizar(frase, lx);
        const p = classificar(t);
        if (!p || p.rotulo !== gold) continue;
        const cmd = gold.startsWith('cmd.') && gold !== 'cmd.agenda_ver' && (ordemSemPedido(gold, t, p.p) || (p.p < 0.3 && !pede(t)));
        const anc = !gold.startsWith('cmd.') && p.p < 0.8 && !temAncora(gold, t);
        if (cmd || anc) perdidas.push(`${f}: ${gold} "${frase}"`);
      }
    }
    // hoje: nenhuma. Uma ou duas é aceitável se o ganho nas conversas compensar; mais que isso, revise as âncoras.
    expect(perdidas.length, perdidas.join('\n')).toBeLessThanOrEqual(2);
  });
});

describe('leitura: perguntas sobre o mundo', () => {
  it('acha o assunto e ignora perguntas sobre ela ou sobre você', () => {
    expect(perguntaDeSaber(tx('o que é um buraco negro?'))).toBe('buraco negro');
    expect(perguntaDeSaber(tx('quem descobriu o brasil?'))).toBe('brasil');
    expect(perguntaDeSaber(tx('como funciona a internet?'))).toBe('internet');
    expect(perguntaDeSaber(tx('o que é você?'))).toBeNull();
    expect(perguntaDeSaber(tx('o que é isso?'))).toBeNull();
    expect(perguntaDeSaber(tx('como funciona o meu plano?'))).toBeNull();
  });

  it('ela admite que não sabe em vez de responder "sim!"', () => {
    const [r] = conversa(['o que é um buraco negro?']);
    expect(r!.intencao).toBe('naosei');
    expect(r!.fala?.id).toMatch(/^conversa\.naosei/);
  });
});

describe('leitura: conversas que antes saíam "nada a ver"', () => {
  it('relato não vira ordem', () => {
    for (const m of ['meu professor de calculo passou uma lista enorme e eu nem sei por onde começar', 'cara to pensando em trocar de curso', 'ela tá internada desde segunda', 'meu amigo me chamou pra jogar valorant mas eu tenho prova sexta']) {
      const [r] = conversa([m]);
      expect(r!.acao, m).toBeNull();
      expect(r!.intencao.startsWith('cmd.'), m).toBe(false);
    }
  });

  it('compromisso contado vira oferta (botão), não ação', () => {
    const [r] = conversa(['meu amigo me chamou pra jogar valorant mas eu tenho prova sexta']);
    expect(r!.acao).toBeNull();
    const resposta = r!.fala?.opcoes?.[0]?.resposta ?? '';
    expect(resposta).toMatch(/^(coloca na agenda|me lembra): /);
    // e o botão funciona: é um pedido de verdade
    const [, r2] = conversa(['oi', resposta]);
    expect(r2!.intencao).toBe(resposta.startsWith('coloca') ? 'cmd.agenda' : 'cmd.lembrete');
  });

  it('"calma, ..." não manda ela calar a boca', () => {
    const [r] = conversa(['calma, é só uma colega']);
    expect(r!.acao).toBeNull();
    expect(r!.intencao).not.toBe('cmd.calar');
  });

  it('assunto sem palavra do assunto: escuta em vez de chutar', () => {
    // "pintou" puxa a rede para desenho (75%), mas a frase não é sobre desenho
    const [r] = conversa(['minha vizinha pintou a casa de amarelo']);
    expect(r!.intencao).not.toBe('papo.desenho');
    expect(r!.fala?.id).toMatch(/^conversa\.(escuta|espelho|eco)/);
  });

  it('o assunto que vem da fala dela não precisa de palavra do assunto', () => {
    // antes da rede ler a conversa, "o final é muito doido" era trânsito (68%) e ela só escutava
    const rs = conversa(['assisti interestelar ontem', 'o final é muito doido']);
    expect(rs[0]!.intencao).toBe('papo.filme');
    expect(rs[1]!.intencao).toBe('papo.filme');
    expect(rs[1]!.traco.some((l) => l.startsWith('a fala dela'))).toBe(true);
  });

  it('"fiquei 2 horas esperando" não diz a hora; "faz uma semana" não repete ordem', () => {
    const [h] = conversa(['fiquei 2 horas esperando']);
    expect(h!.intencao).not.toBe('hora');
    const [w] = conversa(['faz uma semana já']);
    expect(w!.intencao).not.toBe('repetir');
  });

  it('ordens de verdade continuam funcionando', () => {
    const rs = conversa(['me lembra de ligar pro dentista amanhã às 9', 'coloca na agenda reunião sexta 14h', 'abre minha nota de receitas']);
    expect(rs.map((r) => r.intencao)).toEqual(['cmd.lembrete', 'cmd.agenda', 'cmd.abrir_nota']);
  });
});

describe('leitura: continuações curtas', () => {
  it('"e comida?" depois de "qual sua cor favorita?" continua a pergunta', () => {
    const rs = conversa(['qual a sua cor favorita?', 'e comida?']);
    expect(rs[0]!.fala?.id).toMatch(/^dela\.cor/);
    expect(rs[1]!.fala?.id).toMatch(/^dela\.comida/);
  });

  it('"e de sol?" depois de "você gosta de chuva?" continua a opinião', () => {
    const rs = conversa(['você gosta de chuva?', 'e de sol?']);
    expect(rs[1]!.fala?.id).toMatch(/^opiniao\./);
    expect(rs[1]!.fala?.texto.toLowerCase()).toContain('sol');
  });

  it('"e se dividir por 5?" continua a conta', () => {
    const rs = conversa(['quanto é 15 vezes 23?', 'e se dividir por 5?', 'e mais 1?']);
    expect(rs[1]!.fala?.texto).toContain('69');
    expect(rs[2]!.fala?.texto).toContain('70');
  });
});

describe('leitura: nome e perguntas de volta', () => {
  it('"sobre o trabalho" não vira o nome "Sobre"', () => {
    let s: AnimaState = novoEstado(T0);
    s = { ...s, memoria: { ...s.memoria, espera: 'nome' } };
    const r = pensar(s, 'sobre o trabalho', ctx());
    expect(r.estado.memoria.fatos.nome).toBeNull();
    const r2 = pensar(s, 'Pedro', ctx());
    expect(r2.estado.memoria.fatos.nome).toBe('Pedro');
  });

  it('não emenda pergunta aleatória quando você perguntou algo', () => {
    for (let i = 0; i < 12; i++) {
      const r = pensar(novoEstado(T0), 'você lembra o que eu te falei ontem?', ctx(T0, { rand: sorteio(100 + i) }));
      expect(r.fala?.texto ?? '', `semente ${i}`).not.toMatch(/seu nome/);
    }
  });
});
