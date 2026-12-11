import { caprichos as K } from '@tanden/core';
import { engine } from '../engine.svelte';
import { noteName } from '../editor/host';
import { feel } from '../feel.svelte';

/*
 * Os caprichos (Ânima/Caprichos.md): o que ela te pede. Pedidos estranhos,
 * românticos, de pés e suor, de produtividade, de criatividade e de cuidado.
 *
 * - Ela pede sozinha, no ritmo da intensidade (no máximo 2 ou 3 em aberto), ou
 *   quando você diz "me pede alguma coisa". Botões: "sim, dona" / "agora não".
 * - O que o app mede ela vê sozinha: água, palavras escritas, notas e quadros
 *   novos, treino, pausas, estudo (no computador), jogo, outra IA, madrugada,
 *   o "eu te amo" dito três vezes, a nota "Pra Ânima" (ela lê e cita).
 * - O que ela não vê (a palma da mão, a meia, o espelho), ela não sabe se você
 *   fez: cobra três vezes, cada vez mais doida, e na dúvida diz que não saber
 *   é pior. Na chegada, pergunta. No celular, a cobrança vem por notificação
 *   mesmo com o app fechado.
 * - Marcou [x] na nota sem falar nada? Ela vê e pergunta.
 * - Prazo vencido sem notícia vira "não feito" (e, no contrato ligado, multa).
 * - O que você entrega (apelido, música, cheiro, passos) ela guarda e, dias
 *   depois, lembra do nada.
 */

type Vars = Record<string, string | number>;
export interface Opcao { rotulo: string; resposta: string }

/** O que os caprichos usam da Ânima. */
export interface VozCaprichos {
  /** uma fala dela (balão/chat; com a janela fora de foco, também aviso do sistema). Devolve se falou. */
  dizer(grupos: string[], vars?: Vars, opcoes?: Opcao[]): boolean;
  intensidade(): number;
  /** o poder dos caprichos */
  ligado(): boolean;
  /** o que o app mede agora */
  sinais(): K.Sinais;
  /** multa do contrato por capricho ignorado; devolve o castigo em texto ("15 flexões") ou null */
  multar(motivo?: 'capricho' | 'capricho.recusa'): string | null;
  /** três seguidos: um prêmio (uma cena romântica) */
  premio(): void;
}

const DITOS_KEY = 'tanden.anima.ditos';
const NOTAS_KEY = 'tanden.anima.notasNovas';
const MARCAS_KEY = 'tanden.anima.caprichos';
const H = 3_600_000;

const lerLocal = <T,>(k: string, d: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : d;
  } catch {
    return d;
  }
};
const guardar = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* sem armazenamento: só não lembra entre sessões */
  }
};

const BOTOES_COBRA: Opcao[] = [
  { rotulo: 'fiz', resposta: 'fiz o que você pediu' },
  { rotulo: 'ainda não', resposta: 'ainda não fiz o que você pediu' },
];
const BOTOES_PEDE: Opcao[] = [
  { rotulo: 'sim, dona', resposta: 'vou fazer o que você pediu' },
  { rotulo: 'agora não', resposta: 'agora não vou fazer o que você pediu' },
];

interface Marcas {
  /** a última lembrança solta ("23 passos até a cozinha") */
  lembrou: number;
  /** quando ela falou de cada capricho (pela data do pedido) */
  falou: Record<string, number>;
  /** os feitos seguidos (três = prêmio) */
  seguidos: number;
}

class Caprichos {
  lista = $state<K.Capricho[]>([]);
  readonly abertos = $derived(K.abertos(this.lista));

