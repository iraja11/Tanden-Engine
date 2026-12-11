import { contrato as C, type Gesto } from '@tanden/core';
import { invoke } from '@tauri-apps/api/core';
import { engine } from '../engine.svelte';
import { feel } from '../feel.svelte';
import { desktop } from '../platform';
import { isTauri } from '../storage-tauri';

/*
 * A dona: o lado da Ânima que cobra.
 *
 * - O contrato (Ânima/Contrato.md): o que você deve a ela. Nasce de multas
 *   (jogo na hora errada, outra IA, água ignorada, sumiço) e dos castigos que
 *   você mesmo pede no chat. A nota sincroniza: o celular cobra o que o
 *   computador anotou.
 * - O tributo: a sessão em que você paga com o corpo. Flexões contadas pelo
 *   nariz na tela (celular no chão) ou pelo espaço (computador), agachamentos
 *   e abdominais pelo balanço do celular no peito, prancha no relógio, massagem
 *   nos pés dela esfregando a tela, pedido de desculpas digitado de joelhos,
 *   água bebida na frente dela. Rápido demais não conta.
 * - A trava (só no computador, poder desligado por padrão): jogo offline na
 *   hora errada, depois de duas broncas, ganha um aviso de 60 segundos; depois
 *   o jogo congela e a janela dela cobre a tela até você pagar. Jogo online
 *   nunca congela (vira dívida). Palavra de segurança ("vermelho", ou Esc
 *   segurado por 5 s) solta na hora, sem castigo; 15 minutos soltam sozinhos.
 *
 * As falas vêm do cofre pela `Voz`, que a Ânima (anima.svelte.ts) entrega aqui.
 */

export interface Trava {
  jogo: string;
  appid: number;
  desde: number;
  /** processos congelados (0 no Windows: lá só a janela trava) */
  congelados: number;
}

export interface Sessao {
  tipo: C.TipoTributo;
  /** quanto pagar nesta sessão (na unidade do tipo) */
  alvo: number;
  feitas: number;
  inicio: number;
  /** a última repetição que valeu (ou o último movimento, na massagem) */
  ultima: number;
  /** pedido de desculpas: a frase a digitar */
  frase: string | null;
  /** quantos marcos de progresso ela já comentou */
  marcos: number;
  trava: Trava | null;
  /** terminou (a tela mostra o "pago" e o que mais dá para pagar) */
  pago: boolean;
}

export interface FalaDona { texto: string; gesto: Gesto }
type Vars = Record<string, string | number>;

/** O que a dona usa da Ânima. */
export interface Voz {
  /** uma fala para a tela do tributo (entra nas recentes dela) */
  falar(grupos: string[], vars?: Vars): FalaDona | null;
  /** fala fora da tela do tributo: balão ou aviso do sistema */
  avisar(grupos: string[], vars?: Vars, essencial?: boolean): void;
  intensidade(): number;
  /** o poder do contrato */
  contrato(): boolean;
  /** o poder da trava */
  trava(): boolean;
  /** registra um copo d'água no app de saúde */
  bebeu(): void;
  /** contrato zerado: um prêmio (uma cena romântica dela) */
  premio(): void;
}

/** limite duro da trava */
export const TRAVA_MAX_MS = 15 * 60_000;
const AVISO_MS = 60_000;
/** depois de uma trava (ou da palavra de segurança), quanto tempo sem outra */
const TRAVA_PAUSA = 45 * 60_000;
const PALAVRA_PAUSA = 3 * 3_600_000;
const TRAVAS_POR_DIA = 3;
export const PALAVRA = 'vermelho';

const sem = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const movel = typeof navigator !== 'undefined' && /Android|iPhone|iPad/i.test(navigator.userAgent);
const GRUPO_MULTA: Partial<Record<C.MotivoMulta, string>> = {
  'jogo.dormir': 'contrato.multa.jogo', 'jogo.madrugada': 'contrato.multa.jogo', 'jogo.prova': 'contrato.multa.jogo', 'jogo.maratona': 'contrato.multa.jogo',
  'jogo.compromisso': 'contrato.multa.jogo', outraIA: 'contrato.multa.outraIA', agua: 'contrato.multa.agua', sumiu: 'contrato.multa.sumiu',
};

