import { describe, expect, it } from 'vitest';
import { banco, cerebro, contrato, novoEstado, sorteio, type AnimaState } from '../src/index';

/*
 * A Ânima no Minecraft, o lado princesa: ela exige (flor, bolo, diamante, espada, nada de gato...), confere
 * sozinha pelo que o mod vê, recompensa, castiga e bate (de leve) quando você ignora, recusa ou faz o que ela
 * não gosta. E o ciúme: aldeão, lobo, outro jogador; e o equipamento que você dá para ela.
 */
describe('Ânima no Minecraft: exigências, tapas, ciúme e equipamento', () => {
  const { entenderMine, responderMine, reagirMine, tickMine, exigir, CATALOGO_EXIGE, lerMemoriaCerebro, paginasDe, nivelEquip, exigenciasPossiveis } = cerebro;
  const MIN = 60_000;
  const now = new Date(2026, 11, 11, 15, 0).getTime();
  const rot = { acordaAs: '06:00', horasSono: 7.5, diasTrabalho: [1, 2, 3, 4, 5] };
  const jogo: cerebro.EstadoMine = {
    jogador: 'Iraja', mundo: 'Novo Mundo', vida: 20, vidaMax: 20, fome: 20, dimensao: 'overworld', bioma: 'minecraft:plains', hora: 2000, clima: 'limpo',
    y: 64, segurando: 'iron_pickaxe', hostis: 0, modoDela: 'seguir', bolso: 0, armaDela: '', armaduraDela: 0,
  };
  const c = (x: Partial<cerebro.CtxMine> = {}): cerebro.CtxMine => ({ now, rand: sorteio(7), intensidade: 2, nome: 'amor', rotina: rot, jogo, ...x });
  const mc = (s: AnimaState) => s.memoria.cerebro.minecraft;
  const tapas = (r: cerebro.RespostaMine) => r.envios.filter((e) => e.t === 'tapa');
  /** um estado com essa exigência em aberto */
  const pedindo = (id: cerebro.IdExige, x: Partial<cerebro.CtxMine> = {}) => exigir(novoEstado(now), c(x), id)!.estado;

  it('entende pedir, perguntar, aceitar e recusar (só com uma exigência em aberto)', () => {
    expect(entenderMine('me pede alguma coisa')).toEqual({ tipo: 'exige', op: 'pedir' });
    expect(entenderMine('ânima, você quer alguma coisa?')).toEqual({ tipo: 'exige', op: 'pedir' });
    expect(entenderMine('o que você quer?', { exigindo: true })).toEqual({ tipo: 'exige', op: 'status' });
    expect(entenderMine('quanto falta?', { exigindo: true })).toEqual({ tipo: 'exige', op: 'status' });
    expect(entenderMine('sim dona', { exigindo: true })).toEqual({ tipo: 'exige', op: 'aceito' });
    expect(entenderMine('ok', { exigindo: true })).toEqual({ tipo: 'exige', op: 'aceito' });
    expect(entenderMine('não vou', { exigindo: true })).toEqual({ tipo: 'exige', op: 'recusa' });
    expect(entenderMine('nem fodendo', { exigindo: true })).toEqual({ tipo: 'exige', op: 'recusa' });
    // sem exigência, "não" é conversa; e as ordens continuam ganhando
    expect(entenderMine('não')).toBeNull();
    expect(entenderMine('não briga com eles', { exigindo: true })).toEqual({ tipo: 'acao', acao: 'paz' });
    expect(entenderMine('fica aqui', { exigindo: true })).toEqual({ tipo: 'acao', acao: 'ficar' });
    // frase longa não é resposta
    expect(entenderMine('não sei se vou conseguir estudar hoje de noite, tô cansado', { exigindo: true })).toBeNull();
  });

  it('entende o tapa pedido e o equipamento dela', () => {
    expect(entenderMine('me bate')).toEqual({ tipo: 'tapa' });
    expect(entenderMine('me dá um tapa ânima')).toEqual({ tipo: 'tapa' });
    expect(entenderMine('me devolve a espada')).toEqual({ tipo: 'equipamento', op: 'devolver' });
    expect(entenderMine('tira a armadura')).toEqual({ tipo: 'equipamento', op: 'devolver' });
    expect(entenderMine('o que você tá usando?')).toEqual({ tipo: 'equipamento', op: 'ver' });
    // as antigas continuam
    expect(entenderMine('me dá o que pegou')).toEqual({ tipo: 'acao', acao: 'dar' });
    expect(entenderMine('mata essa ovelha')).toMatchObject({ tipo: 'cacar' });
  });

  it('cada exigência tem fala de pedido na intensidade mínima dela', () => {
    const b = banco().falas;
    for (const m of CATALOGO_EXIGE) {
      const linhas = b[`mine.exige.pede.${m.id}`] ?? [];
      const cabe = linhas.some((l) => (typeof l === 'string' ? 1 : l.i ?? 1) <= m.i);
      expect(cabe, m.id).toBe(true);
    }
    for (const g of ['mine.exige.aceito', 'mine.exige.recusa', 'mine.exige.status', 'mine.exige.nada', 'mine.exige.progresso', 'mine.exige.ignorou', 'mine.exige.cumpriu', 'mine.exige.falhou',
      'mine.tapa.pedido', 'mine.tapa.revide', 'mine.ciume.aldeao', 'mine.ciume.domou', 'mine.ciume.outro', 'mine.vingou', 'mine.casaNova', 'mine.placa.territorio', 'mine.placa.altar',
      'mine.bilhete', 'mine.confiscou', 'mine.reverencia', 'mine.cuidou', 'mine.equipou.arma', 'mine.equipou.armadura', 'mine.equip.ver', 'mine.desequipou', 'mine.entrou.fugiu.tapa']) {
      expect(b[g]?.length ?? 0, g).toBeGreaterThan(0);
    }
  });

  it('só pede o que faz sentido agora (noite, equipamento, intensidade)', () => {
    const dia = exigenciasPossiveis(jogo, 1).map((m) => m.id);
    expect(dia).toContain('flores');
    expect(dia).toContain('espada');
    expect(dia).not.toContain('zumbis');
    expect(dia).not.toContain('reverencia');
    const noite = exigenciasPossiveis({ ...jogo, hora: 15000 }, 2).map((m) => m.id);
    expect(noite).toEqual(expect.arrayContaining(['zumbis', 'naoMorre', 'dormirJunto', 'reverencia']));
    expect(noite).not.toContain('flores');
    const armada = exigenciasPossiveis({ ...jogo, armaDela: 'diamond_sword', armaduraDela: 4 }, 2).map((m) => m.id);
    expect(armada).toContain('netherite');
    expect(armada).not.toContain('espada');
    expect(armada).not.toContain('armadura');
    expect(nivelEquip('netherite_sword')).toBe(4);
    expect(nivelEquip('wooden_sword')).toBe(0);
  });

  it('flores: pede, conta o progresso pelos presentes e recompensa', () => {
    const p = exigir(novoEstado(now), c(), 'flores')!;
    expect(mc(p.estado).exigencia).toMatchObject({ id: 'flores', ate: now + 10 * MIN, feito: 0 });
    expect(p.grupos[0]).toBe('mine.exige.pede.flores');
    let s = p.estado;
    const r1 = reagirMine(s, { tipo: 'presente', item: 'minecraft:poppy', n: 2 }, c({ now: now + MIN }));
    expect(r1.grupo).toBe('mine.exige.progresso');
    expect(r1.fala?.texto).toContain('1');
    s = r1.estado;
    expect(mc(s).exigencia?.feito).toBe(2);
    // presente que não é flor: a reação normal
    const lixo = reagirMine(s, { tipo: 'presente', item: 'dirt', n: 1 }, c({ now: now + 2 * MIN }));
    expect(lixo.grupo).not.toMatch(/^mine\.exige/);
    const r2 = reagirMine(s, { tipo: 'presente', item: 'cornflower', n: 1 }, c({ now: now + 3 * MIN }));
    expect(r2.grupo).toMatch(/^mine\.exige\.cumpriu/);
    expect(r2.envios).toContainEqual({ t: 'mimo' });
    expect(mc(r2.estado)).toMatchObject({ exigencia: null, exigeFeitas: 1 });
    expect(mc(r2.estado).presentes).toBe(2);
  });

  it('prazo vencido: falha, tapa e castigo', () => {
    const s = pedindo('bolo');
    const r = tickMine(s, c({ now: now + 26 * MIN, rand: () => 0.5 }), now - 10 * MIN)!;
    expect(r.grupo).toMatch(/^mine\.exige\.falhou/);
    expect(tapas(r)).toEqual([{ t: 'tapa', forca: 1 }]);
    // rand 0.5 na intensidade 2: birra
    expect(r.envios).toContainEqual({ t: 'birra', segundos: 300 });
    expect(r.fala?.texto).toMatch(/proteg|castigo/);
    expect(mc(r.estado)).toMatchObject({ exigencia: null, exigeFalhas: 1, tapas: 1 });
  });

  it('ignorou: depois de 3 min calado ela bate; respondendo, não', () => {
    const s = pedindo('bolo');
    const cedo = tickMine(s, c({ now: now + 2 * MIN }), now - 10 * MIN);
    expect(cedo).toBeNull();
    const r = tickMine(s, c({ now: now + 3 * MIN }), now - 10 * MIN)!;
    expect(r.grupo).toBe('mine.exige.ignorou');
    expect(tapas(r)).toHaveLength(1);
    // cobrou uma vez só
    expect(tickMine(r.estado, c({ now: now + 5 * MIN }), now - 10 * MIN)).toBeNull();
    // você respondeu qualquer coisa no chat: não é ignorar
    const ouviu = responderMine(s, { tipo: 'acao', acao: 'dancar' }, c({ now: now + MIN })).estado;
    expect(mc(ouviu).exigencia?.respondeu).toBe(true);
    expect(tickMine(ouviu, c({ now: now + 4 * MIN }), now - 10 * MIN)).toBeNull();
  });

  it('recusa: tapa (na doce, sem dano) e multa no contrato na intensidade 2', () => {
    const doce = responderMine(pedindo('diamante', { intensidade: 1 }), { tipo: 'exige', op: 'recusa' }, c({ intensidade: 1, now: now + MIN }));
    expect(doce.grupo).toBe('mine.exige.recusa');
    expect(tapas(doce)).toEqual([{ t: 'tapa', forca: 0 }]);
    expect(doce.multa).toBeUndefined();
    const dona = responderMine(pedindo('diamante'), { tipo: 'exige', op: 'recusa' }, c({ now: now + MIN, rand: () => 0.7 }));
    expect(dona.multa).toBe('mine.recusa');
    expect(contrato.multa('mine.recusa', 2, 0, () => 0.5)).toMatchObject({ tipo: 'agachamentos', qtd: 15 });
    expect(mc(dona.estado).exigencia).toBeNull();
  });

  it('aceitar e perguntar não fecham a exigência', () => {
    const s = pedindo('flores');
    const ok = responderMine(s, { tipo: 'exige', op: 'aceito' }, c());
    expect(ok.grupo).toBe('mine.exige.aceito');
    expect(mc(ok.estado).exigencia).toMatchObject({ id: 'flores', respondeu: true });
    const st = responderMine(ok.estado, { tipo: 'exige', op: 'status' }, c({ now: now + 4 * MIN }));
    expect(st.grupo).toBe('mine.exige.status');
    expect(st.fala?.texto).toMatch(/3|6 min/);
    // sem nada em aberto, "me pede alguma coisa" abre uma
    const novo = responderMine(novoEstado(now), { tipo: 'exige', op: 'pedir' }, c());
    expect(novo.grupo).toMatch(/^mine\.exige\.pede/);
    expect(mc(novo.estado).exigencia).not.toBeNull();
  });

  it('evitar: o gato quebra; o prazo sem gato cumpre', () => {
    const s = pedindo('semGato');
    const quebrou = reagirMine(s, { tipo: 'gato', acao: 'carinho' }, c({ now: now + MIN, rand: () => 0.9 }));
    expect(quebrou.grupo).toMatch(/^mine\.exige\.falhou/);
    expect(mc(quebrou.estado).exigencia).toBeNull();
    // gato só perto não conta
    expect(mc(reagirMine(s, { tipo: 'gato', acao: 'perto' }, c()).estado).exigencia?.id).toBe('semGato');
    const passou = tickMine(responderMine(s, { tipo: 'exige', op: 'aceito' }, c()).estado, c({ now: now + 21 * MIN }), now - 10 * MIN)!;
    expect(passou.grupo).toMatch(/^mine\.exige\.cumpriu/);
    expect(passou.envios).toContainEqual({ t: 'mimo' });
  });

  it('prazo do jogo: a noite chega antes da tulipa; o dia chega com você vivo', () => {
    const tulipa = reagirMine(pedindo('tulipa'), { tipo: 'noite' }, c({ now: now + 5 * MIN }));
    expect(tulipa.grupo).toMatch(/^mine\.exige\.falhou/);
    const noite = { ...jogo, hora: 15000 };
    const vivo = reagirMine(pedindo('naoMorre', { jogo: noite }), { tipo: 'dia' }, c({ now: now + 8 * MIN, jogo: noite }));
    expect(vivo.grupo).toMatch(/^mine\.exige\.cumpriu/);
    const morto = reagirMine(pedindo('naoMorre', { jogo: noite }), { tipo: 'morreu', causa: 'death.attack.zombie' }, c({ jogo: noite }));
    expect(morto.grupo).toMatch(/^mine\.exige\.falhou/);
    const zumbis = [1, 2, 3, 4, 5].reduce((s, i) => reagirMine(s, { tipo: 'voceMatou', mob: i % 2 ? 'zombie' : 'husk' }, c({ jogo: noite, now: now + i * MIN })).estado, pedindo('zumbis', { jogo: noite }));
    expect(mc(zumbis)).toMatchObject({ exigencia: null, exigeFeitas: 1 });
  });

  it('jogo pausado: o prazo para junto', () => {
    const s = cerebro.adiarExige(cerebro.ouviuMine(pedindo('bolo')), 20 * MIN);
    expect(mc(s).exigencia).toMatchObject({ desde: now + 20 * MIN, ate: now + 45 * MIN });
    expect(tickMine(s, c({ now: now + 26 * MIN }), now - 10 * MIN)).toBeNull();
  });

  it('saiu devendo: ela lembra e bate quando você volta', () => {
    const saiu = reagirMine(pedindo('diamante'), { tipo: 'saiu', minutos: 12 }, c({ now: now + 5 * MIN }));
    expect(mc(saiu.estado)).toMatchObject({ exigencia: null, exigeFugiu: true, exigeFalhas: 1 });
    const voltou = reagirMine(saiu.estado, { tipo: 'entrou', mundo: 'Novo Mundo', jogador: 'Iraja' }, c({ now: now + 3_600_000 }));
    expect(voltou.grupo).toBe('mine.entrou.fugiu.tapa');
    expect(tapas(voltou)).toHaveLength(1);
    expect(mc(voltou.estado).exigeFugiu).toBe(false);
  });

  it('ela pede sozinha, com intervalo', () => {
    const s = novoEstado(now);
    // logo depois de entrar, não
    expect(tickMine(s, c({ rand: () => 0.1 }), now - MIN)).toBeNull();
    const r = tickMine(s, c({ rand: () => 0.1 }), now - 10 * MIN)!;
    expect(r.grupo).toMatch(/^mine\.exige\.pede/);
    const depois = { ...r.estado, memoria: { ...r.estado.memoria, cerebro: { ...r.estado.memoria.cerebro, minecraft: { ...mc(r.estado), exigencia: null } } } };
    expect(tickMine(depois, c({ rand: () => 0.1, now: now + 5 * MIN }), now - 10 * MIN)).toBeNull();
    expect(tickMine(depois, c({ rand: () => 0.1, now: now + 15 * MIN }), now - 10 * MIN)).not.toBeNull();
  });

  it('tapa: pedido, revide, cooldown e força pela intensidade', () => {
    const r = responderMine(novoEstado(now), { tipo: 'tapa' }, c({ intensidade: 3 }));
    expect(r.grupo).toBe('mine.tapa.pedido');
    expect(tapas(r)).toEqual([{ t: 'tapa', forca: 2 }]);
    const de_novo = responderMine(r.estado, { tipo: 'tapa' }, c({ intensidade: 3, now: now + 10_000 }));
    expect(de_novo.grupo).toBe('mine.tapa.cansada');
    expect(tapas(de_novo)).toHaveLength(0);
    const revide = reagirMine(novoEstado(now), { tipo: 'bateu', vezes: 2 }, c());
    expect(revide.grupo).toBe('mine.bateu');
    expect(tapas(revide)).toHaveLength(1);
  });

  it('ciúme: aldeão, lobo, outro jogador; e ela vinga quem te bate', () => {
    const s = novoEstado(now);
    const aldeao = reagirMine(s, { tipo: 'negociou' }, c({ rand: () => 0.9 }));
    expect(aldeao.grupo).toBe('mine.ciume.aldeao');
    expect(aldeao.estado.ciume).toBeGreaterThan(s.ciume);
    const lobo = reagirMine(s, { tipo: 'domou', animal: 'minecraft:wolf' }, c({ rand: () => 0.9 }));
    expect(lobo.grupo).toBe('mine.ciume.domou.wolf');
    const outro = reagirMine(s, { tipo: 'outroPerto', jogador: 'Fulano' }, c());
    expect(outro.fala?.texto).toContain('Fulano');
    const vingou = reagirMine(s, { tipo: 'vingou', jogador: 'Fulano' }, c());
    expect(vingou.fala?.texto).toContain('Fulano');
    const casa = reagirMine(s, { tipo: 'casaNova' }, c({ rand: () => 0.1 }));
    expect(casa.envios.some((e) => e.t === 'placa' && e.motivo === 'territorio')).toBe(true);
  });

  it('o lado escuro: confisco, bilhete no baú e altar enquanto você dorme', () => {
    const s = novoEstado(now);
    const conf = reagirMine(s, { tipo: 'confiscou', item: 'diamond', n: 2 }, c());
    expect(conf.fala?.texto).toContain('diamante');
    expect(reagirMine(s, { tipo: 'confiscou', item: '', n: 0 }, c()).grupo).toBe('mine.confiscou.nada');
    // dormiu sozinho, sorte baixa: altar (velas e placa)
    const altar = reagirMine(s, { tipo: 'dormiu', juntos: false }, c({ rand: () => 0.05 }));
    expect(altar.envios.some((e) => e.t === 'altar' && e.linhas.length > 0)).toBe(true);
    expect(mc(altar.estado).altarEm).toBe(now);
    // de novo logo depois: sem altar (no máximo um a cada 2 h)
    expect(reagirMine(altar.estado, { tipo: 'dormiu', juntos: false }, c({ rand: () => 0.05, now: now + MIN })).envios.some((e) => e.t === 'altar')).toBe(false);
    const bil = reagirMine(s, { tipo: 'dormiu', juntos: false }, c({ rand: () => 0.5 }));
    const b = bil.envios.find((e) => e.t === 'bilhete');
    expect(b && b.t === 'bilhete' && b.paginas.length).toBeGreaterThan(0);
    expect(paginasDe('um / dois tres')).toEqual(['um', 'dois tres']);
    expect(paginasDe('a '.repeat(150)).length).toBe(2);
  });

  it('equipamento: ela veste o que você dá e fala do que está usando', () => {
    const s = novoEstado(now);
    expect(reagirMine(s, { tipo: 'presente', item: 'iron_sword', n: 1, equipou: 'arma', melhor: true }, c()).grupo).toBe('mine.equipou.arma');
    expect(reagirMine(s, { tipo: 'presente', item: 'netherite_sword', n: 1, equipou: 'arma', melhor: true }, c()).grupo).toBe('mine.equipou.netherite');
    expect(reagirMine(s, { tipo: 'presente', item: 'stone_sword', n: 1, equipou: 'arma', melhor: false }, c()).grupo).toBe('mine.equipou.pior');
    expect(reagirMine(s, { tipo: 'presente', item: 'iron_chestplate', n: 1, equipou: 'armadura' }, c()).grupo).toBe('mine.equipou.armadura');
    const ver = responderMine(s, { tipo: 'equipamento', op: 'ver' }, c({ jogo: { ...jogo, armaDela: 'diamond_sword', armaduraDela: 2 } }));
    expect(ver.grupo).toBe('mine.equip.ver');
    expect(ver.fala?.texto).toContain('diamond sword');
    expect(responderMine(s, { tipo: 'equipamento', op: 'ver' }, c()).grupo).toBe('mine.equip.ver.nada');
    const dev = responderMine(s, { tipo: 'equipamento', op: 'devolver' }, c({ jogo: { ...jogo, armaDela: 'iron_sword' } }));
    expect(dev.envios).toEqual([{ t: 'acao', acao: 'desequipar' }]);
    expect(reagirMine(s, { tipo: 'cuidou', item: 'bread' }, c()).fala?.texto).toContain('pão');
    // a espada que ela pediu chega pelo presente
    const espada = reagirMine(pedindo('espada'), { tipo: 'presente', item: 'diamond_sword', n: 1, equipou: 'arma', melhor: true }, c());
    expect(espada.grupo).toMatch(/^mine\.exige\.cumpriu/);
  });

  it('a memória guarda a exigência e aguenta lixo', () => {
    const s = pedindo('flores');
    const lida = lerMemoriaCerebro(JSON.parse(JSON.stringify(s.memoria.cerebro)));
    expect(lida.minecraft.exigencia).toEqual(mc(s).exigencia);
    const lixo = lerMemoriaCerebro({ minecraft: { exigencia: { id: 'inventada', desde: 1 }, tapas: 'x' } });
    expect(lixo.minecraft).toMatchObject({ exigencia: null, tapas: 0, exigeFugiu: false });
  });
});