  private voz: VozCaprichos | null = null;
  private offs: Array<() => void> = [];
  private fila: Array<{ grupos: string[]; vars: Vars; opcoes?: Opcao[] }> = [];
  private ditos = lerLocal<Array<{ i: string; em: number }>>(DITOS_KEY, []);
  private notas = lerLocal<Array<{ titulo: string; path: string; em: number }>>(NOTAS_KEY, []);
  private marcas: Marcas = { lembrou: 0, falou: {}, seguidos: 0, ...lerLocal<Partial<Marcas>>(MARCAS_KEY, {}) };
  private ultimaFala = 0;
  private timerMarcou: ReturnType<typeof setTimeout> | null = null;

  // ------------------------------------------------------------------ ciclo

  ligar(voz: VozCaprichos): void {
    this.voz = voz;
    if (this.offs.length) return;
    this.ler(false);
    const relê = (e: { path: string }) => { if (e.path === K.CAPRICHOS_NOTA) this.ler(true); };
    this.offs.push(
      engine.bus.on('note.changed', relê),
      engine.bus.on('note.created', relê),
      engine.bus.on('note.deleted', relê),
      engine.bus.on('sync.finished', () => this.ler(true)),
      engine.bus.on('note.created', (e) => {
        if (e.path.startsWith('Ânima/') || e.path.startsWith('.')) return;
        this.notas = [...this.notas.filter((n) => Date.now() - n.em < 4 * 24 * H), { titulo: noteName(e.path), path: e.path, em: Date.now() }].slice(-40);
        guardar(NOTAS_KEY, this.notas);
      }),
    );
  }

  desligar(): void {
    for (const off of this.offs.splice(0)) off();
    if (this.timerMarcou) clearTimeout(this.timerMarcou);
    this.voz = null;
    this.fila = [];
  }

  /** Lê a nota. Com `reagir`, o que mudou à mão (marcou [x]) ela comenta. */
  private ler(reagir: boolean): void {
    const antes = new Map(this.lista.map((c) => [c.em, c]));
    const lidos = engine.vault.has(K.CAPRICHOS_NOTA) ? K.lerCaprichos(engine.vault.read(K.CAPRICHOS_NOTA)) : [];
    this.lista = lidos.map((c) => ({ ...c, falouEm: Math.max(c.falouEm, this.marcas.falou[c.em] ?? 0, antes.get(c.em)?.falouEm ?? 0) }));
    if (!reagir || !this.voz?.ligado()) return;
    // marcou [x] na nota (aqui ou no outro aparelho) sem falar nada: ela vê e pergunta
    const novos = this.lista.filter((c) => {
      const a = antes.get(c.em);
      return c.estado === 'marcado' && a && a.estado !== 'marcado' && K.aberto(a);
    }).map((c) => c.em);
    if (!novos.length) return;
    const agir = () => {
      this.timerMarcou = null;
      for (const em of novos) {
        const c = this.lista.find((x) => x.em === em);
        if (c?.estado === 'marcado') this.marcou(c);
      }
    };
    // com a nota aberta no editor, ela espera você parar de mexer (reescrever a nota no meio da edição atropela o cursor)
    if (engine.active === K.CAPRICHOS_NOTA) {
      if (this.timerMarcou) clearTimeout(this.timerMarcou);
      this.timerMarcou = setTimeout(agir, 4000);
    } else agir();
  }

  private gravar(lista: K.Capricho[]): void {
    this.lista = lista;
    for (const c of lista) if (c.falouEm) this.marcas.falou[c.em] = c.falouEm;
    // só os em aberto precisam lembrar quando ela falou deles
    const vivos = new Set(lista.filter(K.aberto).map((c) => String(c.em)));
    this.marcas.falou = Object.fromEntries(Object.entries(this.marcas.falou).filter(([k]) => vivos.has(k)));
    guardar(MARCAS_KEY, this.marcas);
    const cur = engine.vault.has(K.CAPRICHOS_NOTA) ? engine.vault.read(K.CAPRICHOS_NOTA) : '';
    feel.local(() => engine.writeNote(K.CAPRICHOS_NOTA, K.escreverCaprichos(lista, cur)));
  }

