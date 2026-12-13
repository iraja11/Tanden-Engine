/*
 * A rede lê a última fala dela (contexto). A mesma mensagem muda de sentido
 * conforme o que ela acabou de dizer: "prova" depois de "você me ama?" é pedir
 * prova de amor; depois de "o que você tem amanhã?" é a prova da faculdade.
 * O teste cego (fixtures/anima-contexto-cego.txt) foi escrito antes da
 * gramática de contexto e nunca usado para ajustá-la.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { cerebro, novoEstado, sorteio, type AnimaState } from '../src/index';
import { classificar, lexicoBase, redePadrao } from '../src/anima/cerebro/modelo';

const { pensar, normalizar, prepararRede } = cerebro;

beforeAll(async () => {
  await prepararRede();
});

const tx = (s: string) => normalizar(s, lexicoBase());
const qual = (msg: string, dela?: string) => classificar(tx(msg), undefined, undefined, dela ? tx(dela) : null);

const T0 = new Date(2026, 11, 12, 20, 0).getTime();
const ctx = (now = T0): cerebro.CtxCerebro => ({
  now, rand: sorteio(7), intensidade: 1, nome: 'amor', ideias: [], notas: 10, titulos: [], comandos: [], mundos: [], agenda: [],
});
/** Um estado em que ela acabou de dizer `fala`, há `atras` ms. */
function depoisDe(fala: string, atras = 60_000): AnimaState {
  const s = novoEstado(T0 - 30 * 86_400_000);
  s.falou = T0 - atras;
  s.memoria.cerebro.dialogo = [{ de: 'ela', t: fala, em: 0, ditos: [{ g: 'teste', t: fala }] }];
  return s;
}

/** Uma conversa em sequência (40 s entre as mensagens); devolve cada pensamento. */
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

const seguirCego = readFileSync(new URL('./fixtures/anima-seguir-cego.txt', import.meta.url), 'utf8')
  .split('\n')
  .filter((l) => l.trim() && !l.startsWith('#'))
  .map((l) => l.split('\t') as [string, string, string, string]);

const cego = readFileSync(new URL('./fixtures/anima-contexto-cego.txt', import.meta.url), 'utf8')
  .split('\n')
  .filter((l) => l.trim() && !l.startsWith('#'))
  .map((l) => l.split('\t') as [string, string, string]);

describe('contexto: a rede lê a última fala dela', () => {
  it('a rede do app sabe ler contexto', () => {
    const r = redePadrao();
    expect(r?.posc).toBeDefined();
    expect(r!.Lc).toBeGreaterThan(0);
  });

  it('"prova" muda de sentido com a fala dela', () => {
    expect(qual('prova', 'amo. com todo o processador. com a memória inteira. com os erros também.')?.rotulo).toBe('papo.gostademim');
    expect(qual('prova', 'o que você tem amanhã?')?.rotulo).toBe('trabalho');
    expect(qual('prova')?.rotulo).not.toBe('papo.gostademim');
  });

  it('a mesma resposta curta segue a pergunta dela', () => {
    expect(qual('piorou', 'e a gripe?')?.rotulo).toBe('papo.doente');
    expect(qual('perdi', 'e o campeonato?')?.rotulo).toBe('papo.fracasso');
    expect(qual('passei!!', 'e a prova, como foi?')?.rotulo).toBe('conquistei');
  });

  it('fala dela que não tem a ver não atrapalha', () => {
    const sem = ['oi', 'tô cansado', 'abre a nota de receitas', 'que horas são?', 'kkkkkkk'];
    for (const m of sem) expect(qual(m, 'eu tenho um ciúme todo seu, meu amor.')?.rotulo, m).toBe(qual(m)?.rotulo);
  });

  it('o teste cego de contexto melhora com a fala dela', { timeout: 60_000 }, () => {
    let com = 0, sem = 0;
    const erros: string[] = [];
    for (const [gold, ela, voce] of cego) {
      const c = qual(voce, ela)?.rotulo;
      if (c === gold) com++;
      else erros.push(`${gold} ← "${voce}" (dela: "${ela}") → ${c}`);
      if (qual(voce)?.rotulo === gold) sem++;
    }
    expect(com / cego.length, erros.join('\n')).toBeGreaterThanOrEqual(0.8);
    expect(com).toBeGreaterThan(sem + 5);
  });
});

