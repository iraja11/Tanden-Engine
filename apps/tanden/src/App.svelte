<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { engine } from './lib/engine.svelte';
  import Orb from './lib/Orb.svelte';
  import Veins from './lib/Veins.svelte';
  import { updater } from './lib/updater.svelte';
  import DrivePanel from './lib/DrivePanel.svelte';
  import AiPanel from './lib/AiPanel.svelte';
  import RemindersPanel from './lib/RemindersPanel.svelte';
  import { reminders } from './lib/reminders.svelte';
  import Quadro from './lib/quadro/Quadro.svelte';
  import { quadros } from './lib/quadro/quadros.svelte';
  import SheetsView from './lib/sheets/SheetsView.svelte';
  import { sheets } from './lib/sheets/sheets.svelte';
  import FilesView from './lib/files/FilesView.svelte';
  import LibraryView from './lib/biblioteca/LibraryView.svelte';
  import { biblioteca } from './lib/biblioteca/biblioteca.svelte';
  import { files } from './lib/files/files.svelte';
  import { notes } from './lib/editor/notes.svelte';
  import NotePage from './lib/editor/NotePage.svelte';
  import Palette from './lib/editor/Palette.svelte';
  import SearchPanel from './lib/editor/SearchPanel.svelte';
  import ExplorePanel from './lib/editor/ExplorePanel.svelte';
  import LutaView from './lib/cadernos/LutaView.svelte';
  import MundoView from './lib/cadernos/MundoView.svelte';
  import { cadernos } from './lib/cadernos/cadernos.svelte';
  import MesaView from './lib/rpg/MesaView.svelte';
  import { mesa } from './lib/rpg/mesa.svelte';
  import RulesDrawer from './lib/rpg/regras/RulesDrawer.svelte';
  import SorteView from './lib/sorte/SorteView.svelte';
  import { sorte } from './lib/sorte/sorte.svelte';
  import SlidesView from './lib/slides/SlidesView.svelte';
  import Presenter from './lib/slides/Presenter.svelte';
  import { slides } from './lib/slides/slides.svelte';
  import PluginsView from './lib/plugins/PluginsView.svelte';
  import PluginFrame from './lib/plugins/PluginFrame.svelte';
  import { plugins } from './lib/plugins/plugins.svelte';
  import DatabasesView from './lib/bases/DatabasesView.svelte';
  import PageTree from './lib/bases/PageTree.svelte';
  import PagePeek from './lib/bases/PagePeek.svelte';
  import PropertiesPanel from './lib/bases/PropertiesPanel.svelte';
  import Popover from './lib/bases/Popover.svelte';
  import { bases } from './lib/bases/bases.svelte';
  import HojeView from './lib/vida/HojeView.svelte';
  import SaudeView from './lib/saude/SaudeView.svelte';
  import { saude } from './lib/saude/saude.svelte';
  import AlimentacaoView from './lib/alimentacao/AlimentacaoView.svelte';
  import { alimentacao } from './lib/alimentacao/alimentacao.svelte';
  import ExerciciosView from './lib/exercicios/ExerciciosView.svelte';
  import { exercicios } from './lib/exercicios/exercicios.svelte';
  import FlashcardsView from './lib/flashcards/FlashcardsView.svelte';
  import AgendaView from './lib/agenda/AgendaView.svelte';
  import { agenda } from './lib/agenda/agenda.svelte';
  import { flashcards } from './lib/flashcards/flashcards.svelte';
  import WebClipDialog from './lib/files/WebClipDialog.svelte';
  import Splash from './lib/Splash.svelte';
  import SettingsPanel from './lib/SettingsPanel.svelte';
  import { feel } from './lib/feel.svelte';
  import { sound } from './lib/sound.svelte';
  import { theme } from './lib/theme.svelte';
  import { commands } from './lib/commands.svelte';
  import { registerAppCommands } from './lib/app-commands';
  import { snippets } from './lib/snippets.svelte';
  import { pop, rise, vanish } from './lib/motion';
  import { back } from './lib/back';
  import { ask } from './lib/ask.svelte';
  import AskDialog from './lib/AskDialog.svelte';
  import Anima from './lib/anima/AnimaView.svelte';
  import AtelieAnima from './lib/anima/experimental/Atelie.svelte';
  import Tributo from './lib/anima/Tributo.svelte';
  import { dona } from './lib/anima/dona.svelte';
  import { anima } from './lib/anima/anima.svelte';

  let host = $state<HTMLElement>();
  let orbWrap = $state<HTMLElement>();
  let notesEl = $state<HTMLElement>();
  let editorEl = $state<HTMLElement>();
  let statusEl = $state<HTMLElement>();
  let drawer = $state(false);
  let drivePanel = $state(false);
  let settings = $state(false);
  let settingsTab = $state<'aparencia' | 'atalhos' | 'snippets'>('aparencia');
  /** modo foco: só a área principal, sem barras */
  let focus = $state(false);
  let splash = $state(true);
  let railList = $state<HTMLElement>();
  let railBtns = $state<Record<string, HTMLElement>>({});
  /** marcador que desliza até o módulo ativo na barra */
  let mark = $state<{ x: number; y: number; w: number; h: number } | null>(null);
  let error = $state('');
  type View = 'hoje' | 'notas' | 'bancos' | 'grafo' | 'ia' | 'lembretes' | 'saude' | 'alimentacao' | 'exercicios' | 'quadros' | 'agenda' | 'planilhas' | 'calculo' | 'flashcards' | 'biblioteca' | 'arquivos' | 'luta' | 'mundos' | 'mesa' | 'sorte' | 'slides' | 'plugins' | `plugin:${string}`;
  // o app abre no painel do dia; as notas ficam a um clique (ou na gaveta)
  let view = $state<View>('hoje');
  /** id do plugin cuja tela está aberta */
  const pluginView = $derived(view.startsWith('plugin:') ? view.slice(7) : null);
  /** o painel de IA fica montado depois de aberto, para não matar as sessões */
  let aiOpened = $state(false);

  const modules = [
    { id: 'hoje', label: 'Hoje', ready: true },
    { id: 'notas', label: 'Notas', ready: true },
    { id: 'bancos', label: 'Bancos', ready: true },
    { id: 'grafo', label: 'Grafo', ready: true },
    { id: 'ia', label: 'IA', ready: true },
    { id: 'lembretes', label: 'Lembretes', ready: true },
    { id: 'saude', label: 'Saúde', ready: true },
    { id: 'alimentacao', label: 'Nutrição', ready: true },
    { id: 'exercicios', label: 'Treinos', ready: true },
    { id: 'quadros', label: 'Quadros', ready: true },
    { id: 'agenda', label: 'Agenda', ready: true },
    { id: 'planilhas', label: 'Planilhas', ready: true },
    { id: 'calculo', label: 'Cálculo', ready: true },
    { id: 'flashcards', label: 'Flashcards', ready: true },
    { id: 'slides', label: 'Slides', ready: true },
    { id: 'mundos', label: 'Mundos', ready: true },
    { id: 'mesa', label: 'Mesa', ready: true },
    { id: 'sorte', label: 'Sorte', ready: true },
    { id: 'luta', label: 'Luta', ready: true },
    { id: 'biblioteca', label: 'Biblioteca', ready: true },
    { id: 'arquivos', label: 'Arquivos', ready: true },
  ];
  /** cada plugin com tela ganha um botão, depois dos módulos */
  const railItems = $derived([
    ...modules,
    ...plugins.rail.map((e) => ({ id: `plugin:${e.manifest.id}`, label: e.manifest.nome, ready: true })),
    { id: 'plugins', label: 'Plugins', ready: true },
  ]);
  const badgeOf = (id: string) => (id === 'lembretes' ? reminders.attention : id === 'flashcards' ? (engine.ready ? flashcards.pending() : 0) : id.startsWith('plugin:') ? plugins.badges[id.slice(7)] ?? 0 : 0);

  $effect(() => { if (engine.ready) void reminders.start(); });
  // depois dos lembretes, que registram os botões dos avisos de água e pausa
  $effect(() => { if (engine.ready) void saude.start(); });
  $effect(() => { if (engine.ready) alimentacao.start(); });
  $effect(() => { if (engine.ready) exercicios.start(); });
  $effect(() => { if (engine.ready) sheets.start(); });
  $effect(() => { if (engine.ready) cadernos.start(); });
  $effect(() => { if (engine.ready) mesa.start(); });
  // "rolar dados" e afins pela paleta abrem a mesa
  $effect(() => { if (mesa.goto) untrack(() => go('mesa')); });
  $effect(() => { if (engine.ready) sorte.start(); });
  // "jogar moeda", "roleta" e afins pela paleta abrem a tela de sorte
  $effect(() => { if (sorte.goto) untrack(() => go('sorte')); });
  $effect(() => { if (engine.ready) files.start(); });
  $effect(() => { if (engine.ready) biblioteca.start(); });
  $effect(() => { if (engine.ready) notes.start(); });
  $effect(() => { if (engine.ready) slides.start(); });
  $effect(() => { if (engine.ready) bases.start(); });
  $effect(() => { if (engine.ready) agenda.start(); });
  // "novo evento" da paleta ou o cartão da agenda no Hoje
  $effect(() => { if (agenda.goto) untrack(() => go('agenda')); });
  // "abrir banco" de outras telas
  $effect(() => { if (bases.goto) untrack(() => go('bancos')); });
  // "criar slides da nota" e importações de .pptx abrem a tela de slides
  $effect(() => { if (slides.goto) untrack(() => go('slides')); });
  $effect(() => { if (engine.ready) void plugins.start(); });
  $effect(() => { if (engine.ready) snippets.start(); });
  // abrir um plugin (pela tela de plugins ou por um aviso dele)
  $effect(() => { const g = plugins.goto; if (g) untrack(() => go(`plugin:${g.id}`)); });
  // plugin desligado com a tela aberta: volta para a lista
  $effect(() => { if (pluginView && !plugins.active.some((e) => e.manifest.id === pluginView)) view = 'plugins'; });
  // abrir um quadro de fora (paleta, grafo, "mapa da nota")
  $effect(() => { if (quadros.goto) untrack(() => go('quadros')); });
  // "estudar flashcards" da paleta ou da tela Hoje
  $effect(() => { if (flashcards.goto) untrack(() => go('flashcards')); });
  // links e importações pedem para trocar de tela
  $effect(() => { if (files.goto) view = files.goto.view; });
  // clicar num aviso de lembrete abre a tela de lembretes
  $effect(() => { if (reminders.openRequests) view = 'lembretes'; });
  // ao acordar pelo segredo ou pelo ateliê experimental, ela passa a ver cada tela
  $effect(() => { if (engine.ready && anima.acordada) untrack(() => anima.start()); });
  $effect(() => {
    const v = view;
    if (!anima.acordada) return;
    const label = railItems.find((m) => m.id === v)?.label ?? v;
    untrack(() => anima.viu(v.startsWith('plugin:') ? 'plugins' : v, label));
  });
  // aviso de água/pausa tocado, ou o cartão de saúde do Hoje
  $effect(() => { if (saude.openRequests) untrack(() => go('saude')); });
  // cartões do Hoje e comandos da paleta
  $effect(() => { if (alimentacao.openRequests) untrack(() => go('alimentacao')); });
  $effect(() => { if (exercicios.openRequests) untrack(() => go('exercicios')); });

  function placeMark() {
    const b = railBtns[view];
    mark = b ? { x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight } : null;
  }
  $effect(() => {
    view;
    placeMark();
    // no celular a barra rola de lado: traz o módulo aberto para a vista
    const b = railBtns[view];
    if (b && railList && railList.scrollHeight > railList.clientHeight + 1) {
      // no computador, em janela baixa, a lista rola na vertical
      const top = b.offsetTop - (railList.clientHeight - b.offsetHeight) / 2;
      railList.scrollTo({ top, behavior: 'smooth' });
    } else if (b && railList && railList.scrollWidth > railList.clientWidth) {
      const left = b.offsetLeft - (railList.clientWidth - b.offsetWidth) / 2;
      railList.scrollTo({ left, behavior: 'smooth' });
    }
  });
  /** a barra de módulos tem mais coisa para os lados (sombras nas pontas) */
  let railMore = $state({ left: false, right: false });
  function railEdges() {
    const el = railList;
    if (!el) return;
    railMore = { left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 };
  }
  $effect(() => {
    if (!railList) return;
    railEdges();
    const ro = new ResizeObserver(railEdges);
    ro.observe(railList);
    return () => ro.disconnect();
  });
  $effect(() => {
    if (!railList) return;
    const ro = new ResizeObserver(placeMark);
    ro.observe(railList);
    return () => ro.disconnect();
  });

  function go(id: View) {
    if (id !== view) sound.play('tick');
    view = id;
    if (view === 'ia') aiOpened = true;
    if (id.startsWith('plugin:') && !plugins.opened[id.slice(7)]) plugins.opened = { ...plugins.opened, [id.slice(7)]: true };
  }

  /** tela estreita: a lista de notas vira gaveta */
  const narrow = () => matchMedia('(max-width: 720px)').matches;
  function toggleDrawer(open = !drawer) {
    if (open === drawer) return;
    drawer = open;
    sound.play(drawer ? 'open' : 'close');
  }
  // o voltar do celular fecha a gaveta e os painéis, em vez de sair do app
  $effect(() => { if (drawer && narrow()) return back.layer(() => { drawer = false; sound.play('close'); }); });
  $effect(() => { if (settings) return back.layer(() => { settings = false; sound.play('close'); }); });
  $effect(() => { if (drivePanel) return back.layer(() => { drivePanel = false; sound.play('close'); }); });

  /** arrastar a gaveta para a esquerda fecha (no celular) */
  let swipe: { x: number; y: number; dx: number } | null = null;
  let drag = $state(0);
  // eventos de toque (e não de ponteiro): a lista rola sozinha e o navegador cancelaria o ponteiro
  function swipeStart(e: TouchEvent) {
    const t = e.touches[0];
    if (!drawer || !t || e.touches.length > 1) return;
    swipe = { x: t.clientX, y: t.clientY, dx: 0 };
  }
  function swipeMove(e: TouchEvent) {
    const t = e.touches[0];
    if (!swipe || !t) return;
    const dx = t.clientX - swipe.x;
    const dy = t.clientY - swipe.y;
    // rolagem vertical da lista: não é arrasto
    if (!drag && Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 6) {
      swipe = null;
      return;
    }
    swipe.dx = Math.min(0, dx);
    drag = swipe.dx;
  }
  function swipeEnd() {
    if (!swipe) return;
    const dx = swipe.dx;
    swipe = null;
    drag = 0;
    if (dx < -70) toggleDrawer(false);
  }

  let treeFilter = $state('');
  const favs = $derived(notes.favorites.filter((p) => engine.notes.includes(p)));
  // clique numa #tag (no texto ou nas conexões): no celular, abre a gaveta na busca
  $effect(() => { if (notes.search) untrack(() => { drawer = true; }); });
  let newMenu = $state<HTMLElement | null>(null);
  function openNote(p: string) {
    if (p !== engine.active) sound.play('tick');
    engine.open(p);
    drawer = false;
    view = 'notas';
  }
  function pageFrom(t: (typeof bases.templates)[number] | null) {
    newMenu = null;
    openNote(bases.newPage(null, t));
  }

  function newNote() {
    feel.local(() => engine.newNote());
    sound.play('create');
  }

  async function syncByHand() {
    sound.play('tick');
    feel.turn();
    await engine.syncNow();
  }

  function toggleSettings() {
    settings = !settings;
    sound.play(settings ? 'open' : 'close');
    if (settings) drivePanel = false;
  }

  function toggleDrive() {
    drivePanel = !drivePanel;
    sound.play(drivePanel ? 'open' : 'close');
    if (drivePanel) settings = false;
  }

  onMount(() => {
    feel.start();
    engine.start().catch((e) => (error = String(e)));
    void updater.start();
    const unregister = registerAppCommands({
      go: (v) => go(v as View),
      newNote,
      sync: () => void syncByHand(),
      settings: (tab = 'aparencia') => {
        if (settings && settingsTab === tab) toggleSettings();
        else {
          settingsTab = tab;
          if (!settings) toggleSettings();
        }
      },
      focusMode: () => {
        focus = !focus;
        sound.play(focus ? 'open' : 'close');
        if (focus && anima.acordada) anima.focou();
        if (focus) files.say('Modo foco. Esc ou Ctrl+Shift+Enter traz as barras de volta.');
      },
    });
    // os atalhos globais são os da tela Atalhos (cada um pode ser trocado);
    // Ctrl+K com texto selecionado no editor vira link, porque o editor trata antes
    const onKey = (e: KeyboardEvent) => {
      if (commands.handle(e)) return;
      if (e.key === 'Escape' && drivePanel) { drivePanel = false; sound.play('close'); }
      else if (e.key === 'Escape' && drawer && narrow() && !e.defaultPrevented) toggleDrawer(false);
      else if (e.key === 'Escape' && focus && !e.defaultPrevented) focus = false;
    };
    addEventListener('keydown', onKey);
    return () => {
      removeEventListener('keydown', onKey);
      unregister();
    };
  });

  const hhmm = (d: Date) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