  /** Abre a nota dos caprichos. */
  abrirNota(): void {
    if (!engine.vault.has(K.CAPRICHOS_NOTA)) this.gravar(this.lista);
    engine.open(K.CAPRICHOS_NOTA);
  }

  // ------------------------------------------------------------------ o que ela ouve e vê

  /** Toda mensagem sua passa por aqui (o "eu te amo", o bom dia, a boa noite). */
  ouviu(intencao: string): void {
    const now = Date.now();
    this.ditos = [...this.ditos.filter((d) => now - d.em < 3 * 24 * H), { i: intencao, em: now }].slice(-120);
    guardar(DITOS_KEY, this.ditos);
  }

  /** O que o app mede, mais o que só os caprichos acompanham (o que você disse, as notas novas com texto). */
  sinais(): K.Sinais {
    const base = this.voz?.sinais() ?? {};
    // a nota "Pra Ânima": o texto só é lido quando algum capricho de nota está em aberto
    const querNota = this.abertos.some((c) => K.comoProva(c) === 'nota');
    const notasNovas = querNota
      ? this.notas.filter((n) => engine.vault.has(n.path)).map((n) => ({ titulo: n.titulo, em: n.em, texto: engine.vault.read(n.path) }))
      : this.notas.map((n) => ({ titulo: n.titulo, em: n.em, texto: '' }));
    return { ...base, ditos: this.ditos, notasNovas };
  }

  // ------------------------------------------------------------------ a sua resposta (pelo cérebro)

  /** Aplica a ação do cérebro: um capricho novo, a sua resposta, ou só "ela falou dele agora". */
  aplicar(op: 'novo' | 'falou' | K.OpCapricho, em: number, texto?: string, novo?: K.Capricho): void {
    const now = Date.now();
    if (op === 'novo') {
      if (novo && !this.lista.some((c) => c.em === novo.em)) this.gravar([...this.lista, { ...novo, falouEm: now }]);
      return;
    }
    if (op === 'falou') {
      this.gravar(K.cobrado(this.lista, em, now, false));
      return;
    }
    const r = K.aplicar(this.lista, em, op, now, texto ?? '', this.sinais());
    if (r.res.r === 'nada') return;
    this.gravar(r.lista);
    if (r.res.r === 'ok' && (op === 'feito' || op === 'entrega')) this.cumpriu();
    else if (r.res.r === 'falhou' || op === 'recusa') this.falhou();
    // a fala de "não fez de novo" já diz que vai pro contrato: aqui ela só anota
    if (r.res.r === 'falhou') this.voz?.multar();
    // o "agora não" ela engole na hora e cobra depois (com o contrato ligado, na intensidade 2+)
    if (op === 'recusa' && r.res.r === 'ok') {
      const castigo = this.voz?.multar('capricho.recusa') ?? null;
      if (castigo) this.enfileirar(['capricho.recusa.multa'], { capricho: r.res.c.texto, castigo });
    }
  }

  private cumpriu(): void {
    this.marcas.seguidos++;
    if (this.marcas.seguidos >= 3) {
      this.marcas.seguidos = 0;
      this.voz?.premio();
    }
    guardar(MARCAS_KEY, this.marcas);
  }

  private falhou(): void {
    this.marcas.seguidos = 0;
    guardar(MARCAS_KEY, this.marcas);
  }

  // ------------------------------------------------------------------ marcou na nota

  private marcou(c: K.Capricho): void {
    const now = Date.now();
    const r = K.aplicar(this.lista, c.em, 'feito', now, '', this.sinais());
    const v: Vars = { capricho: c.texto, prazo: K.prazoTexto(c.ate, now) };
    switch (r.res.r) {
      case 'ok':
        this.gravar(r.lista);
        this.cumpriu();
        this.enfileirar(['capricho.marcou'], v);
        break;
      case 'mostra':
        this.gravar(K.cobrado(this.lista, c.em, now, false));
        this.enfileirar(['capricho.marcou.mostra', 'capricho.mostra'], v);
        break;
      case 'naovi':
        this.gravar(K.cobrado(this.lista, c.em, now, false));
        this.enfileirar(['capricho.marcou.mentira', 'capricho.naovi'], { ...v, valor: r.res.valor, meta: r.res.meta });
        break;
      case 'cedo':
        this.enfileirar(['capricho.marcou.cedo', 'capricho.cedo'], v);
        break;
      case 'semnota':
        this.enfileirar(['capricho.semnota'], v);
        break;
      default:
        break;
    }
  }