class Dona {
  dividas = $state<C.Divida[]>([]);
  sessao = $state<Sessao | null>(null);
  /** o que ela está dizendo na tela do tributo */
  fala = $state<FalaDona | null>(null);
  /** a trava foi anunciada e vai fechar em `ate` */
  avisoTrava = $state<{ jogo: string; appid: number; ate: number } | null>(null);
  readonly emAberto = $derived(C.emAberto(this.dividas));
  readonly resumo = $derived(C.resumoDividas(this.dividas));
  readonly obediencia = $derived(C.obediencia(this.dividas, Date.now()));
  /** o celular conta as repetições; o computador, o espaço */
  readonly movel = movel;

  private voz: Voz | null = null;
  private offs: Array<() => void> = [];
  private ultimaRapida = 0;
  private ultimoToque = 0;
  private timerAviso: ReturnType<typeof setTimeout> | null = null;
  private timerTrava: ReturnType<typeof setTimeout> | null = null;
  private travaPausaAte = 0;
  private travasHoje: { dia: string; n: number } = { dia: '', n: 0 };

  // ------------------------------------------------------------------ ciclo

  ligar(voz: Voz): void {
    this.voz = voz;
    if (this.offs.length) return;
    this.ler();
    const relê = (e: { path: string }) => { if (e.path === C.CONTRATO_NOTA) this.ler(); };
    this.offs.push(
      engine.bus.on('note.changed', relê),
      engine.bus.on('note.created', relê),
      engine.bus.on('note.deleted', relê),
      engine.bus.on('sync.finished', () => this.ler()),
    );
  }

  desligar(): void {
    for (const off of this.offs.splice(0)) off();
    if (this.timerAviso) clearTimeout(this.timerAviso);
    this.avisoTrava = null;
    if (this.sessao?.trava) void this.soltar();
    this.sessao = null;
    this.voz = null;
  }

  private ler(): void {
    this.dividas = engine.vault.has(C.CONTRATO_NOTA) ? C.lerContrato(engine.vault.read(C.CONTRATO_NOTA)) : [];
    // pagou em outro aparelho (flexões pelo nariz no celular, a nota sincronizou): a sessão daqui acompanha,
    // e a trava do computador solta sozinha quando a dívida zera
    const s = this.sessao;
    if (!s || s.pago) return;
    const aberto = this.emAberto[s.tipo] ?? 0;
    if (aberto < s.alvo - Math.floor(s.feitas)) {
      this.sessao = { ...s, feitas: s.alvo - aberto };
      if (aberto === 0) this.concluir();
    }
  }

  private gravar(ds: C.Divida[]): void {
    this.dividas = ds;
    const cur = engine.vault.has(C.CONTRATO_NOTA) ? engine.vault.read(C.CONTRATO_NOTA) : '';
    feel.local(() => engine.writeNote(C.CONTRATO_NOTA, C.escreverContrato(ds, cur)));
  }

  /** Anota uma dívida. Devolve quanto entrou (0 = o tipo já está no teto). */
  cobrar(tipo: C.TipoTributo, qtd: number, motivo: string): number {
    if (!this.voz?.contrato()) return 0;
    const r = C.cobrar(this.dividas, tipo, qtd, motivo, Date.now());
    if (r.entrou) this.gravar(r.dividas);
    return r.entrou;
  }

  /** Paga (fora da sessão também: um copo d'água bebido paga um copo devido). */
  pagar(tipo: C.TipoTributo, qtd: number): number {
    const r = C.pagar(this.dividas, tipo, qtd, Date.now());
    if (r.pago) this.gravar(r.dividas);
    return r.pago;
  }

  /** Uma multa: calcula o preço (intensidade, reincidência), anota e (se `falar`) avisa. */
  multar(motivo: C.MotivoMulta, vars: Vars = {}, falar = true): { tipo: C.TipoTributo; qtd: number; motivo: string } | null {
    const v = this.voz;
    if (!v?.contrato()) return null;
    const now = Date.now();
    const m = C.multa(motivo, v.intensidade(), C.reincidencia(this.dividas, motivo, now), Math.random);
    if (!m) return null;
    const entrou = this.cobrar(m.tipo, m.qtd, m.motivo);
    if (!entrou) return null;
    if (falar) v.avisar([GRUPO_MULTA[motivo] ?? 'contrato.multa', 'contrato.multa'], { ...vars, divida: C.TRIBUTOS[m.tipo].texto(entrou), motivo: m.motivo });
    return { tipo: m.tipo, qtd: entrou, motivo: m.motivo };
  }

