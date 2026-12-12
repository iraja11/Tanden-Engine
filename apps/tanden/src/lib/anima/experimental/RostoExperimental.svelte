<script lang="ts">
  import { onMount } from 'svelte';
  import type { Gesto, PresencaAcao, PresencaFase, PresencaReacao } from '@tanden/core';
  import { theme } from '../../theme.svelte';
  import Rosto from '../Rosto.svelte';
  import atlas from './expressoes.png';
  import articulation from './articulacao.png';
  import matteUrl from './recorte.png';
  import plateUrl from './fundo.png';
  import { createPortraitRenderer, expressionFrame, type PortraitState, type PortraitActor } from './portrait-renderer';

  let {
    gesto = 'neutro', look = { x: 0, y: 0 }, blink = false, cor = '#ff6fa8',
    chorando = false, size = 64, anima = true, pensando = false,
    falando = false, foco = false, lendo = false,
    texto = '', intensidade = 2, atmosfera = .65, actor, onpresence, onreaction,
  }: {
    gesto?: Gesto; look?: { x: number; y: number }; blink?: boolean; cor?: string;
    chorando?: boolean; size?: number; anima?: boolean; pensando?: boolean;
    falando?: boolean; foco?: boolean; lendo?: boolean;
    texto?: string; intensidade?: number; actor?: PortraitActor; onpresence?: (action: PresencaAcao) => void;
    atmosfera?: number; onreaction?: (reaction: PresencaReacao | null, phase: PresencaFase) => void;
  } = $props();
  let canvas: HTMLCanvasElement;
  let ready = $state(false);
  let failed = $state(false);
  let reduced = $state(false);
  let repaint = () => {};
  const frame = $derived(expressionFrame(gesto));
  const portraitState: PortraitState = $derived({
    gesto, x: look.x, y: look.y, blink, speaking: falando, thinking: pensando,
    reading: lendo, focused: foco, crying: chorando,
    text: texto, intensity: intensidade, atmosphere: atmosfera,
    motion: anima && theme.motion === 'completo' && !reduced,
  });
  $effect(() => { void portraitState; repaint(); });

  onMount(() => {
    let renderer: ReturnType<typeof createPortraitRenderer> = null;
    let disposed = false, visible = true, raf = 0, last = 0;
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const image = new Image();
    const speechImage = new Image();
    const matte = new Image();
    const plate = new Image();
    let assetsReady = false;
    let action: PresencaAcao | undefined;
    let reaction: PresencaReacao | null | undefined, phase: PresencaFase | undefined;
    const draw = (now: number) => {
      raf = 0;
      if (disposed || !renderer || !visible || document.hidden) return;
      if (now - last >= 32 || !portraitState.motion) {
        const frame = renderer.draw(now, portraitState);
        if (frame.acao !== action) { action = frame.acao; onpresence?.(action); }
        if (frame.reacao !== reaction || frame.fase !== phase) {
          reaction = frame.reacao; phase = frame.fase; onreaction?.(reaction, phase);
        }
        last = now;
      }
      if (portraitState.motion) raf = requestAnimationFrame(draw);
    };
    const wake = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
      if (!disposed && visible && !document.hidden && renderer) raf = requestAnimationFrame(draw);
    };
    repaint = wake;
    const preference = () => { reduced = media.matches; wake(); };
    preference();
    media.addEventListener('change', preference);
    document.addEventListener('visibilitychange', wake);
    const resize = new ResizeObserver(entries => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      const pixels = Math.min(2, devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round(rect.width * pixels));
      canvas.height = Math.max(1, Math.round(rect.height * pixels));
      wake();
    });
    resize.observe(canvas);
    const observer = new IntersectionObserver(entries => { visible = entries[0]?.isIntersecting ?? false; wake(); });
    observer.observe(canvas);
    const lost = (e: Event) => { e.preventDefault(); ready = false; cancelAnimationFrame(raf); renderer?.dispose(); renderer = null; };
    const restore = () => {
      if (disposed || !assetsReady) return;
      renderer?.dispose();
      renderer = createPortraitRenderer(canvas, { atlas: image, articulation: speechImage, matte, plate }, actor);
      ready = !!renderer;
      wake();
    };
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', restore);
    image.src = atlas;
    speechImage.src = articulation;
    matte.src = matteUrl;
    plate.src = plateUrl;
    void Promise.all([image.decode(), speechImage.decode(), matte.decode(), plate.decode()]).then(() => { assetsReady = true; restore(); }).catch(() => {
      if (!disposed) failed = !image.naturalWidth;
    });
    return () => {
      disposed = true;
      repaint = () => {};
      cancelAnimationFrame(raf);
      observer.disconnect();
      resize.disconnect();
      media.removeEventListener('change', preference);
      document.removeEventListener('visibilitychange', wake);
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restore);
      renderer?.dispose();
    };
  });
</script>

<span class="portrait" class:focused={foco} style:width="{size}px" style:--aura={cor} aria-hidden="true">
  {#if failed}
    <Rosto {gesto} {look} {blink} {cor} {chorando} {size} {anima} {pensando} {falando} {foco} {lendo} />
  {:else}
    <span class="fallback" style:background-image="url('{atlas}')" style:background-position="{(frame % 3) * 50}% {Math.floor(frame / 3) * 100}%"></span>
  {/if}
  <canvas bind:this={canvas} class:ready></canvas>
  <span class="glass"></span>
</span>

<style>
  .portrait { position: relative; display: block; max-width: 100%; aspect-ratio: 1; overflow: hidden; isolation: isolate; border-radius: inherit; background: #10090f; }
  .fallback, canvas, .glass { position: absolute; inset: 0; width: 100%; height: 100%; }
  .fallback { background-size: 300% 200%; }
  canvas { opacity: 0; transition: opacity .3s; }
  canvas.ready { opacity: 1; }
  .glass { pointer-events: none; box-shadow: inset 0 0 30px #10090f33; background: linear-gradient(140deg, #ffffff08, transparent 35%, #00000012); }
  .focused .glass { box-shadow: inset 0 0 30px color-mix(in srgb, var(--aura) 12%, transparent); }
  @media (prefers-reduced-motion: reduce) { canvas { transition: none; } }
</style>
