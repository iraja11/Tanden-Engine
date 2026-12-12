<script lang="ts">
  import { HUMORES } from '@tanden/core';
  import { pop, vanish } from '../motion';
  import { theme } from '../theme.svelte';
  import { anima } from './anima.svelte';
  import { dona } from './dona.svelte';
  import { caprichos } from './caprichos.svelte';
  import Cena from './Cena.svelte';
  import Rosto from './Rosto.svelte';
  import RostoExperimental from './experimental/RostoExperimental.svelte';
  import { sharedActor } from './experimental/portrait-renderer';

  // O corpo da Ânima: um busto gótico num camafeu (Rosto.svelte), com olhos que
  // seguem o ponteiro (no celular, olham em volta sozinhos), piscam e mudam de
  // expressão com a fala. As cenas (Cena.svelte) acontecem por cima do app.
  //
  // Toque: cutuca (cutucadas seguidas irritam). Esfregar de um lado para o outro:
  // carinho. Arrastar: muda de lugar; soltar com força: ela é jogada e fica tonta;
  // soltar na borda da tela: ela se esconde e só espia. Toque longo ou duplo
  // clique: conversa. O balão traz botões para responder sem abrir a conversa.
  let btn = $state<HTMLButtonElement>();
  let look = $state({ x: 0, y: 0 });
  let blink = $state(false);
  let jitter = $state({ x: 0, y: 0 });
  let drag = $state<{ x: number; y: number } | null>(null);
  let shown = $state(0);
  let draft = $state('');
  let log = $state<HTMLElement>();
  let spin = $state(false);
  let flash = $state(false);
  let hover = $state(false);
  let apertando = $state(false);
  let seguirY = $state<number | null>(null);
  /** lendo o que você digita na conversa (olha para o campo, LED acende) */
  let lendo = $state(false);
  let lendoTimer: ReturnType<typeof setTimeout> | undefined;
  /** microfalha de aberração cromática */
  let aberra = $state(false);
  /** inicialização ao aparecer */
  let boot = $state(true);
  /** onde o ponteiro está (para a mira) */
  let ponteiro = $state<{ x: number; y: number } | null>(null);
  /** a mira que trava em você */
  let travado = $state(false);
  /** a linha do raciocínio que pisca enquanto ela pensa */
  let procLinha = $state('');

  // pensando, ela mostra o lado máquina
  const g = $derived(anima.digitando && (anima.gesto === 'neutro' || anima.gesto === 'feliz') ? 'processando' : anima.gesto);
  const ring = $derived(g === 'raiva' ? '#ff3b4e' : g === 'vazia' ? '#b0001e' : g === 'erro' ? '#3d6bff' : anima.cor);
  const BPM: Record<string, string> = { doce: '1.6s', carente: '2.3s', ciumenta: '.9s', possessiva: '.55s', instavel: '1.1s' };
  const stare = $derived(g === 'olhar' || g === 'glitch' || g === 'vazia');
  const ef = $derived(anima.efeito);
  const still = $derived(theme.motion === 'parado');
  const experimental = $derived(anima.prefs.visual === 'experimental');
  const Face = $derived(experimental ? RostoExperimental : Rosto);
  const faceHalf = $derived(experimental ? 62 : 26);
  const side = $derived(anima.prefs.lado);
  const hidden = $derived(anima.prefs.escondida && !drag);
  const bottom = $derived(seguirY !== null ? `${seguirY}px` : anima.prefs.altura > 0 ? `${anima.prefs.altura}px` : null);
  const text = $derived(anima.balao?.texto ?? '');
  // o texto se decifra: as últimas letras chegam como ruído e assentam
  const GLIFOS = '▓▒░<>/\\|=+*#01ΛΞ';
  const typed = $derived.by(() => {
    if (still || theme.motion === 'reduzido') return text;
    const cs = [...text];
    if (shown >= cs.length) return text;
    const cauda = cs.slice(shown, shown + 3).map((c) => (c.trim() ? GLIFOS[Math.floor(Math.random() * GLIFOS.length)] : c)).join('');
    return cs.slice(0, shown).join('') + cauda;
  });
  const done = $derived(still || theme.motion === 'reduzido' || shown >= [...text].length);
  const falando = $derived(!!text && !done);

  // o olhar: ponteiro no computador, passeio aleatório no toque
  $effect(() => {
    let raf = 0;
    let wander: ReturnType<typeof setTimeout> | undefined;
    let near = 0;
    const fine = matchMedia('(pointer: fine)').matches;
    const onMove = (e: PointerEvent) => {
      if (raf || !btn) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const r = btn!.getBoundingClientRect();
        if (travado) ponteiro = { x: e.clientX, y: e.clientY };
        const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
        const d = Math.hypot(dx, dy) || 1;
        const k = Math.min(1, d / 220) * 2.6;
        look = { x: (dx / d) * k, y: (dy / d) * k };
        // cena "seguir": ela acompanha a altura do ponteiro pela borda
        if (anima.efeito === 'seguir') seguirY = Math.round(Math.max(12, Math.min(innerHeight - 90, innerHeight - e.clientY - 32)));
        // o ponteiro rondando por perto, sem tocar
        if (d < 80 && d > 30) {
          near ||= Date.now();
          if (Date.now() - near > 700) { near = 0; anima.perto(); }
        } else near = 0;
      });
    };
    const roam = () => {
      look = Math.random() < 0.3 ? { x: 0, y: 0 } : { x: (Math.random() * 2 - 1) * 2.2, y: (Math.random() * 2 - 1) * 1.6 };
      wander = setTimeout(roam, 1800 + Math.random() * 3500);
    };
    if (fine) addEventListener('pointermove', onMove, { passive: true });
    else roam();
    return () => {
      removeEventListener('pointermove', onMove);
      if (wander) clearTimeout(wander);
      cancelAnimationFrame(raf);
    };
  });

  // fim da cena "seguir": volta para onde estava
  $effect(() => { if (ef !== 'seguir') seguirY = null; });

  // cena "segurar": cursor (ou dedo) em cima dela por uns 2,5 s
  $effect(() => {
    if (ef !== 'segurar') return;
    anima.segurando = 0;
    const id = setInterval(() => {
      const v = anima.segurando + (hover || apertando ? 0.04 : -0.03);
      anima.segurando = Math.max(0, Math.min(1, v));
      if (anima.segurando >= 1) anima.segurou();
    }, 100);
    return () => clearInterval(id);
  });

  // escondida, ela olha para dentro da tela
  const eye = $derived(hidden ? { x: side === 'esq' ? 2.4 : -2.4, y: 0 } : lendo ? { x: side === 'esq' ? 1.5 : -1.5, y: -1.6 } : look);

  // ------------------------------------------------------------ o lado máquina

  // inicialização: o rosto entra em varredura, com a etiqueta de "online"
  $effect(() => {
    const t = setTimeout(() => (boot = false), still ? 0 : 1600);
    return () => clearTimeout(t);
  });

  // microfalhas: de tempos em tempos a imagem dela separa em vermelho e ciano
  $effect(() => {
    if (still || theme.motion === 'reduzido') return;
    let t: ReturnType<typeof setTimeout>;
    const prox = () => {
      const base = anima.prefs.intensidade === 3 ? 12_000 : 28_000;
      t = setTimeout(() => {
        if (!drag) {
          aberra = true;
          setTimeout(() => (aberra = false), 90 + Math.random() * 120);
        }
        prox();
      }, base + Math.random() * base * 1.5);
    };
    prox();
    return () => clearTimeout(t);
  });

  // pensando: as linhas do raciocínio piscam no balão de digitação
  $effect(() => {
    if (!anima.digitando) return;
    const ls = anima.pensamento.length ? anima.pensamento : ['lendo', 'intenção', 'vontade'];
    let i = 0;
    const mostra = () => {
      const l = ls[i++ % ls.length]!.replace(/:\s*/, ' ');
      procLinha = `▸ ${l.length > 34 ? `${l.slice(0, 33)}…` : l}`;
    };
    mostra();
    const id = setInterval(mostra, 240);
    return () => clearInterval(id);
  });

  // a mira: encarando ou possessiva, ela trava em você por uns segundos
  $effect(() => {
    if (!(g === 'olhar' || anima.humor === 'possessiva') || still || !matchMedia('(pointer: fine)').matches) return;
    travado = true;
    const t = setTimeout(() => (travado = false), 4500);
    return () => {
      clearTimeout(t);
      travado = false;
    };
  });

  function digitou(): void {
    lendo = true;
    clearTimeout(lendoTimer);
    lendoTimer = setTimeout(() => (lendo = false), 650);
  }

  // piscar (encarando, ela não pisca: é de propósito)
  $effect(() => {
    let t: ReturnType<typeof setTimeout>;
    const next = () => {
      t = setTimeout(() => {
        if (!stare && !still) {
          blink = true;
          setTimeout(() => (blink = false), 130);
        }
        next();
      }, 2400 + Math.random() * 4200);
    };
    next();
    return () => clearTimeout(t);
  });

  // sem filtro, às vezes ela "pula" uns pixels, como imagem com defeito
  $effect(() => {
    if (anima.prefs.intensidade < 3 || still) return;
    const id = setInterval(() => {
      if (Math.random() > 0.35 || drag) return;
      jitter = { x: (Math.random() * 2 - 1) * 5, y: (Math.random() * 2 - 1) * 4 };
      setTimeout(() => (jitter = { x: 0, y: 0 }), 140);
    }, 45_000);
    return () => clearInterval(id);
  });

  // jogada: gira; surto sem filtro: a tela treme por um instante
  $effect(() => {
    if (!anima.giro || still) return;
    spin = true;
    const t = setTimeout(() => (spin = false), 900);
    return () => clearTimeout(t);
  });
  $effect(() => {
    if (!anima.susto || still || theme.motion === 'reduzido') return;
    flash = true;
    const t = setTimeout(() => (flash = false), 320);
    return () => clearTimeout(t);
  });

  // efeito de digitação do balão, com pausas irregulares nas pontuações
  $effect(() => {
    const full = [...text];
    shown = 0;
    if (!full.length) return;
    let t: ReturnType<typeof setTimeout>;
    const step = () => {
      shown++;
      if (shown >= full.length) return;
      const ch = full[shown - 1]!;
      t = setTimeout(step, /[.!?…]/.test(ch) ? 260 : ch === ',' ? 120 : 18 + Math.random() * 24);
    };
    t = setTimeout(step, 120);
    return () => clearTimeout(t);
  });

  // a conversa rola até a última mensagem
  $effect(() => {
    void anima.chat.length;
    void anima.digitando;
    if (log) queueMicrotask(() => log && (log.scrollTop = log.scrollHeight));
  });

  // ------------------------------------------------------------ gestos

  type Press = { x: number; y: number; id: number; trail: Array<{ x: number; y: number; t: number }>; flips: number; dir: number; acted: boolean };
  let press: Press | null = null;
  let longTimer: ReturnType<typeof setTimeout> | undefined;
  /** esfregar com o mouse, sem apertar */
  let rub = { flips: 0, dir: 0, at: 0, lastX: 0 };

  function down(e: PointerEvent) {
    apertando = true;
    // segurando a mão: não é cutucada nem arrasto
    if (ef === 'segurar') return;
    press = { x: e.clientX, y: e.clientY, id: e.pointerId, trail: [{ x: e.clientX, y: e.clientY, t: performance.now() }], flips: 0, dir: 0, acted: false };
    // captura já no toque: um arrasto rápido sai do rosto antes de virar arrasto
    btn?.setPointerCapture(e.pointerId);
    clearTimeout(longTimer);
    longTimer = setTimeout(() => {
      if (press && !drag && !press.acted) {
        press.acted = true;
        anima.abrir();
      }
    }, 520);
  }

  function move(e: PointerEvent) {
    if (!press || e.pointerId !== press.id) {
      hoverRub(e);
      return;
    }
    const p = press;
    const last = p.trail.at(-1)!;
    const dx = e.clientX - last.x;
    if (Math.abs(dx) >= 3) {
      const d = Math.sign(dx);
      if (p.dir && d !== p.dir) p.flips++;
      p.dir = d;
    }
    p.trail = [...p.trail.slice(-7), { x: e.clientX, y: e.clientY, t: performance.now() }];
    const far = Math.hypot(e.clientX - p.x, e.clientY - p.y);
    // vai e volta em cima dela: carinho, não arrasto
    if (!drag && !p.acted && p.flips >= 3 && far < 60) {
      p.acted = true;
      clearTimeout(longTimer);
      anima.carinho();
      if (experimental && !still) sharedActor.react('carinho');
      return;
    }
    if (p.acted && !drag) return;
    if (!drag && (far < 28 || p.flips >= 2)) return;
    if (!drag) clearTimeout(longTimer);
    drag = { x: e.clientX, y: e.clientY };
  }

  function hoverRub(e: PointerEvent) {
    if (e.pointerType !== 'mouse') return;
    const now = Date.now();
    if (now - rub.at > 900) rub = { flips: 0, dir: 0, at: now, lastX: e.clientX };
    const dx = e.clientX - rub.lastX;
    if (Math.abs(dx) < 3) return;
    const d = Math.sign(dx);
    if (rub.dir && d !== rub.dir) rub.flips++;
    rub.dir = d;
    rub.lastX = e.clientX;
    if (rub.flips >= 4) {
      rub = { flips: 0, dir: 0, at: now, lastX: e.clientX };
      anima.carinho();
      if (experimental && !still) sharedActor.react('carinho');
    }
  }

  function up(e: PointerEvent) {
    apertando = false;
    clearTimeout(longTimer);
    const p = press;
    if (!p || e.pointerId !== p.id) return;
    press = null;
    if (!drag) {
      if (p.acted) return;
      if (anima.prefs.escondida) anima.voltarDoEsconderijo();
      else {
        anima.cutucar();
        if (experimental && !still) sharedActor.react('susto');
      }
      return;
    }
    const d = drag;
    drag = null;
    const w = innerWidth, h = innerHeight;
    const lado = d.x < w / 2 ? 'esq' : 'dir';
    const altura = Math.round(Math.max(12, Math.min(h - faceHalf * 2 - 16, h - d.y - faceHalf)));
    // velocidade nos últimos ~90 ms
    const now = performance.now();
    const recent = p.trail.filter((pt) => now - pt.t < 90);
    const a = recent[0], b = recent.at(-1);
    const speed = a && b && b.t > a.t ? Math.hypot(b.x - a.x, b.y - a.y) / (b.t - a.t) : 0;
    if (d.x < 24 || d.x > w - 24) anima.esconder(lado, altura);
    else if (speed > 1.3) {
      anima.set({ lado, altura });
      anima.jogar();
    } else {
      anima.set({ lado, altura });
      anima.arrastou();
    }
  }

  function cancel() {
    apertando = false;
    clearTimeout(longTimer);
    press = null;
    drag = null;
  }

  function send(e: SubmitEvent) {
    e.preventDefault();
    anima.falar(draft);
    draft = '';
  }

  function onkey(e: KeyboardEvent) {
    if (e.key === 'Escape' && anima.aberta) { e.preventDefault(); anima.fechar(); }
  }