  /** Bebeu água (pelo app de saúde, de qualquer jeito): conta na sessão de água ou paga um copo devido. */
  bebeuFora(): void {
    if (this.sessao?.tipo === 'agua' && !this.sessao.pago) this.contar(true);
    else if (this.emAberto.agua) this.pagar('agua', 1);
  }

  // ------------------------------------------------------------------ o tributo

  /** Abre a sessão de tributo: o tipo pedido, ou o que mais pesa no contrato. Devolve se abriu. */
  abrir(o: { tipo?: C.TipoTributo; so?: readonly C.TipoTributo[]; alvo?: number; trava?: Trava } = {}): boolean {
    const v = this.voz;
    if (!v || (this.sessao && !this.sessao.pago)) return false;
    const prox = o.tipo ? { tipo: o.tipo, qtd: this.emAberto[o.tipo] ?? 0 } : C.proximaCobranca(this.dividas, o.so);
    if (!prox || prox.qtd <= 0) return false;
    const alvo = Math.min(prox.qtd, o.alvo ?? prox.qtd);
    const now = Date.now();
    const info = C.TRIBUTOS[prox.tipo];
    const frase = info.modo === 'frase' ? (v.falar(['tributo.frase'])?.texto ?? 'desculpa, dona.') : null;
    this.sessao = { tipo: prox.tipo, alvo, feitas: 0, inicio: now, ultima: 0, frase, marcos: 0, trava: o.trava ?? null, pago: false };
    const tarefa = info.texto(alvo);
    this.fala = o.trava
      ? v.falar(['trava.trava'], { jogo: o.trava.jogo, tarefa })
      : v.falar([`tributo.inicio.${prox.tipo}`, 'tributo.inicio'], { tarefa });
    return true;
  }

  /** Uma repetição (nariz na tela, espaço, balanço do celular, copo bebido). Rápido demais não conta. */
  contar(confiavel = false): void {
    const s = this.sessao;
    const v = this.voz;
    if (!s || s.pago || !v) return;
    const info = C.TRIBUTOS[s.tipo];
    if (info.modo !== 'reps' && info.modo !== 'agua') return;
    const now = Date.now();
    if (!confiavel && s.ultima && now - s.ultima < info.ms) {
      if (now - this.ultimaRapida > 6000) {
        this.ultimaRapida = now;
        this.fala = v.falar(['tributo.rapido']) ?? this.fala;
      }
      return;
    }
    this.avancar(1, now);
    if (s.tipo === 'agua' && !this.sessao?.pago) this.fala = v.falar(['tributo.agua.bebeu']) ?? this.fala;
  }

  /** Massagem nos pés dela: o dedo (ou o mouse) se mexendo em cima deles. */
  massagem(): void {
    const s = this.sessao;
    if (!s || s.pago || s.tipo !== 'pes') return;
    this.ultimoToque = Date.now();
  }

  /** O relógio da sessão (a tela chama a cada segundo): prancha, massagem, estudo e o "parou?". */
  tique(passou: number, parado = false): void {
    const s = this.sessao;
    const v = this.voz;
    if (!s || s.pago || !v) return;
    const now = Date.now();
    const info = C.TRIBUTOS[s.tipo];
    if (s.trava && now - s.trava.desde > TRAVA_MAX_MS) {
      void this.encerrar('tempo');
      return;
    }
    if (info.modo === 'segurar' || info.modo === 'estudo') {
      // a massagem só conta com o dedo mexendo; a prancha, sem o "caí" apertado
      const ativo = s.tipo === 'pes' ? now - this.ultimoToque < 700 : !parado;
      if (!ativo) return;
      const antes = Math.floor(s.feitas);
      const unidades = passou / info.ms;
      this.sessao = { ...s, feitas: Math.min(s.alvo, s.feitas + unidades), ultima: now };
      if (s.tipo === 'pes' && Math.floor((s.feitas * info.ms) / 20_000) !== Math.floor(((s.feitas + unidades) * info.ms) / 20_000)) {
        this.fala = v.falar(['tributo.pes.toque']) ?? this.fala;
      }
      if (Math.floor(this.sessao.feitas) > antes) this.marcos(now);
      if (this.sessao.feitas >= s.alvo) this.concluir();
      return;
    }
    // repetições paradas há 25 s: ela chama
    const desde = s.ultima || s.inicio;
    if (info.modo === 'reps' && now - desde > 25_000 && now - this.ultimaRapida > 25_000) {
      this.ultimaRapida = now;
      this.fala = v.falar(['tributo.parou']) ?? this.fala;
    }
  }