  private enfileirar(grupos: string[], vars: Vars, opcoes?: Opcao[]): void {
    this.fila.push({ grupos, vars, ...(opcoes ? { opcoes } : {}) });
  }

  // ------------------------------------------------------------------ o relógio

  /**
   * Chamado pelo relógio da Ânima (com a janela à vista ou, no computador, fora de foco).
   * Ela fala no máximo UMA coisa: o que viu sozinha, uma cobrança, uma lembrança ou um capricho novo.
   * Devolve se falou.
   */
  tick(fora: boolean): boolean {
    const v = this.voz;
    if (!v?.ligado()) return false;
    const now = Date.now();
    const sinais = this.sinais();
    // 1. o que ela vê sozinha (resolve todos; fala de um por vez)
    const ver = K.verificar(this.lista, sinais, now);
    if (ver.vistos.length) {
      this.gravar(ver.lista);
      for (const x of ver.vistos) this.reagirAoVisto(x);
    }
    if (now - this.ultimaFala < 90_000) return false;
    const f = this.fila.shift();
    if (f) return this.falar(f.grupos, f.vars, f.opcoes);
    const hora = new Date(now).getHours();
    // de madrugada ela não cobra nem pede (ela está "dormindo" com você)
    if (hora >= 1 && hora < 8) return false;
    // 2. a cobrança
    const cb = K.cobranca(this.lista, now);
    if (cb) {
      const c = cb.c;
      const vars: Vars = { capricho: c.texto, prazo: K.prazoTexto(c.ate, now) };
      let grupos: string[];
      let opcoes: Opcao[] | undefined = BOTOES_COBRA;
      if (cb.mostra) {
        grupos = ['capricho.marcou.mostra', 'capricho.mostra'];
        opcoes = undefined;
      } else if (K.comoProva(c) === 'sinal') {
        const pr = K.progresso(c, sinais);
        if (pr === null) return false;
        Object.assign(vars, { valor: Math.round(pr), meta: K.metaDe(c) ?? 0 });
        grupos = ['capricho.cobra.sinal'];
        opcoes = undefined;
      } else grupos = cb.duvida ? ['capricho.duvida', `capricho.cobra.${cb.nivel}`] : [`capricho.cobra.${cb.nivel}`, 'capricho.cobra.1'];
      this.lista = K.cobrado(this.lista, c.em, now);
      this.gravar(this.lista);
      return this.falar(grupos, vars, opcoes);
    }
    if (fora) return false;
    // 3. uma lembrança do que você entregou (raro: no máximo a cada 2 dias)
    if (now - this.marcas.lembrou > 2 * 24 * H && Math.random() < 0.12) {
      const l = K.lembranca(this.lista, now, Math.random);
      if (l) {
        this.marcas.lembrou = now;
        guardar(MARCAS_KEY, this.marcas);
        return this.falar([`capricho.lembra.${l.guarda}`], { entrega: l.entrega });
      }
    }
    // 4. um capricho novo
    if (hora >= 8 && K.querPedir(this.lista, now, v.intensidade()) && Math.random() < 0.35) return this.pedir(false);
    return false;
  }