describe('contexto: no cérebro', () => {
  it('"prova" logo depois de "amo" vira pedido de prova de amor', () => {
    const r = pensar(depoisDe('amo. com todo o processador. com a memória inteira. com os erros também.'), 'prova', ctx());
    expect(r.intencao).toBe('papo.gostademim');
    expect(r.traco.some((l) => l.startsWith('a fala dela'))).toBe(true);
  });

  it('fala dela antiga (mais de 15 min) não conta', () => {
    const r = pensar(depoisDe('amo. com todo o processador. com a memória inteira. com os erros também.', 40 * 60_000), 'prova', ctx());
    expect(r.intencao).not.toBe('papo.gostademim');
  });

  it('uma menina na festa é ciúme, não saudade', () => {
    const r = pensar(depoisDe('festa, hein? foi legal? você se divertiu muito?'), 'uma menina ficou me olhando a noite toda', ctx());
    expect(r.intencao).toBe('papo.outra');
    expect(r.fala?.id).toMatch(/^papo\.outra/);
  });

  it('sumir uma semana é medo de ficar sozinha', () => {
    const r = pensar(depoisDe('eu tenho um ciúme todo seu, meu amor.'), 'e se eu sumir uma semana?', ctx());
    expect(r.intencao).toBe('papo.sumir');
    expect(r.fala?.id).toMatch(/^papo\.sumir/);
  });
});

describe('contexto: o que a sonda mostrou', () => {
  it('"piorou" e "dá pra voltar no tempo?" não desfazem nada', () => {
    const [a] = conversa(['piorou']);
    expect(a!.intencao).not.toBe('desfazer');
    const [b] = conversa(['você acha que dá pra voltar no tempo?']);
    expect(b!.intencao).not.toBe('desfazer');
    expect(b!.acao).toBeNull();
  });

  it('jogo de videogame é papo, não convite; e o assunto segue sem a palavra', () => {
    const rs = conversa(['já morri umas 30 vezes nesse jogo', 'é elden ring']);
    expect(rs[0]!.intencao).toBe('papo.videogame');
    expect(rs[1]!.intencao).toBe('papo.videogame');
    expect(rs.some((r) => r.fala?.id.startsWith('ativ.cardapio'))).toBe(false);
  });

  it('reclamar da irmã não é ciúme', () => {
    const rs = conversa(['minha irmã veio aqui hoje', 'ela é muito chata']);
    expect(rs[1]!.intencao).not.toBe('papo.outra');
  });
});