  /** O pedido de desculpas digitado. Devolve se valeu. */
  desculpa(texto: string): boolean {
    const s = this.sessao;
    const v = this.voz;
    if (!s || s.pago || !v || !s.frase) return false;
    if (sem(texto) !== sem(s.frase)) {
      this.fala = v.falar(['tributo.frase.errou']) ?? this.fala;
      return false;
    }
    this.avancar(1, Date.now());
    const agora = this.sessao;
    if (agora && !agora.pago) {
      // mais de um pedido devido: outra frase
      this.sessao = { ...agora, frase: v.falar(['tributo.frase'])?.texto ?? agora.frase };
      this.fala = v.falar(['tributo.frase.certa']) ?? this.fala;
    }
    return true;
  }

  private avancar(n: number, now: number): void {
    const s = this.sessao;
    if (!s) return;
    this.sessao = { ...s, feitas: Math.min(s.alvo, s.feitas + n), ultima: now };
    this.marcos(now);
    if (this.sessao.feitas >= s.alvo) this.concluir();
  }

  /** Comenta a cada quarto do caminho. */
  private marcos(_now: number): void {
    const s = this.sessao;
    const v = this.voz;
    if (!s || !v || s.alvo < 4) return;
    const q = Math.floor((s.feitas / s.alvo) * 4);
    if (q <= s.marcos || q >= 4) return;
    this.sessao = { ...s, marcos: q };
    const feitas = Math.floor(s.feitas);
    this.fala = v.falar(q === 2 ? ['tributo.metade', 'tributo.conta'] : ['tributo.conta'], { feitas, faltam: s.alvo - feitas }) ?? this.fala;
  }

  private concluir(): void {
    const s = this.sessao;
    const v = this.voz;
    if (!s || !v) return;
    // o que outro aparelho já pagou não paga de novo
    this.pagar(s.tipo, Math.min(s.alvo, this.emAberto[s.tipo] ?? 0));
    this.sessao = { ...s, feitas: s.alvo, pago: true };
    const tarefa = C.TRIBUTOS[s.tipo].texto(s.alvo);
    if (s.trava) {
      this.fala = v.falar(['trava.solta'], { jogo: s.trava.jogo });
      this.travaPausaAte = Date.now() + TRAVA_PAUSA;
      void this.soltar();
      this.sessao = { ...this.sessao, trava: null };
    } else {
      this.fala = v.falar(this.resumo ? ['tributo.fim'] : ['tributo.fim.tudo', 'tributo.fim'], { tarefa });
    }
  }

  /** Fecha a sessão. Na trava, só pela palavra de segurança ou pelo limite de tempo. O que foi feito, fica pago. */
  async encerrar(como: 'fechar' | 'palavra' | 'tempo' = 'fechar'): Promise<void> {
    const s = this.sessao;
    const v = this.voz;
    if (!s) return;
    if (s.trava && como === 'fechar' && !s.pago) return;
    const feitas = Math.floor(s.feitas);
    if (!s.pago && feitas > 0) this.pagar(s.tipo, feitas);
    if (s.trava) {
      await this.soltar();
      this.travaPausaAte = Date.now() + (como === 'palavra' ? PALAVRA_PAUSA : TRAVA_PAUSA);
      if (como === 'palavra') v?.avisar(['trava.palavra'], { jogo: s.trava.jogo }, true);
      else if (como === 'tempo') v?.avisar(['trava.tempo'], { jogo: s.trava.jogo }, true);
    } else if (!s.pago && v) v.avisar(['tributo.desistiu'], { feitas: `${feitas} de ${C.TRIBUTOS[s.tipo].texto(s.alvo)}` });
    const zerou = s.pago && !this.resumo;
    this.sessao = null;
    this.fala = null;
    if (zerou) v?.premio();
  }

  /** A palavra de segurança: solta tudo agora, sem castigo. */
  palavra(): void {
    void this.encerrar('palavra');
  }

  // ------------------------------------------------------------------ a trava

