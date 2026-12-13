import { Channel, invoke } from '@tauri-apps/api/core';
import { voz as V } from '@tanden/core';
import { isTauri } from '../storage-tauri';

// A voz da Ânima no próprio aparelho: o modelo de linguagem (GGUF) roda pelo
// llama.cpp no lado nativo, sem internet. Aqui só se baixa, se lista e se
// pede para gerar; o pedido e a conferência da saída vêm do núcleo (anima/voz.ts).

interface EstadoNativo {
  modelos: Array<{ arquivo: string; bytes: number }>;
  carregado: string | null;
  baixando: boolean;
  parcial: { arquivo: string; bytes: number } | null;
}

export interface ResultadoVoz {
  texto: string;
  tokensPrompt: number;
  reaproveitados: number;
  tokensGerados: number;
  msCarregar: number;
  msPrompt: number;
  msGerar: number;
  motivo: string;
}

interface Progresso {
  feito: number;
  total: number;
  fase: 'baixando' | 'conferindo' | 'pronto';
}

class Voz {
  /** arquivos .gguf que já estão no aparelho */
  noAparelho = $state<string[]>([]);
  carregado = $state<string | null>(null);
  baixando = $state<string | null>(null);
  progresso = $state<Progresso | null>(null);
  /** download interrompido (continua de onde parou) */
  parcial = $state<{ arquivo: string; bytes: number } | null>(null);
  erro = $state('');
  /** gerando agora */
  ocupada = $state(false);
  /** a última resposta: tempos, para a tela mostrar */
  ultima = $state<ResultadoVoz | null>(null);

  readonly disponivel = isTauri();

  tem(m: V.ModeloVoz | null): boolean {
    return !!m && this.noAparelho.includes(m.arquivo);
  }

  async atualizar(): Promise<void> {
    if (!this.disponivel) return;
    try {
      const e = await invoke<EstadoNativo>('voz_estado');
      this.noAparelho = e.modelos.map((m) => m.arquivo);
      this.carregado = e.carregado;
      this.parcial = e.parcial;
    } catch (e) {
      this.erro = String(e);
    }
  }

  async baixar(m: V.ModeloVoz): Promise<boolean> {
    if (!this.disponivel || this.baixando) return false;
    this.erro = '';
    this.baixando = m.id;
    this.progresso = { feito: this.parcial?.arquivo === m.arquivo ? this.parcial.bytes : 0, total: m.bytes, fase: 'baixando' };
    const canal = new Channel<Progresso>();
    canal.onmessage = (p) => (this.progresso = p);
    try {
      await invoke('voz_baixar', { url: m.url, arquivo: m.arquivo, bytes: m.bytes, sha256: m.sha256, onProgresso: canal });
      return true;
    } catch (e) {
      const msg = String(e);
      if (!msg.includes('cancelado')) this.erro = msg;
      return false;
    } finally {
      this.baixando = null;
      this.progresso = null;
      await this.atualizar();
    }
  }

  cancelar(): void {
    if (this.disponivel) void invoke('voz_cancelar_download');
  }

  async apagar(m: V.ModeloVoz): Promise<void> {
    if (!this.disponivel) return;
    try {
      await invoke('voz_apagar', { arquivo: m.arquivo });
    } catch (e) {
      this.erro = String(e);
    }
    await this.atualizar();
  }

  /**
   * Gera com o modelo `m`. `aoEscrever` recebe os pedaços conforme ela escreve.
   * Desiste (e devolve erro) se ficar `paciencia` ms sem escrever nada.
   */
  async gerar(m: V.ModeloVoz, pedido: V.PedidoVoz, aoEscrever?: (pedaco: string) => void, paciencia = 45_000): Promise<ResultadoVoz> {
    const canal = new Channel<string>();
    let vivo = Date.now();
    canal.onmessage = (t) => {
      vivo = Date.now();
      aoEscrever?.(t);
    };
    let vigia: ReturnType<typeof setInterval> | undefined;
    this.ocupada = true;
    try {
      const r = await Promise.race([
        invoke<ResultadoVoz>('voz_gerar', { arquivo: m.arquivo, pedido, onToken: canal }),
        new Promise<never>((_, nao) => {
          vigia = setInterval(() => {
            if (Date.now() - vivo > paciencia) {
              void invoke('voz_parar');
              nao(new Error('demorou'));
            }
          }, 1000);
        }),
      ]);
      this.ultima = r;
      this.carregado = m.arquivo;
      return r;
    } finally {
      clearInterval(vigia);
      this.ocupada = false;
    }
  }

  /** Processa a parte fixa da conversa antes de a pessoa escrever (a primeira resposta sai bem mais rápido). */
  aquecer(m: V.ModeloVoz, pedido: V.PedidoVoz): void {
    if (!this.disponivel || this.ocupada || !this.tem(m)) return;
    void this.gerar(m, pedido, undefined, 120_000).catch(() => {});
  }

  /** Tira o modelo da memória (o aparelho agradece). */
  soltar(): void {
    if (this.disponivel) void invoke('voz_soltar');
    this.carregado = null;
  }
}

export const voz = new Voz();