</script>

<div class="shell" class:focus bind:this={host}>
  <Veins {host} orb={orbWrap} targets={{ notes: notesEl, editor: editorEl, status: statusEl }} avoid={[railList]}
    flowing={engine.busy} pulses={engine.pulses} />

  <nav class="rail">
    <div bind:this={orbWrap} class="orb-wrap" class:hide={splash} class:possuido={anima.acordada}>
      <Orb load={feel.load} kick={feel.kick} flash={feel.flash} onclick={syncByHand} />
    </div>
    <button class="menu" onclick={() => toggleDrawer()} aria-label={drawer ? 'Fechar notas' : 'Abrir notas'} aria-expanded={drawer}>☰</button>
    <ul bind:this={railList} class:more-l={railMore.left} class:more-r={railMore.right} onscroll={railEdges}>
      {#if mark}
        <span class="mark" aria-hidden="true" style:transform="translate({mark.x}px, {mark.y}px)"
          style:width="{mark.w}px" style:height="{mark.h}px"></span>
      {/if}
      {#each railItems as m (m.id)}
        {@const badge = badgeOf(m.id)}
        <li><button bind:this={railBtns[m.id]} class:on={m.id === view} class:plugin={m.id.startsWith('plugin:')} disabled={!m.ready} title={m.ready ? m.label : `${m.label}: em breve`}
          onclick={() => go(m.id as View)}>{m.label}{#if badge}{#key badge}<i class="badge" in:pop={{ from: .5 }}>{badge > 99 ? '99+' : badge}</i>{/key}{/if}</button></li>
      {/each}
    </ul>
    <button class="gear" class:on={settings} onclick={toggleSettings} title="Aparência e sons (Ctrl+,)" aria-label="Aparência e sons">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" /></svg>
    </button>
  </nav>

  {#if drawer}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="side-scrim" onclick={() => toggleDrawer(false)} transition:vanish={{ duration: 180 }}></div>
  {/if}
  <aside class="side" class:open={drawer} class:dragging={drag !== 0} bind:this={notesEl}
    style:transform={drag ? `translateX(${drag}px)` : null}
    ontouchstart={swipeStart} ontouchmove={swipeMove} ontouchend={swipeEnd} ontouchcancel={swipeEnd}>
    <header>
      <h2>Notas <span>{engine.notes.length}</span></h2>
      <span class="hb">
        <button class="new" onclick={() => { newNote(); toggleDrawer(false); }} title="Nova nota (Ctrl+N)" aria-label="Nova nota">+</button>
        <button class="new more" onclick={(e) => (newMenu = newMenu ? null : e.currentTarget as HTMLElement)} title="Nova a partir de modelo" aria-label="Mais opções de criação">▾</button>
      </span>
    </header>
    <div class="stabs" role="tablist">
      <button role="tab" class:on={notes.sidebar === 'paginas'} onclick={() => (notes.sidebar = 'paginas')}>Páginas</button>
      <button role="tab" class:on={notes.sidebar === 'busca'} onclick={() => (notes.sidebar = 'busca')} title="Buscar no cofre (Ctrl+Shift+F)">Busca</button>
      <button role="tab" class:on={notes.sidebar === 'tags'} onclick={() => (notes.sidebar = 'tags')} title="Tags, links sem nota e notas soltas">Explorar</button>
    </div>
    {#if notes.sidebar === 'busca'}
      <SearchPanel onopen={openNote} />
    {:else if notes.sidebar === 'tags'}
      <ExplorePanel onopen={openNote} />
    {:else}
      <input class="find" placeholder="Filtrar notas" bind:value={treeFilter} aria-label="Filtrar notas" />
      <div class="treewrap">
        {#if favs.length && !treeFilter.trim()}
          <h3 class="fav-h">Favoritas</h3>
          <ul class="favs">
            {#each favs as f (f)}
              <li><button class:on={view === 'notas' && engine.active === f} onclick={() => openNote(f)} title={f}><span>★</span>{f.split('/').pop()!.replace(/\.md$/, '')}</button></li>
            {/each}
          </ul>
          <h3 class="fav-h">Páginas</h3>
        {/if}
        <PageTree notes={engine.notes} active={view === 'notas' ? engine.active : null} filter={treeFilter} onopen={openNote} />
      </div>
    {/if}
  </aside>
  {#if newMenu}
    <Popover anchor={newMenu} onclose={() => (newMenu = null)}>
      <h4>Nova página</h4>
      <button class="db-item" onclick={() => pageFrom(null)}><span class="ic">▫</span>Em branco</button>
      {#each bases.templates.filter((t) => !t.target) as t (t.path ?? t.name)}
        <button class="db-item" onclick={() => pageFrom(t)}><span class="ic">❐</span>{t.name}</button>
      {/each}
      <hr />
      <button class="db-item" onclick={() => { newMenu = null; drawer = false; go('bancos'); }}><span class="ic">▤</span>Banco de dados…</button>
    </Popover>
  {/if}

  <main class="main" bind:this={editorEl}>
    {#if updater.available}
      <div class="update" role="status">
        {#if updater.error}
          <span>{updater.error}</span>
        {:else if updater.progress !== null}
          <span>Baixando a versão {updater.available.version}… {Math.round(updater.progress * 100)}%</span>
        {:else}
          <span>Versão <b>{updater.available.version}</b> disponível</span>
          <button onclick={() => updater.install()}>{updater.android ? 'Baixar e instalar' : 'Atualizar e reiniciar'}</button>
        {/if}
      </div>
    {/if}
    {#if aiOpened}
      <div class="ai-host" class:hidden={view !== 'ia'}><AiPanel /></div>
    {/if}
    {#each plugins.mounted as p (p.manifest.id)}
      <!-- janelas de plugins ficam vivas escondidas, para avisar e buscar em segundo plano -->
      <div class="plugin-host" class:hidden={pluginView !== p.manifest.id}><PluginFrame entry={p} visible={pluginView === p.manifest.id} /></div>
    {/each}
    {#key view}
      <div class="view" class:empty={view === 'ia' || !!pluginView} in:rise={{ y: 10 }}>
        {#if view === 'ia' || pluginView}
          <!-- o painel de IA ou a janela do plugin ocupa a área -->
        {:else if view === 'plugins' && engine.ready}
          <PluginsView />
        {:else if view === 'lembretes' && engine.ready}
          <RemindersPanel onopen={(p) => { engine.open(p); go('notas'); }} />
        {:else if view === 'planilhas' && engine.ready}
          <SheetsView />
        {:else if view === 'calculo' && engine.ready}
          <!-- o cálculo (mathjs, KaTeX) carrega só quando a aba abre -->
          {#await import('./lib/calc/CalcTab.svelte') then m}
            <m.default onOpenNote={(p: string) => { engine.open(p); go('notas'); }} />
          {/await}
        {:else if view === 'saude' && engine.ready}
          <SaudeView onOpenNote={openNote} />
        {:else if view === 'alimentacao' && engine.ready}
          <AlimentacaoView onOpenNote={openNote} />
        {:else if view === 'exercicios' && engine.ready}
          <ExerciciosView />
        {:else if view === 'flashcards' && engine.ready}
          <FlashcardsView onOpenNote={openNote} />
        {:else if view === 'agenda' && engine.ready}
          <AgendaView onOpenNote={openNote} />
        {:else if view === 'hoje' && engine.ready}
          <HojeView onOpenNote={openNote} />
        {:else if view === 'bancos' && engine.ready}
          <DatabasesView onOpenNote={openNote} />
        {:else if view === 'grafo' && engine.ready}
          {#await import('./lib/grafo/GraphView.svelte') then m}
            <m.default onOpenNote={(p: string) => { engine.open(p); go('notas'); }} />
          {/await}
        {:else if view === 'slides' && engine.ready}
          <SlidesView />
        {:else if view === 'biblioteca' && engine.ready}
          <LibraryView />
        {:else if view === 'arquivos' && engine.ready}
          <FilesView />
        {:else if view === 'luta' && engine.ready}
          <LutaView onOpenNote={(p) => { engine.open(p); go('notas'); }} />
        {:else if view === 'mundos' && engine.ready}
          <MundoView onOpenNote={(p) => { engine.open(p); go('notas'); }} />
        {:else if view === 'mesa' && engine.ready}
          <MesaView onOpenNote={(p) => { engine.open(p); go('notas'); }} />
        {:else if view === 'sorte' && engine.ready}
          <SorteView onOpenNote={openNote} onDice={() => mesa.open('dados')} />
        {:else if view === 'quadros' && engine.ready}
          <Quadro onOpenNote={(p) => { engine.open(p); go('notas'); }} />
        {:else if error}
          <p class="err">Não consegui abrir o cofre: {error}</p>
        {:else if !engine.ready}
          <p class="loading">Abrindo o cofre…</p>
        {:else if engine.active}
          {#key engine.active}
            <div class="note" in:rise={{ y: 4, duration: 200 }}>
              <NotePage path={engine.active} />
            </div>
          {/key}
        {:else}
          <p class="loading">Nenhuma nota aberta.</p>
        {/if}
      </div>
    {/key}
  </main>

  {#if notes.palette}
    {#key notes.palette.seq}
      <Palette go={(v) => go(v as View)} onclose={() => (notes.palette = null)} />
    {/key}
  {/if}

  {#if files.clipDialog}
    <WebClipDialog onclose={() => (files.clipDialog = false)} />
  {/if}

  {#if files.notice || files.busy}
    <div class="toast" class:error={files.notice?.error} role="status" aria-live="polite">
      {#if files.notice}
        <span>{files.notice.text}</span>
        {#if files.notice.path}
          {@const p = files.notice.path}
          <button onclick={() => { files.openPath(p); files.notice = null; }}>Abrir</button>
        {/if}
        {#if files.notice.action}
          <button onclick={() => { const act = files.notice?.action; files.notice = null; act?.run(); }}>{files.notice.action.label}</button>
        {/if}
        <button class="x" aria-label="Fechar" onclick={() => (files.notice = null)}>×</button>
      {:else}
        <i></i><span>{files.busy}</span>
      {/if}
    </div>
  {/if}

  <footer class="status" bind:this={statusEl}>
    <span class="dot" class:busy={engine.busy}></span>
    {#if engine.busy}
      {Object.values(engine.running).join(' · ')}…
    {:else if engine.lastSync}
      Sincronizado às {hhmm(engine.lastSync)}
    {:else}
      Aguardando
    {/if}
    <span class="sep">·</span>
    <button class="drive" class:on={engine.driveOn} class:warn={!!engine.driveError} onclick={toggleDrive}>
      {engine.driveOn ? (engine.driveError ? 'Drive: sem conexão' : 'Drive conectado') : 'Conectar Google Drive'}
    </button>
    <span class="extra"><span class="sep">·</span> {engine.vault?.deviceId ?? ''}</span>
    <span class="extra loc"><span class="sep">·</span> {engine.location}</span>
  </footer>

  {#if drivePanel || settings}
    <!-- clique fora dos painéis flutuantes fecha -->
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="veil" onclick={() => (drivePanel ? toggleDrive() : toggleSettings())}></div>
  {/if}
  {#if drivePanel}<DrivePanel onclose={toggleDrive} />{/if}
  {#if settings}<SettingsPanel bind:tab={settingsTab} onclose={toggleSettings} />{/if}
</div>

{#if bases.peek}
  {#key bases.peek}<PagePeek path={bases.peek} onOpenNote={openNote} />{/key}
{/if}

{#if slides.presenting}
  <Presenter path={slides.presenting.path} start={slides.presenting.index} />
{/if}

{#if ask.current}
  {#key ask.current}<AskDialog req={ask.current} />{/key}
{/if}

{#if anima.acordada && engine.ready && !splash && !slides.presenting}<Anima />{/if}
{#if anima.atelie}<AtelieAnima onclose={() => anima.atelie = false} />{/if}
{#if dona.sessao}<Tributo />{/if}

<RulesDrawer />

{#if splash}
  <Splash ready={engine.ready} {error} target={orbWrap} ondone={() => (splash = false)} />
{/if}

<style>
  .shell { position: relative; height: 100%; display: grid; overflow: hidden;
    /* edge-to-edge (Android 15+): nada fica sob a barra de status/navegação */
    padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
    grid-template: "rail side main" 1fr "rail side status" auto / 76px 260px 1fr; }
  .rail, .side, .main, .status { position: relative; }
  .shell.focus { grid-template: "main" 1fr "status" auto / 1fr; }
  .shell.focus > .rail, .shell.focus > .side { display: none; }

  .rail { grid-area: rail; display: flex; flex-direction: column; align-items: center; gap: 18px; padding: 16px 0;
    border-right: 1px solid var(--line); }
  /* em janela baixa a lista rola e a engrenagem continua à vista */
  .rail ul { position: relative; list-style: none; margin: 0; padding: 6px 0 0; display: grid; gap: 4px; flex: 0 1 auto; min-height: 0; overflow: hidden auto; scrollbar-width: none; }
  .rail ul::-webkit-scrollbar { display: none; }
  .rail ul button { width: 64px; border: 0; background: none; padding: 8px 0; border-radius: 10px;
    font: 500 10.5px/1 var(--f-display); letter-spacing: .1em; text-transform: uppercase; color: var(--muted);
    transition: color var(--dur) var(--ease), transform var(--dur) var(--spring); }
  .rail ul button:hover:not(:disabled) { color: var(--ink); }
  .rail ul button:active:not(:disabled) { transform: scale(.94); }
  .rail ul button.on { color: var(--ember); }
  .mark { position: absolute; left: 0; top: 0; border-radius: 10px; pointer-events: none;
    background: color-mix(in srgb, var(--ember) 11%, transparent); box-shadow: inset 2px 0 0 var(--ember), 0 0 18px -8px var(--ember-glow);
    transition: transform var(--dur-slow) var(--spring), width var(--dur-slow) var(--spring), height var(--dur-slow) var(--spring); }
  .orb-wrap.hide { visibility: hidden; }
  /* com a Ânima acordada, o símbolo ganha um halo rosado: ela mora ali */
  .orb-wrap.possuido { filter: drop-shadow(0 0 7px color-mix(in srgb, #ff6fa8 55%, transparent)); }
  .gear { flex: none; margin-top: auto; width: 34px; height: 34px; display: grid; place-items: center; border: 0; border-radius: 10px;
    background: none; color: var(--muted); transition: color var(--dur), background var(--dur), transform var(--dur-slow) var(--spring); }
  .gear svg { width: 19px; height: 19px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; }
  .gear:hover { color: var(--ink); background: var(--surface-2); }
  .gear.on { color: var(--ember); transform: rotate(60deg); }
  .rail ul button:disabled { opacity: .35; cursor: default; }
  .rail ul button { position: relative; width: 70px; letter-spacing: .05em; }
  .badge { position: absolute; top: -6px; right: 0; min-width: 15px; height: 15px; padding: 0 4px; border-radius: 8px; background: var(--ember);
    color: var(--on-ember); font: 600 9.5px/15px var(--f-mono); font-style: normal; letter-spacing: 0; box-shadow: 0 0 10px -2px var(--ember-glow); }
  .menu { display: none; border: 0; background: none; font-size: 20px; color: var(--muted); }
  .side-scrim { display: none; }
  .veil { position: absolute; inset: 0; z-index: 9; }

  .side { grid-area: side; display: flex; flex-direction: column; min-height: 0; background: var(--surface);
    border-right: 1px solid var(--line); }
  .side header { display: flex; align-items: center; justify-content: space-between; padding: 18px 16px 10px; }
  .side h2 { margin: 0; font: 600 11.5px/1 var(--f-display); letter-spacing: .16em; text-transform: uppercase; color: var(--muted); }
  .side h2 span { color: var(--ember); font-family: var(--f-mono); letter-spacing: 0; margin-left: 6px; }
  .new { width: 28px; height: 28px; border-radius: 8px; border: 1px solid var(--line); background: var(--surface-2); font-size: 18px; line-height: 1; }
  .new { transition: border-color var(--dur), color var(--dur), transform var(--dur) var(--spring); }
  .new:hover { border-color: var(--ember); color: var(--ember); transform: rotate(90deg); }
  .hb { display: flex; gap: 4px; }
  .new.more { font-size: 11px; width: 22px; }
  .new.more:hover { transform: none; }
  .find { margin: 0 12px 8px; background: var(--void); border: 1px solid var(--line); border-radius: 8px; color: var(--ink); padding: 6px 9px; font: 12.5px var(--f-body); outline: none; }
  .find:focus { border-color: var(--ember); }
  .treewrap { flex: 1; min-height: 0; overflow-y: auto; padding: 0 8px 16px; }
  .stabs { display: flex; gap: 2px; margin: 0 12px 8px; padding: 2px; border-radius: 9px; background: var(--void); border: 1px solid var(--line); }
  .stabs button { flex: 1; border: 0; background: none; border-radius: 7px; padding: 4px 0; color: var(--muted); font: 600 10.5px var(--f-display); letter-spacing: .08em; text-transform: uppercase; }
  .stabs button.on { background: var(--surface-2); color: var(--ink); }
  .stabs button:hover:not(.on) { color: var(--ink); }
  .fav-h { margin: 6px 8px 4px; font: 600 10px var(--f-display); letter-spacing: .14em; text-transform: uppercase; color: var(--muted); }
  .favs { list-style: none; margin: 0 0 8px; padding: 0; }
  .favs button { display: flex; align-items: center; gap: 8px; width: 100%; border: 0; background: none; border-radius: 8px; padding: 5px 8px; text-align: left; color: var(--ink); font: 500 13.5px var(--f-body); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .favs button span { color: var(--ember); font-size: 11px; }
  .favs button:hover, .favs button.on { background: var(--surface-2); }

  .main { grid-area: main; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
  .main :global(.editor) { flex: 1; }
  .view { flex: 1; min-height: 0; display: flex; flex-direction: column; }
  .view.empty { display: none; }
  .note { flex: 1; min-height: 0; display: flex; flex-direction: column; }
  .ai-host:not(.hidden) { animation: view-in var(--dur) var(--ease); }
  @keyframes view-in { from { opacity: 0; transform: translateY(10px); } }
  .update { display: flex; align-items: center; gap: 12px; justify-content: space-between; margin: 12px 24px 0;
    padding: 10px 14px; border: 1px solid var(--ember); border-radius: 12px; background: color-mix(in srgb, var(--ember) 8%, var(--surface));
    box-shadow: 0 0 24px -12px var(--ember); }
  .update b { color: var(--ember-soft); }
  .update button { border: 0; border-radius: 9px; padding: 6px 12px; background: var(--ember); color: var(--on-ember); font-weight: 600; }
  .ai-host { flex: 1; min-height: 0; }
  .ai-host.hidden { display: none; }
  .plugin-host { flex: 1; min-height: 0; animation: view-in var(--dur) var(--ease); }
  .plugin-host.hidden { display: none; }
  .loading, .err { margin: auto; color: var(--muted); }
  .err { color: var(--crit); }

  .status { grid-area: status; display: flex; align-items: center; gap: 8px; padding: 6px 16px; border-top: 1px solid var(--line);
    font: 11px var(--f-mono); color: var(--muted); white-space: nowrap; overflow: hidden; }
  .loc { overflow: hidden; text-overflow: ellipsis; }
  .drive { border: 0; background: none; padding: 0; font: inherit; color: var(--ember-soft); text-decoration: underline dotted; }
  .drive.on { color: var(--ok); text-decoration: none; }
  .drive.warn { color: var(--crit); }
  .sep { opacity: .5; }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--ok); flex: none; }
  .dot.busy { background: var(--ember); animation: beat 1s var(--ease) infinite; }
  @keyframes beat { 50% { box-shadow: 0 0 0 4px color-mix(in srgb, var(--ember) 18%, transparent); } }

  @media (max-width: 720px) {
    .shell { grid-template: "rail" auto "main" 1fr "status" auto / 1fr; }
    .rail { flex-direction: row; padding: 10px 16px; border-right: 0; border-bottom: 1px solid var(--line); }
    .rail { min-width: 0; }
    .rail ul { display: flex; margin-left: auto; min-width: 0; overflow-x: auto; scrollbar-width: none; padding-top: 6px;
      overscroll-behavior-x: contain; --fl: 0px; --fr: 0px;
      mask-image: linear-gradient(to right, transparent, #000 var(--fl), #000 calc(100% - var(--fr)), transparent);
      -webkit-mask-image: linear-gradient(to right, transparent, #000 var(--fl), #000 calc(100% - var(--fr)), transparent); }
    .rail ul::-webkit-scrollbar { display: none; }
    .rail ul.more-l { --fl: 22px; }
    .rail ul.more-r { --fr: 28px; }
    .rail ul button { width: auto; padding: 10px 9px; white-space: nowrap; }
    .rail { gap: 10px; }
    .menu { display: grid; place-items: center; width: 40px; height: 40px; flex: none; border-radius: 10px; }
    .menu:active { background: var(--surface-2); }
    .side-scrim { display: block; position: absolute; inset: 0; z-index: 4; background: var(--scrim); backdrop-filter: blur(1px); }
    .veil { background: color-mix(in srgb, var(--scrim) 60%, transparent); }
    .gear { margin: 0; flex: none; }
    .mark { box-shadow: inset 0 -2px 0 var(--ember); }
    .side { position: absolute; z-index: 5; top: 0; bottom: 0; left: 0; width: min(300px, 85vw);
      transform: translateX(-100%); transition: transform var(--dur-slow) var(--ease); box-shadow: 0 0 40px var(--shadow); }
    .side.open { transform: none; }
    .side.dragging { transition: none; }
    .side { padding-top: env(safe-area-inset-top); }
    :global(html.is-android) .side { padding-top: max(env(safe-area-inset-top), 30px); }
    .status { padding-bottom: 6px; }
    .status .extra { display: none; }
  }
  .toast { position: fixed; z-index: 70; left: 50%; bottom: calc(44px + env(safe-area-inset-bottom)); transform: translateX(-50%); max-width: min(560px, calc(100vw - 32px));
    display: flex; align-items: center; gap: 10px; padding: 8px 10px 8px 14px; border-radius: 12px; font-size: 13px;
    background: var(--surface); border: 1px solid var(--line); box-shadow: 0 18px 40px -16px #000, 0 0 0 1px var(--ember-glow); animation: toast .2s ease-out; }
  .toast.error { border-color: color-mix(in srgb, #e5484d 60%, var(--line)); }
  .toast span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  @media (max-width: 720px) { .toast { width: calc(100vw - 24px); max-width: none; } }
  .toast button { border: 1px solid var(--line); background: var(--surface-2); color: var(--ember); border-radius: 8px; padding: 3px 10px; font-size: 12px; white-space: nowrap; }
  .toast button.x { border: none; background: none; color: var(--muted); font-size: 16px; padding: 0 4px; }
  .toast i { width: 8px; height: 8px; border-radius: 50%; background: var(--ember); animation: pulse 1s ease-in-out infinite; flex: none; }
  @keyframes toast { from { opacity: 0; transform: translate(-50%, 8px); } }
  @keyframes pulse { 50% { opacity: .3; } }
</style>