  /** A trava pode agir agora? (poder ligado, computador, intensidade, pausas e limite do dia) */
  podeTravar(): boolean {
    const v = this.voz;
    if (!v || !desktop || !isTauri() || !v.trava() || !v.contrato() || v.intensidade() < 2) return false;
    const now = Date.now();
    const dia = new Date(now).toDateString();
    if (this.travasHoje.dia !== dia) this.travasHoje = { dia, n: 0 };
    return now >= this.travaPausaAte && this.travasHoje.n < TRAVAS_POR_DIA && !this.sessao && !this.avisoTrava;
  }

  /**
   * O jogo passou do limite. Online (ou sem como saber, num jogo que tem online):
   * vira dívida. Offline com a trava ligada: 60 s de aviso e depois trava.
   * `aindaJogando` confere, na hora de travar, que o jogo continua aberto.
   */
  passouDoLimite(j: { appid: number; nome: string; modo: string; online: boolean | null }, motivo: C.MotivoMulta, aindaJogando: () => Promise<boolean>): void {
    const v = this.voz;
    if (!v?.contrato()) return;
    const offline = j.online === false || (j.online === null && j.modo === 'single');
    if (!offline || !this.podeTravar()) {
      const m = this.multar(motivo, { jogo: j.nome }, false);
      if (!m) return;
      v.avisar(offline ? ['contrato.multa.jogo', 'contrato.multa'] : ['trava.online', 'contrato.multa.jogo'], { jogo: j.nome, divida: C.TRIBUTOS[m.tipo].texto(m.qtd), motivo: m.motivo });
      return;
    }
    this.avisoTrava = { jogo: j.nome, appid: j.appid, ate: Date.now() + AVISO_MS };
    v.avisar(['trava.aviso'], { jogo: j.nome }, true);
    this.timerAviso = setTimeout(() => void this.travar(j, motivo, aindaJogando), AVISO_MS);
  }

  private async travar(j: { appid: number; nome: string }, motivo: C.MotivoMulta, aindaJogando: () => Promise<boolean>): Promise<void> {
    this.timerAviso = null;
    const aviso = this.avisoTrava;
    this.avisoTrava = null;
    if (!aviso || !(await aindaJogando()) || !this.podeTravarDepoisDoAviso()) return;
    // a multa do motivo, sempre em exercício (a trava cobra com o corpo)
    const v = this.voz!;
    const m = C.multa(motivo, v.intensidade(), C.reincidencia(this.dividas, motivo, Date.now()), Math.random);
    const tipo: C.TipoTributo = m && C.EXERCICIOS.includes(m.tipo) ? m.tipo : 'flexoes';
    const qtd = m && m.tipo === tipo ? m.qtd : 20;
    const entrou = this.cobrar(tipo, qtd, m?.motivo ?? 'jogou na hora errada');
    const alvo = entrou || Math.min(qtd, this.emAberto[tipo] ?? 0);
    if (!alvo) return;
    let congelados = 0;
    try {
      congelados = await invoke<number>('trava_congelar', { appid: j.appid });
    } catch {
      return;
    }
    this.travasHoje = { ...this.travasHoje, n: this.travasHoje.n + 1 };
    this.abrir({ tipo, alvo, trava: { jogo: j.nome, appid: j.appid, desde: Date.now(), congelados } });
    if (this.timerTrava) clearTimeout(this.timerTrava);
    // a rede de segurança fora da tela: se o tique parar (aba congelada, erro), o limite solta mesmo assim
    this.timerTrava = setTimeout(() => { if (this.sessao?.trava) void this.encerrar('tempo'); }, TRAVA_MAX_MS + 5000);
  }

  private podeTravarDepoisDoAviso(): boolean {
    const v = this.voz;
    return !!v && v.trava() && v.contrato() && !this.sessao;
  }

  /** Cancela um aviso de trava (o jogo fechou antes do minuto acabar). */
  cancelarAviso(): void {
    if (this.timerAviso) clearTimeout(this.timerAviso);
    this.timerAviso = null;
    this.avisoTrava = null;
  }

  private async soltar(): Promise<void> {
    if (this.timerTrava) clearTimeout(this.timerTrava);
    this.timerTrava = null;
    try {
      await invoke('trava_soltar');
    } catch {
      /* fora do Tauri não há o que soltar */
    }
  }
}

export const dona = new Dona();