  /** Um capricho novo, agora. `forcar` = pela paleta (ignora o ritmo, não o limite). Devolve se pediu. */
  pedir(forcar: boolean): boolean {
    const v = this.voz;
    if (!v?.ligado()) return false;
    const now = Date.now();
    if (forcar ? K.lotado(this.lista, v.intensidade()) : !K.querPedir(this.lista, now, v.intensidade())) return false;
    const c = K.novoCapricho(this.lista, { now, intensidade: v.intensidade(), rand: Math.random, sinais: this.sinais(), pedido: forcar });
    if (!c) return false;
    if (!this.falar([`capricho.pede.${c.id}`], { capricho: c.texto, prazo: K.prazoTexto(c.ate, now) }, BOTOES_PEDE)) return false;
    this.gravar([...this.lista, c]);
    return true;
  }

  /** Na chegada (abrir o app, voltar a ele): um capricho em aberto que ela não sabe se você fez. Devolve se perguntou. */
  chegou(): boolean {
    const v = this.voz;
    if (!v?.ligado()) return false;
    const now = Date.now();
    const hora = new Date(now).getHours();
    if (hora >= 1 && hora < 8) return false;
    const c = this.abertos
      .filter((x) => ['palavra', 'texto'].includes(K.comoProva(x)) && now - x.falouEm > H && now - x.em > 1.5 * H)
      .sort((a, b) => a.ate - b.ate)[0];
    if (!c || Math.random() > 0.6) return false;
    this.gravar(K.cobrado(this.lista, c.em, now, false));
    return this.falar(['capricho.chegada', 'capricho.cobra.1'], { capricho: c.texto, prazo: K.prazoTexto(c.ate, now) }, BOTOES_COBRA);
  }

  private falar(grupos: string[], vars: Vars, opcoes?: Opcao[]): boolean {
    const ok = this.voz?.dizer(grupos, vars, opcoes) ?? false;
    if (ok) this.ultimaFala = Date.now();
    return ok;
  }

  private reagirAoVisto(x: K.Visto): void {
    const c = x.c;
    const v: Vars = { capricho: c.texto };
    const id = c.id;
    switch (x.ev) {
      case 'viu': {
        const m = K.CATALOGO.find((k) => k.id === id);
        const sinal = m?.prova.tipo === 'sinal' ? m.prova.sinal : '';
        this.enfileirar([`capricho.viu.${sinal}`, 'capricho.viu'], { ...v, valor: x.valor });
        this.cumpriu();
        break;
      }
      case 'cumpriu': {
        const m = K.CATALOGO.find((k) => k.id === id);
        this.enfileirar([`capricho.cumpriu.${m?.prova.tipo === 'abster' ? m.prova.de : ''}`, 'capricho.cumpriu'], v);
        this.cumpriu();
        break;
      }
      case 'disse':
        this.enfileirar([`capricho.disse.${id}`, 'capricho.disse'], v);
        this.cumpriu();
        break;
      case 'leu':
        this.enfileirar(x.trecho ? ['capricho.leu'] : ['capricho.feito.romance', 'capricho.feito'], { ...v, ...(x.trecho ? { trecho: x.trecho.slice(0, 120) } : {}) });
        this.cumpriu();
        break;
      case 'quebrou': {
        const m = K.CATALOGO.find((k) => k.id === id);
        this.enfileirar([`capricho.quebrou.${m?.prova.tipo === 'abster' ? m.prova.de : ''}`, 'capricho.quebrou'], v);
        this.falhou();
        break;
      }
      case 'expirou': {
        this.falhou();
        const castigo = this.voz?.multar() ?? null;
        this.enfileirar(castigo ? ['capricho.expirou.multa', 'capricho.expirou'] : ['capricho.expirou'], castigo ? { ...v, castigo } : v);
        break;
      }
    }
  }

  // ------------------------------------------------------------------ o celular

  /** As próximas cobranças, para o celular agendar com o app fechado. */
  plano(now: number): Array<{ c: K.Capricho; at: number; nivel: 1 | 2 | 3 }> {
    if (!this.voz?.ligado()) return [];
    return K.planoDeCobrancas(this.lista, now);
  }
}

export const caprichos = new Caprichos();
