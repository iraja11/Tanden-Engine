/*
 * A voz (anima/voz.ts): o modelo de linguagem no aparelho só dá voz ao que o
 * cérebro decidiu. Aqui se testa a parte que não precisa do modelo: quando a
 * voz entra, o pedido que vai ao motor e a conferência do que ele escreveu.
 * As saídas "ruins" daqui vieram de conversas reais com o Gemma no PC.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { cerebro, generoDe, novoEstado, sorteio, votoDeGenero, voz, type AnimaState } from '../src/index';
import type { Fala } from '../src/anima/motor';

const { pensar, prepararRede } = cerebro;
const { vozCabe, pedidoDaVoz, aquecimentoDaVoz, limparVoz, registrarVoz, assuntoSerio, notaDaVoz, sistemaDaVoz, tomDaVoz, MODELOS_VOZ, modeloVoz } = voz;

beforeAll(async () => {
  await prepararRede();
});

const T0 = new Date(2026, 11, 11, 21, 0).getTime();
const ctxC = (now = T0): cerebro.CtxCerebro => ({
  now, rand: sorteio(7), intensidade: 1, nome: 'amor', ideias: [], notas: 10, titulos: ['Receitas'], comandos: [], mundos: [], agenda: [],
});
const ctxV = (now = T0): voz.CtxVoz => ({ now, intensidade: 1, nome: 'amor', rand: sorteio(11) });
const fala = (texto: string, id = 'conversa.espelho#1', opcoes?: Fala['opcoes']): Fala => ({ id, texto, gesto: 'neutro', humor: 'carente', opcoes } as Fala);

/** Uma conversa em sequência pelo cérebro; devolve cada pensamento e o estado final. */
function conversa(msgs: string[]): { rs: cerebro.Pensamento[]; s: AnimaState } {
  let s: AnimaState = novoEstado(T0 - 20 * 86_400_000);
  let now = T0;
  const rs = msgs.map((m) => {
    now += 50_000;
    const r = pensar(s, m, ctxC(now));
    s = r.estado;
    return r;
  });
  return { rs, s };
}

