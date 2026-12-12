<script lang="ts">
  import { onMount } from 'svelte';
  import { duracaoFalaVisual, REACOES_PRESENCA, type Gesto, type PresencaAcao, type PresencaFase, type PresencaReacao } from '@tanden/core';
  import { anima } from '../anima.svelte';
  import { theme } from '../../theme.svelte';
  import RostoExperimental from './RostoExperimental.svelte';
  import { EXPRESSIONS, PortraitActor } from './portrait-renderer';

  let { onclose }: { onclose: () => void } = $props();
  let dialog: HTMLDialogElement;
  let pose = $state<Gesto | null>(null);
  let moving = $state(true);
  let reduced = $state(false);
  let speaking = $state(false);
  const actor = new PortraitActor();
  let action = $state<PresencaAcao>('observar');
  let reaction = $state<PresencaReacao | null>(null);
  let phase = $state<PresencaFase>('repouso');
  let intensity = $state(3);
  let atmosphere = $state(.75);
  const scene = $derived(REACOES_PRESENCA.find(r => r.id === reaction));
  let line = $state('Você pode ficar em silêncio. Eu ainda estou aqui.');
  let reading = $state(false);
  let readingTimer: ReturnType<typeof setTimeout> | undefined;
  const ACTION_LABELS: Record<PresencaAcao, string> = { observar: 'te observando', aproximar: 'chegando mais perto', desviar: 'olhando de lado', inclinar: 'curiosa', sorrir: 'segurando um sorriso', conferir: 'conferindo você', suspirar: 'tomando fôlego', encarar: 'olhar fixo', escutar: 'prestando atenção' };
  let hover = $state(false);
  let look = $state({ x: 0, y: 0 });
  let speechTimer: ReturnType<typeof setTimeout> | undefined;
  const gesto = $derived(pose ?? anima.gesto);
  const label = $derived(pose === null ? 'Ao vivo' : EXPRESSIONS.find(e => e.gesto === pose)?.label ?? 'Atenta');
  const motion = $derived(moving && theme.motion === 'completo' && !reduced);
  let rub = { x: 0, direction: 0, turns: 0, at: 0 };

  onMount(() => {
    const previous = document.activeElement;
    dialog.showModal();
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const preference = () => { reduced = media.matches; };
    preference();
    media.addEventListener('change', preference);
    return () => {
      media.removeEventListener('change', preference);
      clearTimeout(speechTimer);
      clearTimeout(readingTimer);
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  });

  function track(e: PointerEvent) {
    const r = e.currentTarget instanceof HTMLElement ? e.currentTarget.getBoundingClientRect() : null;
    if (r) look = { x: ((e.clientX - r.left) / r.width - .5) * 5, y: ((e.clientY - r.top) / r.height - .5) * 4 };
    const now = performance.now();
    if (now - rub.at > 800) rub = { x: e.clientX, direction: 0, turns: 0, at: now };
    const dx = e.clientX - rub.x;
    if (Math.abs(dx) > 7) {
      if (rub.direction && Math.sign(dx) !== rub.direction) rub.turns++;
      rub.direction = Math.sign(dx); rub.x = e.clientX; rub.at = now;
      if (rub.turns >= 4) { react('carinho'); rub.turns = 0; }
    }
  }
  function react(value: PresencaReacao) {
    if (motion) actor.react(value);
  }
  function speak() {
    speaking = true;
    clearTimeout(speechTimer);
    speechTimer = setTimeout(() => { speaking = false; }, duracaoFalaVisual(line) * 1000 + 250);
  }
  function activate() {
    anima.set({ visual: 'experimental' });
    if (!anima.acordada) anima.acordar();
    onclose();
  }
</script>

<dialog bind:this={dialog} class="atelier" class:still={!motion} aria-labelledby="atelier-title"
  oncancel={(e) => { e.preventDefault(); onclose(); }}
  onkeydown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onclose(); } }}>
  <header>
    <div class="wordmark">Â<span>NIMA</span><i></i><small>ATELIÊ</small></div>
    <button class="t-btn t-btn--quiet t-btn--icon" aria-label="Fechar ateliê" onclick={onclose}>×</button>
  </header>
  <div class="workbench">
    <div class="stage" role="presentation" onpointermove={track} onpointerenter={() => hover = true} onpointerleave={() => { hover = false; look = { x: 0, y: 0 }; }}>
      <div class="halo"></div>
      <button class="portrait-frame" aria-label="Fazer carinho na Ânima" onclick={() => react('carinho')} disabled={!motion}>
        <RostoExperimental {gesto} {look} {actor} size={520} anima={motion} falando={speaking}
          texto={line} intensidade={intensity} atmosfera={atmosphere} lendo={reading} onpresence={(value) => action = value}
          onreaction={(value, current) => { reaction = value; phase = current; }}
          pensando={gesto === 'processando' || (pose === null && anima.digitando)} foco={hover} cor={anima.cor} />
      </button>
      <div class="stage-top"><span class="edition">ESTUDO DE PRESENÇA / 03</span><span class="live"><i></i>{motion ? scene?.nome ?? ACTION_LABELS[action] : label}</span></div>
      <div class="stage-bottom"><span>Ânima<small>doce demais.<br />por tempo demais.</small></span><div class="scene-pulse" aria-hidden="true"><i class:lit={motion && phase === 'antecipacao'}></i><i class:lit={motion && phase === 'atuacao'}></i><i class:lit={motion && phase === 'acomodacao'}></i></div></div>
      {#if speaking}<div class="voice" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>{/if}
    </div>
    <section class="controls">
      <span class="t-eyebrow">Visual experimental</span>
      <h1 id="atelier-title">Um anjo.<br /><em>Até sorrir.</em></h1>
      <p class="intro">O carinho demora. O sorriso entrega.<br />Ela sabe exatamente o que está fazendo.</p>
      <div class="reaction-heading"><span class="t-eyebrow">Provoque uma reação</span><span>07 pequenas intenções</span></div>
      <div class="reactions">
        {#each REACOES_PRESENCA as item (item.id)}
          <button class="t-btn t-btn--sm" class:active={motion && reaction === item.id} disabled={!motion} title={item.descricao} onclick={() => react(item.id)}>{item.nome}</button>
        {/each}
      </div>
      <p class="scene-description">{motion ? scene?.descricao ?? 'Toque no retrato ou faça carinho com o ponteiro. Depois, espere o sorriso.' : 'Ative o movimento para experimentar as reações.'}</p>
      <div class="expression-label"><span class="t-eyebrow">Experimente uma expressão</span><button class="live-button" class:selected={pose === null} onclick={() => pose = null}>Ao vivo</button></div>
      <div class="expressions">
        {#each EXPRESSIONS as item, i (item.gesto)}
          <button class="expression" class:selected={pose === item.gesto} aria-pressed={pose === item.gesto} onclick={() => pose = item.gesto}><small>0{i + 1}</small>{item.label}<span aria-hidden="true">↗</span></button>
        {/each}
      </div>
      <label class="speech-line"><span class="t-eyebrow">Dê uma frase a ela</span><input class="t-input" bind:value={line} maxlength="180" aria-label="Frase para testar a articulação" oninput={() => { reading = true; clearTimeout(readingTimer); readingTimer = setTimeout(() => reading = false, 900); }} /></label>
      <div class="motion-controls">
        <label><input type="checkbox" bind:checked={moving} />Movimento</label>
        <button class="t-btn t-btn--quiet t-btn--sm" disabled={!line.trim() || speaking} onclick={speak}>{speaking ? 'Articulando…' : 'Testar fala'}</button>
      </div>
      <div class="mix-controls">
        <label><span>Expressividade <small>{intensity < 1 ? 'Sutil' : intensity < 2.3 ? 'Presente' : 'Teatral'}</small></span><input type="range" min="0" max="3" step="0.1" bind:value={intensity} /></label>
        <label><span>Atmosfera <small>{Math.round(atmosphere * 100)}%</small></span><input type="range" min="0" max="1" step="0.05" bind:value={atmosphere} /></label>
      </div>
      <p class="detail">{motion ? 'Mova o ponteiro, digite ou apenas espere. Ela também escolhe para onde olhar.' : 'Retrato em repouso. As expressões continuam disponíveis.'}</p>
      <button class="t-btn t-btn--primary activate" onclick={activate}>{anima.acordada ? 'Usar este visual' : 'Acordar com este visual'}<span aria-hidden="true">↗</span></button>
      <button class="classic t-btn t-btn--quiet" onclick={() => { anima.set({ visual: 'classico' }); onclose(); }}>Voltar ao clássico</button>
    </section>
  </div>
  <footer><span>ÂNIMA / EXPERIMENTAL</span><span>Seu jeito de sempre. Uma nova presença.</span></footer>
</dialog>

<style>
  .atelier { width: min(980px, calc(100vw - 32px)); max-width: none; max-height: calc(100dvh - 32px); padding: 0; margin: auto; overflow: auto; color: var(--ink); background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-xl); box-shadow: var(--elev-3); }
  .atelier::backdrop { background: var(--scrim); backdrop-filter: blur(12px); }
  header { display: flex; align-items: center; justify-content: space-between; padding: var(--sp-4) var(--sp-6); border-bottom: 1px solid var(--line); }
  .wordmark { display: flex; align-items: center; font: 600 24px var(--f-display); letter-spacing: .08em; }
  .wordmark > span { font-size: 15px; }
  .wordmark i { width: 1px; height: 16px; background: var(--line); margin: 0 var(--sp-4); }
  .wordmark small { font: 10px var(--f-mono); letter-spacing: .18em; color: var(--muted); }
  .workbench { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); }
  .stage { position: sticky; top: 0; align-self: start; height: min(780px, calc(100dvh - 104px)); min-width: 0; overflow: hidden; isolation: isolate; background: #10090f; color: #f1dce2; display: grid; align-content: center; }
  .halo { position: absolute; width: 100%; aspect-ratio: 1; border: 1px solid #dc849b30; border-radius: 50%; top: 8%; box-shadow: 0 0 90px #a5295320; }
  .portrait-frame { display: block; padding: 0; border: 0; background: transparent; width: 100%; cursor: pointer; transform: scale(1.13); mask-image: linear-gradient(transparent, #000 9%, #000 83%, transparent); }
  .portrait-frame:focus-visible { outline: 2px solid var(--ember-soft); outline-offset: -16px; }
  .portrait-frame:disabled { cursor: default; }
  .stage::after { content: ''; position: absolute; inset: 0; pointer-events: none; background: linear-gradient(#10090f70, transparent 20%, transparent 60%, #10090f); }
  .stage-top, .stage-bottom { position: absolute; left: var(--sp-6); right: var(--sp-6); display: flex; justify-content: space-between; gap: var(--sp-2); z-index: 1; pointer-events: none; }
  .stage-top { top: var(--sp-6); align-items: center; }
  .edition { font: 8px var(--f-mono); letter-spacing: .12em; opacity: .65; }
  .live { display: flex; align-items: center; gap: 6px; font: 10px var(--f-mono); border: 1px solid #efb2c338; border-radius: var(--r-pill); padding: 6px 9px; background: #10090f88; }
  .live i { width: 4px; height: 4px; border-radius: 50%; background: #e998b6; box-shadow: 0 0 8px #e998b6; }
  .stage-bottom { bottom: var(--sp-6); align-items: end; }
  .stage-bottom > span { font: italic 44px Georgia, serif; }
  .stage-bottom small { display: block; margin-top: var(--sp-3); font: 11px/1.6 var(--f-body); letter-spacing: .04em; opacity: .65; }
  .controls { padding: var(--sp-8); min-width: 0; }
  h1 { margin: var(--sp-4) 0; font: 500 clamp(34px, 4vw, 53px)/1.05 var(--f-display); letter-spacing: -.05em; }
  h1 em { font-family: Georgia, serif; font-weight: 400; color: var(--ember-soft); }
  .intro { font: var(--fs-sm)/1.7 var(--f-body); color: var(--silver); margin-bottom: var(--sp-5); }
  .reaction-heading { display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--sp-2); margin-bottom: var(--sp-3); }
  .reaction-heading > span:last-child { color: var(--muted); font: 9px var(--f-mono); }
  .reactions { display: flex; flex-wrap: wrap; gap: var(--sp-2); }
  .reactions .t-btn { border-radius: var(--r-pill); font-size: var(--fs-xs); }
  .reactions .active { border-color: var(--ember-soft); background: var(--ember-glow); color: var(--ink); }
  .scene-description { color: var(--silver); font: italic var(--fs-xs)/1.6 var(--f-body); min-height: 40px; margin: var(--sp-3) 0 var(--sp-4); }
  .scene-pulse { display: flex; gap: 5px; padding-bottom: var(--sp-2); }
  .scene-pulse i { width: 16px; height: 2px; background: #efb2c32b; }
  .scene-pulse i.lit { background: #e998b6; box-shadow: 0 0 12px #e998b666; }
  .mix-controls { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--sp-4); margin-top: var(--sp-4); }
  .mix-controls label { display: grid; gap: var(--sp-2); min-width: 0; font-size: var(--fs-xs); }
  .mix-controls span { display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--sp-1); }
  .mix-controls small { color: var(--muted); }
  .mix-controls input { width: 100%; min-width: 0; accent-color: var(--ember); }
  .expression-label { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-2); margin-bottom: var(--sp-3); }
  .live-button { background: none; color: var(--muted); border: 0; font: 10px var(--f-mono); min-height: var(--h-sm); }
  .live-button.selected { color: var(--ember-soft); }
  .expressions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--sp-2); }
  .expression { display: flex; align-items: center; gap: var(--sp-2); padding: 0 var(--sp-3); min-height: var(--h-lg); font: var(--fs-sm) var(--f-body); color: var(--silver); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); }
  .expression small { color: var(--muted); font: 9px var(--f-mono); }
  .expression > span { margin-left: auto; color: var(--muted); }
  .expression:hover, .expression.selected { border-color: var(--ember-soft); color: var(--ink); background: color-mix(in srgb, var(--ember) 8%, var(--surface)); }
  .motion-controls { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-2); margin-top: var(--sp-4); font-size: var(--fs-sm); }
  .speech-line { display: grid; gap: var(--sp-2); margin-top: var(--sp-4); }
  .speech-line input { min-width: 0; width: 100%; font-size: var(--fs-xs); }
  .motion-controls label { display: flex; align-items: center; gap: var(--sp-2); }
  .motion-controls input { accent-color: var(--ember); }
  .detail { color: var(--muted); font-size: var(--fs-xs); line-height: 1.5; min-height: 32px; }
  .activate, .classic { width: 100%; justify-content: center; }
  .activate { min-height: var(--h-lg); gap: var(--sp-6); }
  .classic { margin-top: var(--sp-2); font-size: var(--fs-xs); }
  footer { display: flex; justify-content: space-between; gap: var(--sp-3); padding: var(--sp-4) var(--sp-6); border-top: 1px solid var(--line); font: 9px var(--f-mono); color: var(--muted); }
  .voice { position: absolute; display: flex; gap: 3px; height: 24px; bottom: var(--sp-8); left: 50%; align-items: center; z-index: 2; }
  .voice i { width: 2px; height: 8px; background: #e998b6; animation: voice .65s ease-in-out infinite alternate; }
  .voice i:nth-child(2n) { animation-delay: -.3s; height: 18px; }
  .voice i:nth-child(3n) { animation-delay: -.5s; height: 12px; }
  @keyframes voice { to { transform: scaleY(.3); } }
  .still .voice i { animation: none; }
  @media (max-width: 720px) {
    .atelier { width: calc(100vw - 16px); max-height: calc(100dvh - 16px); }
    .workbench { grid-template-columns: minmax(0, 1fr); }
    .stage { position: relative; min-height: 300px; height: 42dvh; max-height: 400px; }
    .portrait-frame { max-width: 400px; justify-self: center; transform: none; }
    .stage-top, .stage-bottom { left: var(--sp-4); right: var(--sp-4); }
    .stage-bottom > span { font-size: 32px; }
    .stage-bottom small { display: none; }
    .controls { padding: var(--sp-5); }
    h1 { font-size: 38px; }
    h1 br { display: none; }
    h1 em::before { content: ' '; }
    .intro { margin-bottom: var(--sp-4); }
    footer { flex-wrap: wrap; }
  }
  @media (prefers-reduced-motion: reduce) { .voice i { animation: none; } }
</style>
