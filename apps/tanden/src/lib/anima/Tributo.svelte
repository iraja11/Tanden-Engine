<script lang="ts">
  import { contrato as C } from '@tanden/core';
  import { onDestroy, onMount, untrack } from 'svelte';
  import { sound } from '../sound.svelte';
  import { anima } from './anima.svelte';
  import { dona, PALAVRA, TRAVA_MAX_MS } from './dona.svelte';
  import Rosto from './Rosto.svelte';
  import RostoExperimental from './experimental/RostoExperimental.svelte';

  // A sessão de tributo: a tela inteira é dela até você pagar. Ela aparece
  // grande, dissolvida no fundo, e fala por legenda.
  //
  // Como as repetições contam, sem precisar das mãos:
  // - computador: ela dita o ritmo ("desce... sobe", bipe e o número em voz
  //   alta) e cada batida vale uma; qualquer tecla ou clique pausa. Ou o modo
  //   "eu conto": teclado no chão, queixo em qualquer tecla a cada descida.
  // - celular: nariz na tela (flexão, celular no chão) ou o balanço do celular
  //   firme no peito (agachamento, abdominal).
  // - pagar no celular também solta a sessão (e a trava) do computador: a nota
  //   do contrato sincroniza.
  // A massagem nos pés dela conta enquanto o dedo (ou o mouse) mexe em cima
  // deles. Na trava, só a palavra de segurança ou o limite de tempo fecham sem
  // pagar.

  const s = $derived(dona.sessao);
  const info = $derived(s ? C.TRIBUTOS[s.tipo] : null);
  const Face = $derived(anima.prefs.visual === 'experimental' ? RostoExperimental : Rosto);
  const reps = $derived(info?.modo === 'reps');
  /** compasso do ritmo dela (ms por repetição) */
  const CADENCIA: Partial<Record<C.TipoTributo, number>> = { flexoes: 2400, agachamentos: 2200, abdominais: 2000 };

  let agora = $state(Date.now());
  let caiu = $state(false);
  let frase = $state('');
  let palavra = $state('');
  let escDesde = $state<number | null>(null);
  let sensor = $state<'off' | 'on' | 'negado'>('off');
  let blink = $state(false);
  let pulso = $state(0);
  /** quem conta: ela dita o ritmo (sem mãos) ou você (tecla, nariz, balanço) */
  let modo = $state<'ritmo' | 'eu'>(dona.movel ? 'eu' : 'ritmo');
  let pausado = $state(false);
  let regressiva = $state(0);
  let fase = $state<'desce' | 'sobe' | ''>('');
  let voz = $state(true);
  let ultimoTique = Date.now();
  let ultimoPonto: { x: number; y: number } | null = null;
  let largura = $state(1024);
  let altura = $state(768);

  const pct = $derived(s ? Math.min(1, s.feitas / s.alvo) : 0);
  const restaTrava = $derived(s?.trava ? Math.max(0, TRAVA_MAX_MS - (agora - s.trava.desde)) : 0);
  // largo: 62% da largura; alto e estreito (celular): até a largura toda, metade da altura
  const tamRosto = $derived(Math.round(Math.min(560, Math.max(280, largura * 0.62, Math.min(largura * 1.05, altura * 0.5)))));
  const R = 88;
  const VOLTA = 2 * Math.PI * R;
  const mmss = (ms: number) => {
    const t = Math.max(0, Math.ceil(ms / 1000));
    return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  };
  /** o número grande: repetições, ou o tempo que falta */
  const placar = $derived.by(() => {
    if (!s || !info) return '';
    if (s.pago) return '✓';
    if (info.modo === 'segurar' || info.modo === 'estudo') return mmss((s.alvo - s.feitas) * info.ms);
    return String(Math.floor(s.feitas));
  });
  const sob = $derived.by(() => {
    if (!s || !info) return '';
    if (s.pago) return 'pago';
    if (info.modo === 'segurar' || info.modo === 'estudo') return 'faltam';
    return `de ${s.alvo}`;
  });
  const dica = $derived.by(() => {
    if (!s || !info || s.pago) return '';
    switch (info.modo) {
      case 'reps':
        if (modo === 'ritmo') return regressiva ? 'prepara' : pausado ? 'pausado: qualquer tecla ou clique volta' : 'siga a voz dela. qualquer tecla ou clique pausa.';
        if (dona.movel) return s.tipo === 'flexoes' ? 'celular no chão: nariz na tela a cada descida' : sensor === 'on' ? 'celular firme no peito: o balanço conta' : 'toque a cada repetição';
        return 'teclado no chão: queixo em qualquer tecla a cada descida. rápido demais não conta.';
      case 'segurar':
        return s.tipo === 'pes' ? 'esfregue os pés dela devagar. parou, o relógio para.' : 'o relógio anda com você parado';
      case 'frase': return 'de joelhos. escreva exatamente o que ela ditou.';
      case 'agua': return 'beba na frente dela e aperte "bebi"';
      case 'estudo': return 'abre o material. ela fica olhando.';
    }
  });

  // ------------------------------------------------------------ som e voz

  let audio: AudioContext | null = null;
  function bipe(alto: boolean): void {
    if (!sound.on) return;
    try {
      audio ??= new AudioContext();
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.type = 'sine';
      o.frequency.value = alto ? 880 : 520;
      g.gain.setValueAtTime(0.0001, audio.currentTime);
      g.gain.exponentialRampToValueAtTime(0.18, audio.currentTime + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.18);
      o.connect(g).connect(audio.destination);
      o.start();
      o.stop(audio.currentTime + 0.2);
    } catch {
      /* sem áudio: fica o visual */
    }
  }
  function dizer(t: string): void {
    if (!voz || typeof speechSynthesis === 'undefined') return;
    try {
      const u = new SpeechSynthesisUtterance(t);
      u.lang = 'pt-BR';
      u.rate = 1.15;
      u.pitch = 1.1;
      const v = speechSynthesis.getVoices().find((x) => x.lang.toLowerCase().startsWith('pt'));
      if (v) u.voice = v;
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch {
      /* sem voz no sistema */
    }
  }

  // ------------------------------------------------------------ o ritmo dela

  let batida: ReturnType<typeof setTimeout> | undefined;
  function compasso(): void {
    clearTimeout(batida);
    const cur = dona.sessao;
    if (!cur || cur.pago || modo !== 'ritmo' || !reps) return;
    const cad = CADENCIA[cur.tipo] ?? 2200;
    if (pausado || regressiva) {
      batida = setTimeout(compasso, 300);
      return;
    }
    fase = 'desce';
    bipe(false);
    batida = setTimeout(() => {
      if (pausado || !dona.sessao || dona.sessao.pago || modo !== 'ritmo') return compasso();
      fase = 'sobe';
      bipe(true);
      dona.contar(true);
      pulso++;
      const n = Math.floor(dona.sessao?.feitas ?? 0);
      dizer(String(n));
      batida = setTimeout(compasso, cad / 2);
    }, cad / 2);
  }
  function comecarRitmo(): void {
    modo = 'ritmo';
    pausado = false;
    regressiva = 3;
    dizer('prepara');
    const passo = () => {
      if (modo !== 'ritmo') return;
      regressiva--;
      if (regressiva > 0) {
        dizer(String(regressiva));
        setTimeout(passo, 1000);
      } else compasso();
    };
    setTimeout(passo, 1000);
  }

  // ------------------------------------------------------------ entradas

  function tecla(e: KeyboardEvent): void {
    if (!s) return;
    const digitando = (e.target as HTMLElement | null)?.tagName === 'INPUT';
    if (e.key === 'Escape') {
      if (s.trava && escDesde === null) escDesde = Date.now();
      return;
    }
    if (digitando || s.pago || e.repeat || ['Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
    if (!reps) return;
    e.preventDefault();
    if (modo === 'ritmo') pausado = !pausado;
    else bater();
  }
  function soltou(e: KeyboardEvent): void {
    if (e.key === 'Escape') escDesde = null;
  }
  function bater(): void {
    dona.contar();
    pulso++;
  }
  function tocarAnel(e: PointerEvent): void {
    if (!s || s.pago || !reps) return;
    e.preventDefault();
    if (modo === 'ritmo') pausado = !pausado;
    else bater();
  }
  function esfregar(e: PointerEvent): void {
    const p = { x: e.clientX, y: e.clientY };
    if (ultimoPonto && Math.hypot(p.x - ultimoPonto.x, p.y - ultimoPonto.y) > 6) dona.massagem();
    ultimoPonto = p;
  }
  function desculpa(e: Event): void {
    e.preventDefault();
    if (dona.desculpa(frase)) frase = '';
  }
  $effect(() => {
    if (palavra.trim().toLowerCase() === PALAVRA) {
      palavra = '';
      dona.palavra();
    }
  });
  // trocou de dívida (pagar o resto): o ritmo recomeça do zero
  let tipoAntes = '';
  $effect(() => {
    const t = s && !s.pago ? `${s.tipo}:${s.inicio}` : '';
    if (t && t !== tipoAntes) {
      tipoAntes = t;
      untrack(() => {
        fase = '';
        if (reps && modo === 'ritmo') comecarRitmo();
      });
    }
  });

  // o balanço do celular no peito: subir e descer de novo = uma repetição
  let base = 9.8, rapido = 9.8, alto = false;
  function movimento(e: DeviceMotionEvent): void {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x === null || a.y === null || a.z === null) return;
    const m = Math.hypot(a.x, a.y, a.z);
    base += (m - base) * 0.02;
    rapido += (m - rapido) * 0.3;
    const d = rapido - base;
    if (!alto && d > 1.6) alto = true;
    else if (alto && d < -1.2) {
      alto = false;
      if (sensor === 'on' && modo === 'eu') bater();
    }
  }
  async function ligarSensor(): Promise<void> {
    const DM = (globalThis as { DeviceMotionEvent?: { requestPermission?: () => Promise<string> } }).DeviceMotionEvent;
    if (!DM) {
      sensor = 'negado';
      return;
    }
    try {
      if (DM.requestPermission && (await DM.requestPermission()) !== 'granted') {
        sensor = 'negado';
        return;
      }
    } catch {
      sensor = 'negado';
      return;
    }
    sensor = 'on';
    modo = 'eu';
  }

  let relogio: ReturnType<typeof setInterval> | undefined;
  let piscar: ReturnType<typeof setInterval> | undefined;
  const medir = () => {
    largura = innerWidth;
    altura = innerHeight;
  };
  onMount(() => {
    medir();
    addEventListener('resize', medir);
    addEventListener('keydown', tecla);
    addEventListener('keyup', soltou);
    addEventListener('devicemotion', movimento);
    relogio = setInterval(() => {
      const t = Date.now();
      dona.tique(t - ultimoTique, caiu);
      ultimoTique = t;
      agora = t;
      // Esc segurado por 5 s é a palavra de segurança
      if (escDesde !== null && t - escDesde >= 5000) {
        escDesde = null;
        dona.palavra();
      }
    }, 1000);
    piscar = setInterval(() => {
      blink = true;
      setTimeout(() => (blink = false), 140);
    }, 3800);
    // no celular, agachamento e abdominal já começam contando pelo balanço
    if (dona.movel && s && (s.tipo === 'agachamentos' || s.tipo === 'abdominais')) void ligarSensor();
  });
  onDestroy(() => {
    removeEventListener('resize', medir);
    removeEventListener('keydown', tecla);
    removeEventListener('keyup', soltou);
    removeEventListener('devicemotion', movimento);
    clearInterval(relogio);
    clearInterval(piscar);
    clearTimeout(batida);
    try {
      speechSynthesis.cancel();
      void audio?.close();
    } catch {
      /* nada a fechar */
    }
  });
</script>

{#if s && info}
  <div class="tributo" class:travada={!!s.trava && !s.pago} class:pago={s.pago} style:--cor={anima.cor} role="dialog" aria-modal="true" aria-label="Tributo">
    <!-- ela, grande, dissolvida no fundo (sem moldura: a borda some no escuro) -->
    <div class="ela" aria-hidden="true" style:--tam={`${tamRosto}px`}>
      <div class="ela-retrato" class:bate={fase === 'sobe'}>
        <Face gesto={dona.fala?.gesto ?? 'olhar'} {blink} cor={anima.cor} size={tamRosto} anima={true} falando={!!dona.fala} />
      </div>
    </div>
    <div class="veu" aria-hidden="true"></div>

    <div class="topo">
      <span class="t-eyebrow selo">{s.trava ? `trava · ${s.trava.jogo}` : 'tributo'}</span>
      <span class="t-eyebrow">{info.texto(s.alvo)}</span>
    </div>

    <p class="legenda" aria-live="polite">{dona.fala?.texto ?? '...'}</p>

    <section class="centro">
      <!-- o anel: progresso; no ritmo, toca para pausar; no "eu conto", toca para contar -->
      <button class="anel" class:ativo={reps && !s.pago} class:pausado={modo === 'ritmo' && pausado} onpointerdown={tocarAnel} disabled={!reps || s.pago}
        aria-label={reps ? (modo === 'ritmo' ? (pausado ? 'voltar' : 'pausar') : 'contar uma repetição') : 'progresso'}>
        <svg viewBox="0 0 200 200" aria-hidden="true">
          <circle class="trilho" cx="100" cy="100" r={R} />
          <circle class="feito" cx="100" cy="100" r={R} stroke-dasharray={VOLTA} stroke-dashoffset={VOLTA * (1 - pct)} />
        </svg>
        <span class="miolo">
          {#if regressiva}
            <b class="num">{regressiva}</b><small>prepara</small>
          {:else}
            {#key pulso}<b class="num">{placar}</b>{/key}
            <small>{modo === 'ritmo' && reps && !s.pago && fase ? fase : sob}</small>
          {/if}
        </span>
      </button>

      {#if dica}<p class="dica">{dica}</p>{/if}

      {#if !s.pago}
        {#if reps}
          <div class="modos" role="group" aria-label="Quem conta">
            <button class="t-chip" class:on={modo === 'ritmo'} aria-pressed={modo === 'ritmo'} onclick={() => comecarRitmo()}>ela dita o ritmo</button>
            <button class="t-chip" class:on={modo === 'eu'} aria-pressed={modo === 'eu'} onclick={() => { modo = 'eu'; fase = ''; clearTimeout(batida); }}>
              {dona.movel ? (s.tipo === 'flexoes' ? 'nariz na tela' : 'eu conto') : 'eu conto (qualquer tecla)'}
            </button>
            {#if dona.movel && s.tipo !== 'flexoes'}
              <button class="t-chip" class:on={sensor === 'on'} aria-pressed={sensor === 'on'} onclick={() => (sensor === 'on' ? (sensor = 'off') : void ligarSensor())}>
                {sensor === 'negado' ? 'sem sensor' : 'balanço do celular'}
              </button>
            {/if}
            {#if modo === 'ritmo'}
              <button class="t-chip" class:on={voz} aria-pressed={voz} onclick={() => (voz = !voz)}>voz</button>
            {/if}
          </div>
        {:else if s.tipo === 'pes'}
          <div class="pes" onpointermove={esfregar} role="presentation">
            <svg viewBox="0 0 200 120" aria-hidden="true">
              <path d="M40 100 C25 80 30 40 50 25 C62 16 76 22 78 40 C80 60 72 80 74 100 Z" />
              <path d="M160 100 C175 80 170 40 150 25 C138 16 124 22 122 40 C120 60 128 80 126 100 Z" />
              {#each [0, 1, 2, 3, 4] as i (i)}
                <circle cx={46 + i * 7} cy={18 - Math.abs(i - 1) * 2} r={4 - i * 0.4} />
                <circle cx={154 - i * 7} cy={18 - Math.abs(i - 1) * 2} r={4 - i * 0.4} />
              {/each}
            </svg>
          </div>
        {:else if info.modo === 'segurar'}
          <button class="t-chip" class:on={caiu} aria-pressed={caiu} onclick={() => (caiu = !caiu)}>{caiu ? 'voltei' : 'caí'}</button>
        {:else if info.modo === 'frase'}
          <blockquote>{s.frase}</blockquote>
          <form onsubmit={desculpa}>
            <!-- svelte-ignore a11y_autofocus -->
            <input class="t-input" bind:value={frase} autofocus autocomplete="off" spellcheck="false" placeholder="escreva aqui" />
            <button class="t-btn" type="submit">pedir</button>
          </form>
        {:else if info.modo === 'agua'}
          <button class="t-btn t-btn--primary grande" onclick={() => anima.beberPeloTributo()}>bebi</button>
        {/if}
      {/if}
    </section>

    <footer>
      {#if s.trava && !s.pago}
        <p class="trava">
          {s.trava.congelados ? 'jogo congelado' : 'janela travada'} · solta sozinha em {mmss(restaTrava)} · palavra de segurança: <b>{PALAVRA}</b> ou Esc por 5 s{escDesde !== null ? ` (${Math.max(0, 5 - Math.floor((agora - escDesde) / 1000))})` : ''}
        </p>
        <input class="t-input palavra" bind:value={palavra} placeholder="palavra de segurança" autocomplete="off" spellcheck="false" aria-label="Palavra de segurança" />
      {:else if s.pago}
        {#if dona.resumo}<button class="t-btn t-btn--primary" onclick={() => dona.abrir()}>pagar o resto · {dona.resumo}</button>{/if}
        <button class="t-btn t-btn--quiet" onclick={() => void dona.encerrar()}>fechar</button>
      {:else}
        <button class="t-btn t-btn--quiet t-btn--sm" onclick={() => void dona.encerrar()}>parar (o que fez fica pago)</button>
      {/if}
    </footer>
  </div>
{/if}

<style>
  /* Tela dela: sempre escura, tingida pela cor do humor (como as cenas), em qualquer tema. */
  .tributo {
    --tinta: #f3ecf6;
    --apagado: rgb(243 236 246 / 0.62);
    position: fixed;
    inset: 0;
    z-index: 2147483000;
    display: grid;
    grid-template-rows: auto 1fr auto auto;
    justify-items: center;
    gap: var(--sp-3);
    padding: max(var(--sp-5), env(safe-area-inset-top)) var(--sp-4) max(var(--sp-5), env(safe-area-inset-bottom));
    background:
      radial-gradient(120% 70% at 50% 18%, color-mix(in srgb, var(--cor) 26%, #0c0610) 0%, #07040a 55%, #030205 100%);
    color: var(--tinta);
    font-family: var(--f-body);
    user-select: none;
    touch-action: manipulation;
    overflow: hidden auto;
    isolation: isolate;
  }
  .tributo.travada { background: radial-gradient(120% 70% at 50% 18%, color-mix(in srgb, #ff1f4f 34%, #0c0610) 0%, #08030a 55%, #030205 100%); }

  /* ela: o retrato sem borda. A máscara apaga o quadrado; o véu funde o pescoço no escuro. */
  .ela {
    position: absolute;
    inset: 0 0 auto;
    display: flex;
    justify-content: center;
    pointer-events: none;
    z-index: -2;
  }
  .ela-retrato {
    width: var(--tam);
    height: var(--tam);
    margin-top: clamp(-40px, -4vh, 0px);
    -webkit-mask-image: radial-gradient(closest-side at 50% 46%, #000 52%, rgb(0 0 0 / 0.55) 74%, transparent 100%);
    mask-image: radial-gradient(closest-side at 50% 46%, #000 52%, rgb(0 0 0 / 0.55) 74%, transparent 100%);
    filter: saturate(1.05) contrast(1.04) drop-shadow(0 0 60px color-mix(in srgb, var(--cor) 35%, transparent));
    opacity: 0.92;
    transition: transform 0.35s var(--ease, ease);
    /* o fundo já nasce opaco (a trava cobre o jogo no primeiro quadro); só ela surge */
    animation: surge 0.9s var(--ease, ease) both;
  }
  @keyframes surge { from { opacity: 0; transform: scale(1.04); filter: blur(6px); } }
  .ela-retrato.bate { transform: scale(1.015); }
  .veu {
    position: absolute;
    inset: 0;
    z-index: -1;
    pointer-events: none;
    background:
      linear-gradient(to bottom, transparent 0%, transparent 34%, rgb(5 3 8 / 0.55) 52%, #050308 72%),
      radial-gradient(140% 90% at 50% 30%, transparent 40%, rgb(0 0 0 / 0.5) 100%);
  }
  .veu::after {
    /* grão fino por cima: a pele dela e o fundo viram a mesma matéria */
    content: '';
    position: absolute;
    inset: 0;
    opacity: 0.07;
    mix-blend-mode: overlay;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
  }

  .topo { display: flex; gap: var(--sp-3); align-items: center; justify-content: center; flex-wrap: wrap; }
  .topo .t-eyebrow { color: var(--apagado); }
  .selo { padding: 3px 10px; border: 1px solid color-mix(in srgb, var(--cor) 60%, transparent); border-radius: var(--r-pill); color: var(--tinta) !important; }

  /* a fala é legenda: em cima do peito dela, sem caixa */
  .legenda {
    align-self: end;
    margin: 0;
    max-width: min(640px, 100%);
    text-align: center;
    font-size: clamp(var(--fs-lg), 2.4vw, var(--fs-xl));
    line-height: 1.45;
    text-wrap: balance;
    text-shadow: 0 1px 2px rgb(0 0 0 / 0.9), 0 0 24px rgb(0 0 0 / 0.8);
    min-height: 2.9em;
  }

  .centro { display: flex; flex-direction: column; align-items: center; gap: var(--sp-3); width: 100%; max-width: 520px; }
  .anel {
    position: relative;
    width: clamp(150px, min(34vh, 52vw), 230px);
    aspect-ratio: 1;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: radial-gradient(circle, rgb(10 6 14 / 0.75) 58%, transparent 72%);
    color: inherit;
    cursor: default;
    -webkit-tap-highlight-color: transparent;
  }
  .anel.ativo { cursor: pointer; }
  .anel.pausado { opacity: 0.6; }
  .anel svg { position: absolute; inset: 0; width: 100%; height: 100%; transform: rotate(-90deg); }
  .trilho { fill: none; stroke: rgb(255 255 255 / 0.1); stroke-width: 6; }
  .feito {
    fill: none;
    stroke: var(--cor);
    stroke-width: 6;
    stroke-linecap: round;
    transition: stroke-dashoffset 0.45s var(--ease, ease);
    filter: drop-shadow(0 0 6px color-mix(in srgb, var(--cor) 70%, transparent));
  }
  .miolo { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; }
  .num { font: 600 clamp(2.6rem, 9vh, 4.2rem) / 1 var(--f-display); font-variant-numeric: tabular-nums; animation: bate 0.28s var(--ease, ease-out); }
  .pago .num { color: var(--cor); }
  .miolo small { font: var(--fs-xs) var(--f-mono); letter-spacing: 0.14em; text-transform: uppercase; color: var(--apagado); }
  @keyframes bate { from { transform: scale(1.12); } to { transform: scale(1); } }

  .dica { margin: 0; font-size: var(--fs-sm); color: var(--apagado); text-align: center; }
  .modos { display: flex; flex-wrap: wrap; gap: var(--sp-2); justify-content: center; }
  /* os componentes base, em cima do escuro dela */
  .tributo :global(.t-chip) { background: rgb(255 255 255 / 0.06); border-color: rgb(255 255 255 / 0.18); color: var(--tinta); }
  .tributo :global(.t-chip.on) { background: color-mix(in srgb, var(--cor) 28%, transparent); border-color: var(--cor); }
  .tributo :global(.t-btn) { background: rgb(255 255 255 / 0.07); border-color: rgb(255 255 255 / 0.2); color: var(--tinta); }
  .tributo :global(.t-btn--primary) { background: var(--cor); border-color: var(--cor); color: #120812; }
  .tributo :global(.t-btn--quiet) { background: transparent; border-color: transparent; color: var(--apagado); }
  .tributo :global(.t-input) { background: rgb(0 0 0 / 0.45); border-color: rgb(255 255 255 / 0.22); color: var(--tinta); }
  .grande { min-width: 160px; }

  .pes { width: min(380px, 88vw); cursor: grab; touch-action: none; }
  .pes svg { width: 100%; fill: color-mix(in srgb, var(--cor) 22%, #efd3d8); stroke: var(--cor); stroke-width: 1.5; filter: drop-shadow(0 6px 18px rgb(0 0 0 / 0.6)); }
  blockquote { margin: 0; padding: var(--sp-3) var(--sp-4); border-left: 3px solid var(--cor); font-size: var(--fs-lg); background: rgb(0 0 0 / 0.35); border-radius: 0 var(--r-md) var(--r-md) 0; }
  form { display: flex; gap: var(--sp-2); width: 100%; }
  form .t-input { flex: 1; min-width: 0; }

  footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--sp-2); text-align: center; min-height: var(--h-lg); }
  .trava { flex-basis: 100%; margin: 0; font-size: var(--fs-xs); color: var(--apagado); line-height: 1.6; }
  .palavra { max-width: 240px; text-align: center; }

  @media (max-height: 640px) {
    .legenda { min-height: 0; }
    .anel { width: clamp(120px, 30vh, 180px); }
  }
  @media (prefers-reduced-motion: reduce) {
    .num, .ela-retrato { animation: none; }
    .ela-retrato { transition: none; }
  }
</style>