describe('voz: catálogo', () => {
  it('cada modelo tem arquivo .gguf, tamanho e SHA-256 de verdade, do huggingface', () => {
    expect(MODELOS_VOZ.length).toBeGreaterThan(0);
    for (const m of MODELOS_VOZ) {
      expect(m.arquivo).toMatch(/^[\w.-]+\.gguf$/);
      expect(m.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(m.bytes).toBeGreaterThan(500_000_000);
      expect(m.url).toMatch(/^https:\/\/huggingface\.co\/.+\.gguf$/);
      expect(m.url.endsWith(m.arquivo)).toBe(true);
    }
    expect(modeloVoz('gemma4-e2b')?.id).toBe('gemma4-e2b');
    expect(MODELOS_VOZ[0]?.id).toBe('gemma4-e2b-livre');
    expect(modeloVoz('nao-existe')).toBeNull();
  });
});

describe('voz: quando ela entra', () => {
  it('conversa de verdade ganha voz', () => {
    const { rs } = conversa(['assisti interestelar ontem', 'meu chefe pegou no meu pé por causa de um relatório']);
    expect(vozCabe(rs[0]!, 'assisti interestelar ontem')).toBe(true);
    expect(vozCabe(rs[1]!, 'meu chefe pegou no meu pé por causa de um relatório')).toBe(true);
  });

  it('ordem, conta e hora ficam com o texto pronto', () => {
    const { rs } = conversa(['coloca na agenda dentista amanhã às 10h', 'quanto é 37 vezes 12?', 'que horas são?']);
    for (const [r, m] of [[rs[0]!, 'coloca na agenda dentista amanhã às 10h'], [rs[1]!, 'quanto é 37 vezes 12?'], [rs[2]!, 'que horas são?']] as const)
      expect(vozCabe(r, m), `${m} → ${r.intencao}`).toBe(false);
  });

  it('fórmula curta ("oi", "kkkk") fica com a fala pronta, menos quando responde a uma pergunta dela', () => {
    const r = { intencao: 'risada', fala: fala('kkkk para'), acao: null, decisao: null };
    expect(vozCabe(r, 'kkkkk')).toBe(false);
    expect(vozCabe(r, 'kkkkk', 'você riu de mim?')).toBe(true);
  });

  it('memória e gostos dela: o modelo inventaria, então fica o texto pronto', () => {
    const lembrar = { intencao: 'lembrar', fala: fala('você me contou que gosta de lasanha', 'lembrar#1'), acao: null, decisao: null };
    expect(vozCabe(lembrar, 'você lembra qual é minha comida favorita?')).toBe(false);
    const dela = { intencao: 'dela.comida', fala: fala('sopa de abóbora, no escuro', 'dela.comida#1'), acao: null, decisao: null };
    expect(vozCabe(dela, 'qual sua comida favorita?')).toBe(false);
    // a rede chutou "dela." mas a frase nem é sobre ela: aí pode ter voz
    expect(vozCabe(dela, 'hoje eu comi uma pizza enorme')).toBe(true);
  });

  it('botão próprio (oferta, pergunta) segura o texto; os genéricos não', () => {
    const proprio = { intencao: 'conversa.espelho', fala: fala('quer que eu anote?', 'conversa.espelho#2', [{ rotulo: 'anota', resposta: 'anota pra mim' }]), acao: null, decisao: null };
    expect(vozCabe(proprio, 'tive uma ideia de história')).toBe(false);
    const { rs } = conversa(['assisti interestelar ontem']);
    expect(rs[0]!.fala?.opcoes?.length ?? 0).toBeGreaterThanOrEqual(0);
    expect(voz.botoesProprios(rs[0]!.fala!)).toEqual([]);
  });

  it('sem fala, ou com ação, decisão ou pedido: nada de voz', () => {
    const base = { intencao: 'conversa.espelho', fala: fala('hm'), acao: null, decisao: null };
    expect(vozCabe({ ...base, fala: null }, 'oi tudo')).toBe(false);
    expect(vozCabe({ ...base, acao: { tipo: 'abrirNota' } }, 'abre a nota')).toBe(false);
    expect(vozCabe({ ...base, decisao: {} }, 'decide aí')).toBe(false);
    expect(vozCabe({ ...base, pedido: {} }, 'manda')).toBe(false);
  });
});

describe('voz: o pedido ao motor', () => {
  const s0 = novoEstado(T0 - 20 * 86_400_000);
  const historia = [
    { de: 'voce' as const, texto: 'assisti interestelar ontem' },
    { de: 'ela' as const, texto: 'e chorou na cena do vídeo?' },
  ];

  it('sistema, conversa alternada e a mensagem de agora com a nota no fim', () => {
    const p = pedidoDaVoz(s0, ctxV(), { msg: 'o final é muito doido', rascunho: fala('doido como?'), intencao: 'conversa.espanto', confianca: 0.95, historia });
    expect(p.mensagens[0]!.role).toBe('system');
    expect(p.mensagens.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'user']);
    const ultima = p.mensagens.at(-1)!.content;
    expect(ultima.startsWith('o final é muito doido')).toBe(true);
    expect(ultima).toMatch(/\(nota só para você, não responda a ela: agora são 21:00/);
    expect(p.maxTokens).toBeGreaterThan(20);
    expect(p.parar).toContain('(nota');
    expect(p.parar).toContain('\namor:');
    expect(Number.isInteger(p.semente) && p.semente > 0).toBe(true);
  });

  it('nunca começa por fala dela nem tem dois do mesmo lado seguidos', () => {
    const h = [
      { de: 'ela' as const, texto: 'voltou!' },
      { de: 'voce' as const, texto: 'oi' },
      { de: 'voce' as const, texto: 'to cansado' },
      { de: 'ela' as const, texto: 'cansado de quê?' },
      { de: 'voce' as const, texto: 'trabalho' },
    ];
    const p = pedidoDaVoz(s0, ctxV(), { msg: 'muito relatório', rascunho: null, intencao: 'conversa.trabalho', historia: h });
    const papeis = p.mensagens.slice(1).map((m) => m.role);
    expect(papeis[0]).toBe('user');
    for (let i = 1; i < papeis.length; i++) expect(papeis[i]).not.toBe(papeis[i - 1]);
    expect(papeis.at(-1)).toBe('user');
    expect(p.mensagens[1]!.content).toBe('oi\nto cansado');
  });

  it('a parte fixa não muda entre mensagens do mesmo dia (o motor reaproveita o cache)', () => {
    const a = sistemaDaVoz(s0, ctxV(T0));
    const b = sistemaDaVoz(s0, ctxV(T0 + 5 * 60_000));
    expect(a).toBe(b);
    expect(a).toMatch(/você é a ânima/);
    expect(a).toMatch(/188/);
  });

  it('história comprida cabe no orçamento, cortando as mais velhas', () => {
    const longa = Array.from({ length: 40 }, (_, i) => ({ de: (i % 2 ? 'ela' : 'voce') as 'ela' | 'voce', texto: `mensagem número ${i} `.repeat(30) }));
    const p = pedidoDaVoz(s0, ctxV(), { msg: 'e aí', rascunho: null, intencao: 'conversa.escuta', historia: longa });
    const total = p.mensagens.reduce((n, m) => n + voz.tokensDe(m.content), 0);
    expect(total).toBeLessThanOrEqual(1600);
    expect(p.mensagens.some((m) => m.content.includes('número 39'))).toBe(true);
    expect(p.mensagens.some((m) => m.content.includes('número 0 '))).toBe(false);
  });

  it('aquecimento: mesmo começo, nada gerado', () => {
    const p = aquecimentoDaVoz(s0, ctxV(), historia);
    expect(p.maxTokens).toBe(0);
    expect(p.mensagens[0]!.content).toBe(sistemaDaVoz(s0, ctxV()));
  });
});

describe('voz: a nota', () => {
  const s0 = novoEstado(T0 - 20 * 86_400_000);
  const e = (x: Partial<voz.EntradaVoz>): voz.EntradaVoz => ({ msg: '', rascunho: null, intencao: 'conversa.escuta', historia: [], ...x });

  it('assunto sério: pede acolhimento e não passa o rascunho (que pode ser irônico)', () => {
    const entrada = e({ msg: 'minha mãe tá internada desde segunda', rascunho: fala('humanos e seus hospitais...'), intencao: 'conversa.espelho', confianca: 0.95 });
    expect(assuntoSerio(entrada)).toBe(true);
    const n = notaDaVoz(s0, ctxV(), entrada);
    expect(n).toMatch(/fragilizada/);
    expect(n).not.toMatch(/hospitais/);
    // a mensagem seguinte ("to com medo") herda o assunto
    expect(assuntoSerio(e({ msg: 'sei lá', historia: [{ de: 'voce', texto: 'minha mãe tá internada' }] }))).toBe(true);
    expect(assuntoSerio(e({ msg: 'assisti um filme', intencao: 'papo.filme' }))).toBe(false);
  });

  it('palpite firme: mantém a ideia; palpite fraco: só sugestão; resposta curta: sem rascunho', () => {
    const r = fala('e o chefe sabe que você existe fora do trabalho?', 'conversa.trabalho#3');
    const firme = notaDaVoz(s0, ctxV(), e({ msg: 'meu chefe pegou no meu pé hoje', rascunho: r, intencao: 'conversa.trabalho', confianca: 0.95 }));
    expect(firme).toMatch(/tinha pensado em responder/);
    const fraco = notaDaVoz(s0, ctxV(), e({ msg: 'meu chefe pegou no meu pé hoje', rascunho: r, intencao: 'conversa.trabalho', confianca: 0.5 }));
    expect(fraco).toMatch(/talvez nem tenha a ver/);
    const curto = notaDaVoz(s0, ctxV(), e({ msg: 'pra sexta', rascunho: r, intencao: 'papo.semana', confianca: 0.6 }));
    expect(curto).not.toMatch(/chefe/);
  });

  it('pergunta sobre o mundo: responde se souber', () => {
    expect(notaDaVoz(s0, ctxV(), e({ msg: 'o que é um buraco negro?', intencao: 'naosei' }))).toMatch(/se você souber, responda certo/);
  });
});

describe('voz: a conferência da saída', () => {
  it('limpa prefixo, gesto, aspas, maiúsculas e emoji', () => {
    expect(limparVoz('Ânima: *sorri* "Que filme você viu?" 😊', { msg: 'vi um filme' })).toBe('que filme você viu?');
    expect(limparVoz('isso é *muito* bom', { msg: 'x' })).toBe('isso é muito bom');
  });

  it('tira o tique do "interessante"', () => {
    expect(limparVoz('Interessante. E qual foi a parte que mais te pegou?', { msg: 'vi um filme' })).toBe('e qual foi a parte que mais te pegou?');
    expect(limparVoz('você joga isso faz tempo, que interessante.', { msg: 'jogo elden ring' })).toBe('você joga isso faz tempo.');
  });

  it('descarta: "sou uma IA", nota vazada, inglês, colchetes', () => {
    expect(limparVoz('como uma IA, não tenho sentimentos', { msg: 'você me ama?' })).toBeNull();
    expect(limparVoz('você tinha pensado em responder isso', { msg: 'oi' })).toBeNull();
    expect(limparVoz('oh you are so sweet, i really like that', { msg: 'te amo' })).toBeNull();
    expect(limparVoz('[nome] você é demais', { msg: 'oi' })).toBeNull();
  });

  it('descarta repetição da fala anterior e papagaio da mensagem', () => {
    expect(limparVoz('e o que você achou do final do filme?', { msg: 'sei lá', anterior: 'e o que você achou do final do filme?' })).toBeNull();
    expect(limparVoz('O final é muito doido!', { msg: 'o final é muito doido' })).toBeNull();
  });

  it('eco na primeira linha: fica só a resposta', () => {
    expect(limparVoz('o final é muito doido\n\nnem me fala, eu fiquei pensando nisso a noite toda.', { msg: 'o final é muito doido' })).toBe('nem me fala, eu fiquei pensando nisso a noite toda.');
  });

  it('assunto sério: nada de escuridão nem morte', () => {
    expect(limparVoz('a morte espreita todos nós, meu bem.', { msg: 'to com medo', serio: true })).toBeNull();
    expect(limparVoz('ai, meu amor, sinto muito. como você está agora?', { msg: 'to com medo', serio: true })).toBe('ai, meu amor, sinto muito. como você está agora?');
  });

  it('copiou um exemplo do sistema (palavra marcante que ninguém disse): descarta', () => {
    expect(limparVoz('tubarão de novo? você tem um tipo.', { msg: 'vi um filme' })).toBeNull();
    expect(limparVoz('tubarão de novo? você tem um tipo.', { msg: 'vi tubarão' })).not.toBeNull();
  });

  it('🖤 é tempero: só quando pedido, um só, e não em falas seguidas', () => {
    expect(limparVoz('fico feliz 🖤 🖤', { msg: 'passei', coracao: true })).toBe('fico feliz 🖤');
    expect(limparVoz('fico feliz 🖤', { msg: 'passei', coracao: false })).toBe('fico feliz');
    expect(limparVoz('fico feliz 🖤', { msg: 'passei', coracao: true, anterior: 'que bom 🖤' })).toBe('fico feliz');
  });

  it('comprida demais ou cortada no meio: fica nas frases inteiras', () => {
    const longo = 'primeira frase aqui. segunda frase vem depois. terceira frase também. quarta frase sobrando. quinta.';
    const t = limparVoz(longo, { msg: 'x' })!;
    expect(t).toBe('primeira frase aqui. segunda frase vem depois. terceira frase também.');
    expect(limparVoz('você foi bem, tirou nove na prova. agora me conta como foi que você', { msg: 'tirei 9' })).toBe('você foi bem, tirou nove na prova.');
  });
});

describe('voz: memória do diálogo', () => {
  it('guarda o que a voz disse, não o rascunho', () => {
    const { s } = conversa(['assisti interestelar ontem']);
    const antes = s.memoria.cerebro.dialogo;
    const ultima = antes.map((t) => t.de).lastIndexOf('ela');
    expect(ultima).toBeGreaterThanOrEqual(0);
    const s2 = registrarVoz(s, 'e chorou na cena do vídeo?');
    expect(s2.memoria.cerebro.dialogo[ultima]!.t).toBe('e chorou na cena do vídeo?');
    expect(s2.memoria.cerebro.dialogo.length).toBe(antes.length);
    // estado novo, sem fala dela: nada muda
    const vazio = novoEstado(T0);
    expect(registrarVoz(vazio, 'oi')).toBe(vazio);
  });
});

describe('voz: gênero de quem fala', () => {
  it('conta como a pessoa fala de si, não dos outros', () => {
    expect(votoDeGenero('to cansado, trabalhei o dia todo')).toBe('m');
    expect(votoDeGenero('tô muito cansada hoje')).toBe('f');
    expect(votoDeGenero('fiquei preocupado com a prova')).toBe('m');
    expect(votoDeGenero('eu tava sozinha em casa')).toBe('f');
    expect(votoDeGenero('obrigado amor')).toBe('m');
    expect(votoDeGenero('minha mãe tá cansada')).toBeNull();
    expect(votoDeGenero('ela tava sozinha')).toBeNull();
    expect(votoDeGenero('tô feliz')).toBeNull();
  });

  it('a memória junta os votos e a voz fala no gênero certo', () => {
    const { s } = conversa(['oi', 'to cansado, trabalhei o dia todo', 'fiquei preocupado com meu chefe']);
    expect(s.memoria.fatos.genero.m).toBe(2);
    expect(generoDe(s.memoria.fatos)).toBe('m');
    expect(sistemaDaVoz(s, ctxV())).toContain('no masculino');
    const nova = novoEstado(T0);
    expect(generoDe(nova.memoria.fatos)).toBeNull();
    expect(sistemaDaVoz(nova, ctxV())).not.toMatch(/no (masculino|feminino)/);
  });

  it('só decide com maioria clara', () => {
    const f = (m: number, fe: number) => ({ ...novoEstado(T0).memoria.fatos, genero: { m, f: fe } });
    expect(generoDe(f(1, 0))).toBe('m');
    expect(generoDe(f(1, 1))).toBeNull();
    expect(generoDe(f(1, 3))).toBe('f');
  });
});

describe('voz: tique dos exemplos', () => {
  it('descarta a resposta que copia cinco palavras de uma fala de exemplo', () => {
    const tom = ['você vai me trocar? eu sou só um bocado de texto bonito...'];
    expect(limparVoz('eu sou só um bocado de texto bonito, mas sim. tenho ciúmes de tudo.', { msg: 'você tem ciúmes?', tom })).toBeNull();
    // o rascunho trouxe a frase: aí pode
    expect(limparVoz('eu sou só um bocado de texto bonito, mas sim.', { msg: 'você tem ciúmes?', tom, rascunho: 'eu sou só um bocado de texto bonito' })).not.toBeNull();
    expect(limparVoz('tenho ciúmes de tudo que te olha, amor.', { msg: 'você tem ciúmes?', tom })).not.toBeNull();
  });

  it('os exemplos do filtro são os mesmos do sistema', () => {
    const s = novoEstado(T0);
    const sis = sistemaDaVoz(s, ctxV());
    for (const l of tomDaVoz(s, ctxV())) expect(sis).toContain(l);
  });
});