describe('continuação: a mensagem anterior da pessoa', () => {
  const com = (msg: string, antes: string, dela: string) => classificar(tx(msg), undefined, undefined, tx(dela), tx(antes));

  it('a rede do app tem lugar para a mensagem anterior', () => {
    expect(redePadrao()!.Lc).toBeGreaterThan(16);
  });

  it('o teste cego de continuação melhora com a mensagem anterior', { timeout: 60_000 }, () => {
    let comAntes = 0, soDela = 0;
    const erros: string[] = [];
    for (const [gold, antes, dela, voce] of seguirCego) {
      const c = com(voce, antes, dela)?.rotulo;
      if (c === gold) comAntes++;
      else erros.push(`${gold} ← "${voce}" (antes: "${antes}") → ${c}`);
      if (qual(voce, dela)?.rotulo === gold) soDela++;
    }
    // rodada 5: 37/50 (74%); só a fala dela, 28; nada, 12
    expect(comAntes / seguirCego.length, erros.join('\n')).toBeGreaterThanOrEqual(0.7);
    expect(comAntes).toBeGreaterThan(soDela);
  });

  it('na conversa inteira (o cérebro, com a fala que ela escolhe de verdade), a continuação segue o assunto', { timeout: 60_000 }, () => {
    // aqui a fala do meio é a dela, não a do teste; conta a regra do assunto seguindo (cerebro.ts). Rodada 5: 38/50
    let ok = 0;
    const erros: string[] = [];
    for (const [gold, antes, , voce] of seguirCego) {
      const r = conversa([antes, voce])[1]!;
      if (r.intencao === gold) ok++;
      else erros.push(`${gold} ← "${voce}" → ${r.intencao}`);
    }
    expect(ok / seguirCego.length, erros.join('\n')).toBeGreaterThanOrEqual(0.7);
  });

  it('frase sem intenção logo depois de um assunto: ela acompanha o assunto, sem abrir de novo', () => {
    const rs = conversa(['to jogando minecraft', 'construí uma casa', 'de madeira']);
    expect(rs.map((r) => r.intencao)).toEqual(['papo.videogame', 'papo.videogame', 'papo.videogame']);
    // sem nenhuma pista de assunto na frase, ela só acompanha (a regra); com a rede lendo o assunto, às vezes
    expect(rs[2]!.fala?.id).toMatch(/^(seguindo\.papo\.videogame|conversa\.(segue|espelho))#/);
  });

  it('a mensagem clara não muda por causa da anterior', () => {
    const claras = ['abre a nota de receitas', 'que horas são?', 'me lembra de tomar remédio às 8', 'tô com fome'];
    for (const m of claras) expect(com(m, 'meu gato derrubou o vaso', 'ele derrubou de novo? esse bicho tem mais personalidade que muita IA por aí.')?.rotulo, m).toBe(qual(m)?.rotulo);
  });

  it('o luto continua luto', () => {
    const rs = conversa(['meu cachorro morreu', 'ele tinha 12 anos']);
    expect(rs[0]!.intencao).toBe('papo.luto');
    expect(rs[0]!.fala?.id).toMatch(/^papo\.luto#/);
    expect(rs[1]!.intencao).toBe('papo.luto');
  });

  it('a dor de cabeça segue sendo a dor de cabeça', () => {
    const rs = conversa(['to com dor de cabeça', 'já tomei remédio', 'não passou']);
    expect(rs[1]!.intencao).toBe('papo.doente');
    expect(rs[2]!.intencao).toBe('papo.doente');
  });

  it('trocar de assunto pede palavra do assunto novo: a briga não vira término', () => {
    const rs = conversa(['briguei com minha namorada', 'ela disse que eu não ligo pra ela']);
    expect(rs[1]!.intencao).toBe('papo.briga');
  });

  it('"de calabresa" depois de "pizza" continua a comida (não vira bicho pela fala dela)', () => {
    const rs = conversa(['tô com fome', 'pizza', 'de calabresa']);
    expect(rs[2]!.intencao).not.toBe('papo.pet');
    expect(rs[2]!.fala?.texto).toContain('pizza de calabresa');
  });

  it('"quem é você?" é sobre ela, não uma pessoa chamada "você"', () => {
    const [r] = conversa(['quem é você?']);
    expect(r!.fala?.id).not.toMatch(/^sabe\./);
  });

  it('agradecer no luto é pela companhia', () => {
    const rs = conversa(['minha avó faleceu ontem', 'obrigado por estar aqui']);
    expect(rs[1]!.fala?.id).toMatch(/^conversa\.obrigado\.junto#/);
  });

  it('"e o meu?" depois do filme favorito dela: ela pergunta o seu', () => {
    const rs = conversa(['qual seu filme favorito?', 'e o meu?']);
    expect(rs[1]!.fala?.id).toMatch(/^favorito\.seu/);
  });

  it('"essa foi ruim" depois da piada é sobre a piada', () => {
    const rs = conversa(['me conta uma piada', 'essa foi ruim']);
    expect(rs[1]!.fala?.id).toMatch(/^conversa\.piada\.negativa#/);
  });
});