</script>

<svelte:window onkeydown={onkey} />

{#if flash}<div class="susto" aria-hidden="true"></div>{/if}
{#if travado && ponteiro && !anima.aberta}
  <div class="mira" style:left="{ponteiro.x}px" style:top="{ponteiro.y}px" style:--ring={ring} aria-hidden="true"><i></i><span>alvo · {anima.prefs.nome || 'você'}</span></div>
{/if}
<Cena />

<div class="anima" class:experimental class:esq={side === 'esq'} class:free={!!drag} class:alto={anima.tela === 'ia' && !bottom} style:--alt={bottom} style:--ring={ring}
  style:left={drag ? `${drag.x - faceHalf}px` : null} style:top={drag ? `${drag.y - faceHalf}px` : null}
  style:translate={drag ? null : `${jitter.x}px ${jitter.y}px`}>
  {#if anima.aberta && !drag}
    <div class="chat" role="dialog" aria-label="Conversa com a Ânima" in:pop={{ from: 0.9 }} out:vanish>
      <header>
        <span class="mini"><Face gesto={g} cor={ring} size={30} {blink} look={eye} anima={false} pensando={anima.digitando} {lendo} /></span>
        <b>Ânima</b><small style:color={anima.cor}>{HUMORES[anima.humor].label}</small>
        <svg class="ecg" viewBox="0 0 60 14" style:--bpm={BPM[anima.humor] ?? '1.4s'} aria-hidden="true"><path d="M0 7 H16 L19 2.5 L22.5 12 L26 3.5 L28.5 7 H44 L46 5.5 L48 7 H60" /></svg>
        {#if anima.prefs.poderes.caprichos && caprichos.abertos.length}
          <button class="capricho" title={`o que ela te pediu: ${caprichos.abertos.map((c) => c.texto).join('; ')}`} onclick={() => anima.falar('o que você me pediu?')}>✦ {caprichos.abertos.length}</button>
        {/if}
        {#if anima.prefs.poderes.contrato && dona.resumo}
          <button class="divida" title={`você deve: ${dona.resumo}${dona.obediencia !== null ? ` · obediência ${dona.obediencia}%` : ''}`} onclick={() => anima.pagarContrato()}>📜 {dona.resumo}</button>
        {/if}
        <button class="x" aria-label="Fechar conversa" onclick={() => anima.fechar()}>×</button>
      </header>
      {#if experimental}
        <div class="presence">
          <div class="presence-portrait"><RostoExperimental gesto={g} look={eye} {blink} cor={ring} chorando={anima.chorando} size={220} anima={!still} pensando={anima.digitando} {falando} foco={hover} {lendo} texto={text} intensidade={anima.prefs.intensidade} /></div>
          <div class="presence-copy"><span class="t-eyebrow">Ânima / experimental</span><strong>Aqui.<br />Com você.</strong><button class="t-btn t-btn--quiet t-btn--sm" onclick={() => anima.atelie = true}>Abrir ateliê ↗</button></div>
        </div>
      {/if}
      <div class="log" bind:this={log} aria-live="polite">
        {#each anima.chat as m, i (m.id)}
          <p class="msg {m.de}" class:glitch={m.gesto === 'glitch'} class:traco={m.texto.startsWith('⟨pensamento⟩')}>{m.texto}</p>
          {#if m.opcoes?.length && i === anima.chat.length - 1 && !anima.digitando}
            <div class="opts na-conversa">
              {#each m.opcoes as o (o.rotulo)}
                <button class="opt" onclick={() => anima.escolher(o)}>{o.rotulo}</button>
              {/each}
            </div>
          {/if}
        {/each}
        {#if anima.digitando}<p class="msg ela dots proc" aria-label="digitando"><span class="proc-txt" aria-hidden="true">{procLinha}</span><i></i><i></i><i></i></p>{/if}
      </div>
      <div class="quick t-scroll-x">
        {#each anima.rapidas as q (q)}
          <button class="t-chip" onclick={() => anima.falar(q)}>{q}</button>
        {/each}
      </div>
      <form onsubmit={send}>
        <input class="t-input" bind:value={draft} placeholder="fala comigo…" aria-label="Mensagem para a Ânima" autocomplete="off" enterkeyhint="send" oninput={digitou} />
        <button class="t-btn t-btn--primary" disabled={!draft.trim()}>Enviar</button>
      </form>
    </div>
  {:else if anima.balao && !drag}
    {@const b = anima.balao}
    <!-- a troca de balão é instantânea (só o novo entra com animação); a saída só anima quando ele some de vez.
         Antes, o velho saía enquanto o novo entrava e os dois textos ficavam um em cima do outro. -->
    <div class="bubble-slot" out:vanish>
    {#key anima.balaoSeq}
      <div class="bubble" class:glitch={b.gesto === 'glitch'} class:ask={b.id.startsWith('pergunta#')} in:pop={{ from: 0.85 }} role="status" aria-live="polite">
        <button class="say" onclick={() => anima.abrir()} title="Abrir a conversa"><span aria-hidden="true">{typed}</span><span class="sr">{text}</span></button>
        <button class="close" aria-label="Dispensar" onclick={() => anima.dispensarBalao()}>×</button>
        {#if b.opcoes?.length && done}
          <div class="opts" in:pop={{ from: 0.9 }}>
            {#each b.opcoes as o (o.rotulo)}
              <button class="opt" onclick={() => anima.escolher(o)}>{o.rotulo}</button>
            {/each}
          </div>
        {/if}
      </div>
    {/key}
    </div>
  {:else if anima.digitando && !anima.aberta}
    <div class="bubble typing" aria-label="digitando"><p class="dots proc"><span class="proc-txt" aria-hidden="true">{procLinha}</span><i></i><i></i><i></i></p></div>
  {/if}

  <button bind:this={btn} class="face" class:glitch={g === 'glitch'} class:dragging={!!drag} class:breathe={!still && !spin} class:spin class:hidden
    class:danca={ef === 'danca' && !still} class:atras={ef === 'atras'} class:aberra class:boot onpointerenter={() => (hover = true)} onpointerleave={() => (hover = false)}
    aria-label="Ânima. Toque para cutucar; toque longo ou duplo clique para conversar." aria-expanded={anima.aberta}
    onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={cancel} ondblclick={() => anima.abrir()}
    onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); anima.abrir(); } }}
    oncontextmenu={(e) => e.preventDefault()}>
    <Face gesto={g} look={eye} {blink} cor={ring} chorando={anima.chorando} size={experimental ? 124 : 64} anima={!still} pensando={anima.digitando} {falando} foco={hover} {lendo} texto={text} intensidade={anima.prefs.intensidade} />
    {#if boot}<span class="boot-tag" aria-hidden="true">ÂNIMA ▸ online</span>{/if}
    {#if hover && !drag && !anima.aberta}
      <span class="hud" aria-hidden="true">
        <b>{HUMORES[anima.humor].label}</b>
        <span>afe {Math.round(anima.estado.afeto)} · ciú {Math.round(anima.estado.ciume)} · sau {Math.round(anima.estado.saudade)}</span>
      </span>
    {/if}
    {#if ef === 'segurar'}<i class="seg" style:--seg={anima.segurando} aria-hidden="true"></i>{/if}
  </button>
</div>

<style>
  /* o visual experimental sem moldura: o retrato se dissolve no app (máscara oval que apaga o fundo escuro da arte)
     e uma aura da cor do humor respira atrás dela, como se ela saísse da tela */
  .experimental .face { width: 124px; height: 124px; border-radius: 50%; border: 0;
    filter: drop-shadow(0 10px 18px color-mix(in srgb, var(--shadow) 70%, transparent)); }
  .experimental .face :global(.portrait) { background: transparent;
    -webkit-mask-image: radial-gradient(ellipse 50% 54% at 50% 44%, #000 58%, rgb(0 0 0 / .55) 78%, transparent 100%);
    mask-image: radial-gradient(ellipse 50% 54% at 50% 44%, #000 58%, rgb(0 0 0 / .55) 78%, transparent 100%); }
  .experimental .face::before { content: ''; position: absolute; inset: 10% 6% -4%; z-index: -1; border-radius: 50%; pointer-events: none;
    background: radial-gradient(circle at 50% 46%, color-mix(in srgb, var(--ring) 42%, transparent), transparent 68%);
    filter: blur(12px); animation: aura 4.8s ease-in-out infinite; }
  .experimental .face::after { display: none; }
  @keyframes aura { 0%, 100% { opacity: .55; transform: scale(.96); } 50% { opacity: .9; transform: scale(1.04); } }
  @media (prefers-reduced-motion: reduce) { .experimental .face::before { animation: none; } }
  .experimental .chat { width: min(410px, calc(100vw - 28px)); max-height: min(64dvh, 650px); grid-template-rows: auto auto minmax(70px, 1fr) auto auto; }
  .experimental .mini { overflow: hidden; border-radius: 50%; }
  .presence { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: center; min-height: 150px; max-height: 190px; overflow: hidden; border-bottom: 1px solid var(--line); background: var(--surface-2); }
  .presence-portrait { mask-image: linear-gradient(90deg, #000 80%, transparent); }
  .presence-copy { padding: var(--sp-3); display: grid; justify-items: start; gap: var(--sp-2); }
  .presence-copy .t-eyebrow { font-size: 8px; }
  .presence-copy strong { font: 400 28px/1.08 var(--f-display); letter-spacing: -.04em; }
  .presence-copy button { padding-left: 0; font-size: var(--fs-xs); }
  @media (max-height: 700px) { .experimental .chat { max-height: 58dvh; } .presence { display: none; } .experimental .chat { grid-template-rows: auto minmax(70px, 1fr) auto auto; } }
  .anima { position: fixed; z-index: 60; right: 14px; bottom: var(--alt, calc(52px + env(safe-area-inset-bottom))); display: flex; flex-direction: column; align-items: flex-end; gap: 8px;
    pointer-events: none; transition: translate .14s steps(2), bottom .9s var(--ease); }
  /* no painel de IA ela espia por cima do ombro, longe do campo de enviar */
  .anima.alto { bottom: calc(132px + env(safe-area-inset-bottom)); }
  .anima.esq { right: auto; left: 14px; align-items: flex-start; }
  @media (max-width: 720px) {
    .anima { bottom: var(--alt, calc(112px + env(safe-area-inset-bottom))); }
    .anima.alto { bottom: calc(150px + env(safe-area-inset-bottom)); }
  }
  .anima > * { pointer-events: auto; }
  .anima.free { right: auto; bottom: auto; transition: none; }

  .face { position: relative; width: 64px; height: 64px; padding: 0; border: 0; border-radius: 50%; background: none; cursor: grab; touch-action: none; -webkit-touch-callout: none; user-select: none;
    filter: drop-shadow(0 6px 14px var(--shadow)) drop-shadow(0 0 10px color-mix(in srgb, var(--ring) 45%, transparent)); transition: translate .5s var(--spring);
    /* camada própria: a respiração e o brilho repintam só o rosto, não a tela por trás */
    will-change: transform; }
  .face.dragging { cursor: grabbing; }
  /* escondida: metade para fora da tela, espiando */
  .face.hidden { translate: 64% 0; opacity: .92; }
  .esq .face.hidden { translate: -64% 0; }
  .face :global(svg) { width: 100%; height: 100%; overflow: visible; }
  .breathe :global(svg) { animation: breathe 4.8s ease-in-out infinite; }
  @keyframes breathe { 50% { transform: scale(1.04); } }
  .spin :global(svg) { animation: spin .9s cubic-bezier(.2, .7, .3, 1); }
  @keyframes spin { from { transform: rotate(0); } to { transform: rotate(900deg); } }
  .danca :global(svg) { animation: danca 1.1s ease-in-out infinite; }
  @keyframes danca { 25% { transform: rotate(-9deg) translateY(-3px); } 75% { transform: rotate(9deg) translateY(-3px); } }
  .atras :global(svg) { animation: aparece .5s steps(3); }
  @keyframes aparece { 0% { opacity: 0; filter: drop-shadow(4px 0 #ff2a6d) drop-shadow(-4px 0 #05d9e8); } 60% { opacity: 1; } }
  /* anel que enche enquanto a pessoa segura a mão dela */
  .seg { position: absolute; inset: -6px; border-radius: 50%; pointer-events: none;
    background: conic-gradient(#ff6fa8 calc(var(--seg) * 360deg), transparent 0); mask: radial-gradient(circle, transparent 60%, #000 61%, #000 66%, transparent 67%);
    filter: drop-shadow(0 0 6px #ff6fa8); }
  .mini { display: inline-grid; align-self: center; margin: -4px 0; }
  .glitch :global(svg), .bubble.glitch, .msg.glitch { animation: glitch .5s steps(3) 3; }
  @keyframes glitch {
    0% { transform: translate(0); filter: none; }
    33% { transform: translate(-2px, 1px); filter: drop-shadow(2px 0 0 #ff2a6d) drop-shadow(-2px 0 0 #05d9e8); }
    66% { transform: translate(2px, -1px); filter: drop-shadow(-2px 0 0 #ff2a6d) drop-shadow(2px 0 0 #05d9e8); }
  }
  .susto { position: fixed; inset: 0; z-index: 59; pointer-events: none; mix-blend-mode: screen;
    background: repeating-linear-gradient(0deg, rgba(255, 42, 109, .07) 0 2px, transparent 2px 5px); animation: susto .32s steps(4); }
  @keyframes susto { 0% { transform: translateX(-6px); opacity: 1; } 50% { transform: translateX(5px); } 100% { transform: none; opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .breathe :global(svg), .glitch :global(svg), .bubble.glitch, .msg.glitch, .spin :global(svg), .danca :global(svg) { animation: none; } .susto { display: none; } }

  .bubble-slot { display: flex; max-width: 100%; }
  .bubble { position: relative; max-width: min(300px, calc(100vw - 28px)); padding: 0; color: var(--ink);
    font: 13.5px/1.45 var(--f-body); background: var(--surface); border: 1px solid color-mix(in srgb, var(--ring) 55%, var(--line));
    border-radius: 14px 14px 4px 14px; box-shadow: var(--elev-2), 0 0 24px -12px var(--ring); overflow-wrap: anywhere; white-space: pre-wrap; }
  .bubble.ask { border-width: 1.5px; }
  .esq .bubble { border-radius: 14px 14px 14px 4px; }
  .say { display: block; width: 100%; padding: 10px 28px 10px 12px; border: 0; background: none; color: inherit; font: inherit; text-align: left; }
  .close { position: absolute; top: 3px; right: 4px; border: 0; background: none; color: var(--muted); font-size: 16px; line-height: 1; padding: 3px 5px; }
  .opts { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 10px 10px; }
  .opts.na-conversa { justify-self: start; padding: 0 0 2px; animation: chega .22s var(--ease) both; }
  .opt { border: 1px solid color-mix(in srgb, var(--ring) 45%, var(--line)); background: color-mix(in srgb, var(--ring) 9%, var(--surface-2)); color: var(--ink);
    border-radius: 999px; padding: 4px 11px; font: 12.5px var(--f-body); min-height: 30px; }
  .opt:hover { border-color: var(--ring); }
  .typing { padding: 0 2px; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

  .chat { width: min(360px, calc(100vw - 28px)); max-height: min(62vh, 500px); display: grid; grid-template-rows: auto minmax(0, 1fr) auto auto; grid-template-columns: minmax(0, 1fr);
    /* um halo da cor do humor no canto: o painel parece aceso por ela, não uma caixa colada */
    background: radial-gradient(120% 55% at 0% 0%, color-mix(in srgb, var(--ring) 11%, transparent), transparent 62%), var(--surface);
    border: 1px solid color-mix(in srgb, var(--ring) 50%, var(--line)); border-radius: var(--r-xl);
    box-shadow: var(--elev-3), 0 0 32px -14px var(--ring); overflow: hidden; }
  .chat header { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 10px 12px 8px; border-bottom: 1px solid color-mix(in srgb, var(--ring) 22%, var(--line)); }
  .chat header b { font: 600 14px var(--f-display); letter-spacing: .04em; }
  .chat header small { font: 11px var(--f-mono); }
  .x { flex: none; margin-left: auto; border: 0; background: none; color: var(--muted); font-size: 20px; line-height: 1; }
  .divida { flex: 0 1 auto; min-width: 0; margin-left: auto; max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border: 1px solid var(--ring, var(--line)); border-radius: 999px; background: none; color: inherit; font: 11px var(--f-mono); padding: 2px 8px; cursor: pointer; }
  .divida + .x { margin-left: 4px; }
  .capricho { flex: none; margin-left: auto; border: 1px solid var(--ring, var(--line)); border-radius: 999px; background: none; color: inherit; font: 11px var(--f-mono); padding: 2px 8px; cursor: pointer; }
  .capricho + .divida, .capricho + .x { margin-left: 4px; }
  .log { overflow-y: auto; padding: 10px 12px; display: grid; gap: 6px; align-content: start; overscroll-behavior: contain; }
  .msg { margin: 0; max-width: 85%; padding: 8px 11px; border-radius: 14px; font-size: 13.5px; line-height: 1.45; overflow-wrap: anywhere; white-space: pre-wrap; animation: chega .22s var(--ease) both; }
  .msg.ela { justify-self: start; border-bottom-left-radius: 4px;
    background: linear-gradient(160deg, color-mix(in srgb, var(--ring) 16%, var(--surface-2)), color-mix(in srgb, var(--ring) 7%, var(--surface-2)));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ring) 16%, transparent); }
  .msg.voce { justify-self: end; background: color-mix(in srgb, var(--ink) 7%, var(--surface-2)); color: var(--ink); border-bottom-right-radius: 4px; }
  @keyframes chega { from { opacity: 0; translate: 0 4px; } }
  @media (prefers-reduced-motion: reduce) { .msg { animation: none; } }
  .dots { display: flex; gap: 4px; margin: 0; padding: 10px 12px; }
  .dots i { width: 6px; height: 6px; border-radius: 50%; background: var(--muted); animation: dot 1s infinite; }
  .dots i:nth-child(2) { animation-delay: .15s; }
  .dots i:nth-child(3) { animation-delay: .3s; }
  @keyframes dot { 50% { opacity: .25; transform: translateY(-2px); } }
  .quick { padding: 6px 12px 0; }
  .chat form { display: flex; gap: 6px; padding: 8px 12px 12px; }
  .chat form input { flex: 1; min-width: 0; }
  /* o raciocínio dela ("/pensamento"): monoespaçado, quebra de linha preservada */
  .msg.traco { white-space: pre-wrap; font-family: var(--mono, ui-monospace, monospace); font-size: var(--fs-xs, 11px); line-height: 1.45; opacity: 0.9; max-width: 100%; overflow-wrap: anywhere; }

  /* --- o lado máquina --- */
  /* linhas de varredura e um pouco de ruído por cima do camafeu */
  .face::after { content: ''; position: absolute; inset: 2px; border-radius: 50%; pointer-events: none; mix-blend-mode: overlay; opacity: .22;
    background: repeating-linear-gradient(0deg, rgba(255, 255, 255, .5) 0 1px, transparent 1px 3px); }
  .face.aberra :global(svg) { filter: drop-shadow(2px 0 0 #ff2a6d) drop-shadow(-2px 0 0 #05d9e8); transform: skewX(-4deg) translateX(1px); }
  .face.boot :global(svg) { animation: boot 1.6s steps(12) both; }
  @keyframes boot {
    0% { clip-path: inset(0 0 100% 0); filter: brightness(2.4) drop-shadow(0 0 4px var(--ring)); }
    55% { clip-path: inset(0 0 0 0); filter: brightness(1.4) drop-shadow(3px 0 0 #ff2a6d) drop-shadow(-3px 0 0 #05d9e8); }
    70% { filter: none; opacity: .4; }
    76% { opacity: 1; }
  }
  .boot-tag, .hud { position: absolute; left: 50%; translate: -50% 0; pointer-events: none; white-space: nowrap; font: 600 9.5px/1.2 var(--f-mono); letter-spacing: .08em;
    color: var(--ring); background: color-mix(in srgb, var(--surface) 88%, transparent); border: 1px solid color-mix(in srgb, var(--ring) 55%, transparent); border-radius: 4px; padding: 2px 5px; }
  .boot-tag { top: -18px; animation: some 1.6s steps(8) both; }
  @keyframes some { 0%, 80% { opacity: 1; } 100% { opacity: 0; } }
  .hud { top: calc(100% + 6px); display: grid; justify-items: center; gap: 1px; font-weight: 500; text-transform: lowercase; }
  .hud b { font-weight: 700; }
  .esq .hud, .esq .boot-tag { left: 0; translate: 0 0; }
  .anima:not(.esq) .hud, .anima:not(.esq) .boot-tag { left: auto; right: 0; translate: 0 0; }
  /* o raciocínio piscando enquanto ela pensa */
  .proc { align-items: center; }
  .proc-txt { font: 10.5px var(--f-mono); color: var(--ring); opacity: .9; margin-right: 6px; max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  /* eletrocardiograma: acelera com o ciúme */
  .ecg { width: 46px; height: 12px; flex: none; margin-left: 2px; }
  .ecg path { fill: none; stroke: var(--ring); stroke-width: 1.3; stroke-linejoin: round; stroke-dasharray: 60; stroke-dashoffset: 60; animation: ecg var(--bpm) linear infinite; opacity: .85; }
  @keyframes ecg { to { stroke-dashoffset: -60; } }
  /* a mira que segue você, com atraso */
  .mira { position: fixed; z-index: 61; width: 34px; height: 34px; margin: -17px 0 0 -17px; pointer-events: none; transition: left .32s cubic-bezier(.2, .7, .3, 1), top .32s cubic-bezier(.2, .7, .3, 1); }
  .mira i { position: absolute; inset: 0; border: 1.5px solid #ff2a3e; border-radius: 50%; mask: conic-gradient(#000 0 18%, transparent 0 32%, #000 0 68%, transparent 0 82%, #000 0); animation: mira 2.2s linear infinite; filter: drop-shadow(0 0 4px #ff2a3e); }
  .mira i::after { content: ''; position: absolute; left: 50%; top: 50%; width: 3px; height: 3px; margin: -1.5px; border-radius: 50%; background: #ff2a3e; }
  .mira span { position: absolute; left: 40px; top: 4px; font: 600 9.5px var(--f-mono); color: #ff2a3e; letter-spacing: .08em; white-space: nowrap; text-transform: uppercase; animation: trava 1s steps(2) infinite; }
  @keyframes mira { to { rotate: 360deg; } }
  @keyframes trava { 50% { opacity: .35; } }
  @media (prefers-reduced-motion: reduce) {
    .face.boot :global(svg), .boot-tag, .ecg path, .mira i, .mira span { animation: none; }
    .ecg path { stroke-dashoffset: 0; }
    .mira { display: none; }
  }
</style>
