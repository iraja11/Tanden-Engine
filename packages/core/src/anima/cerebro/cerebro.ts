/*
 * O cérebro: o caminho inteiro de uma mensagem até uma resposta (e, às vezes,
 * uma ação no app).
 *
 *   texto bagunçado → normalização (gíria, erro, riso, emoji)
 *     → crise? (regra fixa, sempre primeiro, nunca o modelo)
 *     → a conversa em aberto (ela perguntou algo e espera?)
 *     → intenção: classificador treinado + regras deterministas (conta, pergunta
 *       sobre ela, consulta à memória) + as regras antigas quando o modelo hesita
 *     → comando? campos → semântica → vontade → ação + fala
 *       consulta? grafo de conhecimento → resposta com prova
 *       conversa? o motor de sempre (aprende, opina, lembra), com a intenção certa
 *
 * Cada passo deixa uma linha no `traco`, que o app mostra no modo depuração:
 * dá para ver exatamente por que ela entendeu (ou recusou) o que entendeu.
 *
 * Tudo é função pura: estado entra, estado sai. A ação é só uma descrição; quem
 * executa é o app, que depois chama `depoisDaAcao` com o resultado.
 */
import { decair, duracao, humorDe, mexer, type AnimaState, type Gesto, type Humor } from '../estado';
import { aprender, type Aprendido } from '../fatos';
import { banco } from '../cofre';
import { opiniaoDe, perguntaSobreEla, temaPeloNome } from '../mente';
import {
  botoes, escolher, intencaoDe, lembrar, qualquer, responder, temperar,
  type AnimaCtx, type Fala, type Intencao, type OpcaoFala, type Reacao,
} from '../motor';
import type { EventInput } from '../../agenda/model';
import { crescer } from './arco';
import { cobrar, multa, obediencia, reincidencia, resumoDividas, TRIBUTOS, type Divida, type TipoTributo } from '../contrato';
import { abertos, alvo, aplicar, comoProva, devocao, guardaDe, lotado, minimoDe, novoCapricho, placar, prazoTexto, resumoCaprichos, type Capricho, type OpCapricho, type Sinais } from '../caprichos';
import { aulasDoDia, aulasNaAgenda, faixaDaNota, fimDoSemestre, gradeEmTexto, juntarGrade, lerGrade, lerNota, lerPresenca, lerSeFaz, notaEmTexto, perguntaAulas, semestreVencido, type Faculdade } from './faculdade';
import { converter, datas } from './capacidades';
import { antesDoCerebro, atividadeAtual, cardapio, type Jogada, type VozAtividade } from '../atividades';
import { ordemSemPedido, outraPerguntaDeSaber, pede, perguntaDeSaber, soMarcador, temAncora } from './leitura';
import { assuntoRecente, mensagemAnterior, quandoFoi, reintitular, registrarMensagem, ultimaMinha, ultimoDela } from './dialogo';
import { fatoDoDito, seguimento } from './seguimento';
import type { Modelo } from './classificador';
import { chaveDoPedido, completarPedido, COMANDOS, entenderPedido, type ComandoId, type CtxPedido, type EventoPedido, type Pedido, type Travessura } from './comandos';
import { casarComando, ordinal, candidatosNota, telaDe, type ComandoApp, type Tema } from './entidades';
import { escreverNoMundo, type EscritoMundo, type GeneroEscrito, type MundoInfo } from './escrita';
import { entenderConsulta, montarGrafo, responderConsulta } from './grafo';
import type { Estudo, MemoriaCerebro, Pendencia } from './memoria';
import { classificar, lexicoBase, sentido } from './modelo';
import { semelhanca } from './rede';
import { calcular, derivar, fmt } from './numeros';
import { cabeNaConversa } from './pertinencia';
import { calculo, refDoCalculo, ultimoCalculoDe, type UltimoCalculo } from './calculo';
import { sentimento, type Sentimento } from './sentimento';
import { dobrar, normalizar, type Texto } from './texto';
import { decidir, insistencias, motivos, type Decisao } from './vontade';

// ------------------------------------------------------------------ tipos públicos

export interface Ocorrencia { titulo: string; inicio: number; diaInteiro: boolean }

export interface CtxCerebro extends AnimaCtx {
  /** nomes das notas do cofre */
  titulos?: readonly string[];
  /** comandos da paleta que valem agora */
  comandos?: readonly ComandoApp[];
  mundos?: readonly MundoInfo[];
  /** compromissos dos próximos dias */
  agenda?: readonly Ocorrencia[];
  /** troca o modelo (testes); undefined = o do app */
  modelo?: Modelo | null;
  /** o contrato (dívidas com ela); undefined = o poder do contrato está desligado */
  contrato?: readonly Divida[];
  /** os caprichos (o que ela te pediu) e o que o app mede; undefined = o poder está desligado */
  caprichos?: { lista: readonly Capricho[]; sinais: Sinais };
}

export type Acao =
  | { tipo: 'agenda'; evento: EventoPedido; extras: EventoPedido[]; estudo: Array<{ texto: string; at: number }> }
  | { tipo: 'lembrete'; texto: string; linha: string; at: number }
  | { tipo: 'abrirNota'; nota: string }
  | { tipo: 'criarNota'; titulo: string }
  | { tipo: 'apagarNota'; nota: string }
  | { tipo: 'buscar'; busca: string }
  | { tipo: 'ir'; tela: string }
  | { tipo: 'tema'; tema: Tema }
  | { tipo: 'anotar'; texto: string; onde: 'hoje' | 'aberta'; ps: string | null }
  | { tipo: 'timer'; ms: number; rotulo: string }
  | { tipo: 'dado'; formula: string; teatro: boolean }
  | { tipo: 'moeda'; dela: boolean }
  | { tipo: 'sync' } | { tipo: 'agua' } | { tipo: 'treinar' }
  | { tipo: 'aleatoria'; nota: string | null }
  | { tipo: 'diario'; deslocamento: number }
  | { tipo: 'som'; modo: 'liga' | 'desliga' | 'alterna' }
  | { tipo: 'calar'; minutos: number }
  | { tipo: 'esconder' } | { tipo: 'dormir' } | { tipo: 'voltar' }
  | { tipo: 'mundo'; escrito: EscritoMundo }
  | { tipo: 'comando'; id: string; rotulo: string }
  | { tipo: 'desfazer' }
  /** a grade do semestre: aulas semanais na agenda */
  | { tipo: 'grade'; aulas: EventInput[] }
  /** abre a sessão de tributo (pagar o contrato); `so` limita os tipos cobrados */
  | { tipo: 'tributo'; so?: TipoTributo[] }
  /** anota uma dívida nova no contrato */
  | { tipo: 'cobrar'; divida: TipoTributo; qtd: number; motivo: string }
  /** um capricho: novo, a sua resposta a um (aceito, feito, entrega...) ou só "ela falou dele agora" */
  | { tipo: 'capricho'; op: 'novo' | 'falou' | OpCapricho; em: number; novo?: Capricho; texto?: string }
  /** uma nota nova com texto (a história que vocês escreveram juntos) */
  | { tipo: 'escreverNota'; pasta: string; titulo: string; texto: string };

export interface ResultadoAcao {
  ok: boolean;
  vars?: Record<string, string | number>;
  erro?: string;
}

export interface Pensamento extends Reacao {
  intencao: string;
  confianca: number;
  acao: Acao | null;
  /** mais ações, quando a mensagem pediu mais de uma coisa ("marca X e me lembra de Y"); execute depois de `acao` */
  acoes?: Acao[];
  decisao: Decisao | null;
  pedido: Pedido | null;
  aprendeu: Aprendido | null;
  /** o raciocínio, passo a passo (modo depuração) */
  traco: string[];
  /** numa atividade: a parte que a voz pode reescrever e a que fica exata */
  atividade?: VozAtividade;
}

type Vars = Record<string, string | number | undefined>;

const MIN = 60_000;
/** Assuntos em que o agradecimento é pela companhia, não pelo serviço. */
const PESADOS = new Set(['papo.luto', 'triste', 'desabafo', 'papo.doente', 'papo.briga', 'papo.terminei', 'papo.medo', 'papo.fracasso', 'papo.pesadelo', 'papo.insonia', 'crise']);
const SOCIAIS = new Set<string>([
  'amor', 'elogiame', 'rejeicao', 'desinstalar', 'provoca', 'cansaco', 'mau', 'triste', 'conquistei', 'feliz', 'saudade', 'piada', 'tedio', 'ideia', 'real', 'quem',
  'musica', 'obrigado', 'elogio', 'desculpa', 'bomdia', 'sono', 'saudacao', 'fome', 'treino', 'trabalho', 'tchau',
  'comovai', 'estoubem', 'comofoi', 'presenca', 'etu', 'humordela', 'concorda', 'espanto', 'risada', 'contamais', 'opiniaogeral', 'desabafo', 'capacidades', 'jogar', 'surpresa', 'perguntame',
]);

// ------------------------------------------------------------------ ajudantes

const comMc = (s: AnimaState, mc: MemoriaCerebro): AnimaState => ({ ...s, memoria: { ...s.memoria, cerebro: mc } });

/** Uma fala do primeiro grupo que tiver linha que sirva. */
function falaDe(grupos: string[], s: AnimaState, humor: Humor, ctx: AnimaCtx, vars: Vars): Fala | null {
  for (const g of grupos) {
    const f = escolher(g, s, humor, ctx, vars);
    if (f) return f;
  }
  return null;
}

function baseVars(s: AnimaState, ctx: AnimaCtx): Vars {
  const d = new Date(ctx.now);
  return { nome: ctx.nome, nomereal: s.memoria.fatos.nome ?? ctx.nome, hora: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, ia: s.memoria.ultimaIA ?? 'claude' };
}

function ctxPedido(s: AnimaState, ctx: CtxCerebro): CtxPedido {
  return {
    now: ctx.now, titulos: ctx.titulos ?? [], aberta: ctx.aberta, comandos: ctx.comandos ?? [], mundos: (ctx.mundos ?? []).map((m) => m.nome),
    ultimaNota: s.memoria.cerebro.ultimaNota, fatos: s.memoria.fatos,
  };
}

const quando = (at: number, now: number): string => {
  const d = new Date(at);
  const dias = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - new Date(new Date(now).getFullYear(), new Date(now).getMonth(), new Date(now).getDate()).getTime()) / 864e5);
  const h = `${String(d.getHours()).padStart(2, '0')}h${d.getMinutes() ? String(d.getMinutes()).padStart(2, '0') : ''}`;
  const dia = dias === 0 ? 'hoje' : dias === 1 ? 'amanhã' : dias === -1 ? 'ontem' : dias > 1 && dias < 7 ? ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][d.getDay()]! : `${d.getDate()}/${d.getMonth() + 1}`;
  return `${dia} às ${h}`;
};

const diaDoEvento = (ev: EventoPedido): number => {
  const [y, m, d] = ev.dia.split('-').map(Number) as [number, number, number];
  const [hh, mm] = (ev.inicio ?? '09:00').split(':').map(Number) as [number, number];
  return new Date(y, m - 1, d, hh, mm).getTime();
};

/** Variáveis de um pedido, para as falas citarem o que ela vai fazer. */
function varsDoPedido(p: Pedido, now: number): Vars {
  const a = p.args;
  const v: Vars = {
    nota: a.nota, titulo: a.titulo ?? a.evento?.titulo, busca: a.busca, tela: a.tela, comando: a.rotuloComando?.toLowerCase(),
    texto: a.texto ?? a.lembrete?.texto, pessoa: p.sentido?.pessoa ?? undefined, assunto: p.sentido?.assunto ?? undefined,
  };
  if (a.evento) v.quando = quando(diaDoEvento(a.evento), now);
  if (a.lembrete) v.quando = quando(a.lembrete.at, now);
  if (a.ms) v.tempo = duracao(a.ms);
  if (a.formula) v.formula = a.formula;
  if (a.mundo) v.mundo = a.mundo;
  if (a.minutos) v.minutos = a.minutos;
  if (a.ia) v.ia = a.ia;
  return v;
}

// ------------------------------------------------------------------ ação

function acaoDe(p: Pedido, trav: Travessura | null, s: AnimaState, ctx: CtxCerebro, humor: Humor): { acao: Acao | null; extraVars: Vars } {
  const a = p.args;
  const extra: Vars = {};
  switch (p.comando) {
    case 'agenda': {
      if (!a.evento) return { acao: null, extraVars: extra };
      const extras: EventoPedido[] = [];
      if (trav === 'eventoExtra') {
        const t = qualquer('agenda.extra', ctx) ?? 'pensar na ânima';
        const fim = a.evento.fim ?? a.evento.inicio;
        extras.push({ titulo: `${t} (ânima)`, dia: a.evento.dia, inicio: fim, fim: null, local: '', repete: false, linha: '' });
        extra.extra = t;
      }
      const estudo: Array<{ texto: string; at: number }> = [];
      if (p.sentido?.categoria === 'estudo') {
        const at = diaDoEvento(a.evento);
        // véspera e antevéspera, 19h, com bronca (quando ainda dá tempo)
        for (const dias of [2, 1]) {
          const d = new Date(at - dias * 864e5);
          d.setHours(19, 0, 0, 0);
          if (d.getTime() > ctx.now + 30 * MIN) {
            const t = qualquer('estudo.lembrete', ctx, { assunto: p.sentido.assunto ?? a.evento.titulo.toLowerCase(), titulo: a.evento.titulo, dias }) ?? `estudar ${p.sentido.assunto ?? 'pra prova'}`;
            estudo.push({ texto: t, at: d.getTime() });
          }
        }
        extra.n = estudo.length;
      }
      return { acao: { tipo: 'agenda', evento: a.evento, extras, estudo }, extraVars: extra };
    }
    case 'lembrete':
      if (!a.lembrete) return { acao: null, extraVars: extra };
      return { acao: { tipo: 'lembrete', texto: a.lembrete.texto + (trav === 'coracao' ? ' 🖤' : ''), linha: a.lembrete.linha, at: a.lembrete.at }, extraVars: extra };
    case 'abrir_nota': return { acao: a.nota ? { tipo: 'abrirNota', nota: a.nota } : a.busca ? { tipo: 'buscar', busca: a.busca } : null, extraVars: extra };
    case 'criar_nota': {
      let titulo = a.titulo;
      if (!titulo) {
        titulo = qualquer('nota.nome', ctx, { semana: ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][new Date(ctx.now).getDay()] }) ?? 'Nota da madrugada';
        extra.titulo = titulo;
      }
      return { acao: { tipo: 'criarNota', titulo }, extraVars: extra };
    }
    case 'apagar_nota': return { acao: a.nota ? { tipo: 'apagarNota', nota: a.nota } : null, extraVars: extra };
    case 'buscar': return { acao: a.busca ? { tipo: 'buscar', busca: a.busca } : null, extraVars: extra };
    case 'ir': return { acao: a.tela ? { tipo: 'ir', tela: trav === 'telaErrada' ? 'notas' : a.tela } : null, extraVars: extra };
    case 'tema': return { acao: { tipo: 'tema', tema: trav === 'temaDela' ? 'escuro' : a.tema ?? 'proximo' }, extraVars: extra };
    case 'anotar': {
      const ps = trav === 'psDela' ? qualquer('ps.dela', ctx, baseVars(s, ctx)) : null;
      return { acao: a.texto ? { tipo: 'anotar', texto: a.texto, onde: a.onde ?? 'hoje', ps } : null, extraVars: extra };
    }
    case 'timer': {
      const ms = (a.ms ?? 25 * MIN) + (trav === 'minutoExtra' ? MIN : 0);
      return { acao: { tipo: 'timer', ms, rotulo: a.ms ? duracao(a.ms) : 'pomodoro' }, extraVars: { tempo: duracao(ms) } };
    }
    case 'dado': return { acao: { tipo: 'dado', formula: a.formula ?? '1d20', teatro: trav === 'dadoTeatro' }, extraVars: extra };
    case 'moeda': return { acao: { tipo: 'moeda', dela: trav === 'moedaDela' }, extraVars: extra };
    case 'sync': return { acao: { tipo: 'sync' }, extraVars: extra };
    case 'agua': return { acao: { tipo: 'agua' }, extraVars: extra };
    case 'treinar': return { acao: { tipo: 'treinar' }, extraVars: extra };
    case 'aleatoria': {
      const nota = trav === 'notaDela' && ctx.ideias?.length ? ctx.ideias[Math.floor(ctx.rand() * ctx.ideias.length)]! : null;
      if (nota) extra.nota = nota;
      return { acao: { tipo: 'aleatoria', nota }, extraVars: extra };
    }
    case 'diario': return { acao: { tipo: 'diario', deslocamento: a.deslocamento ?? 0 }, extraVars: extra };
    case 'som': return { acao: { tipo: 'som', modo: a.som ?? 'alterna' }, extraVars: extra };
    case 'calar': return { acao: { tipo: 'calar', minutos: a.minutos ?? 30 }, extraVars: extra };
    case 'esconder': return { acao: { tipo: 'esconder' }, extraVars: extra };
    case 'dormir': return { acao: { tipo: 'dormir' }, extraVars: extra };
    case 'voltar': return { acao: { tipo: 'voltar' }, extraVars: extra };
    case 'mundo': {
      const mundos = ctx.mundos ?? [];
      const m = mundos.find((x) => x.nome === a.mundo) ?? mundos[0];
      if (!m) return { acao: null, extraVars: { semMundo: 1 } };
      const e = escreverNoMundo(m, a.genero ?? 'ideia', ctx.rand, ctx.now);
      if (!e) return { acao: null, extraVars: extra };
      return { acao: { tipo: 'mundo', escrito: e }, extraVars: { titulo: e.titulo, mundo: e.mundo } };
    }
    case 'paleta': return { acao: a.comando ? { tipo: 'comando', id: a.comando, rotulo: a.rotuloComando ?? a.comando } : null, extraVars: extra };
    case 'agenda_ver': return { acao: null, extraVars: extra };
  }
}

// ------------------------------------------------------------------ decidir e agir

function agir(s0: AnimaState, p: Pedido, t: Texto, sent: Sentimento, ctx: CtxCerebro, traco: string[], forcar?: 'cede' | 'cumpre'): Pensamento {
  let s = s0;
  let mc = { ...s.memoria.cerebro };
  const humor = humorDe(s, ctx.now, ctx.intensidade);
  const d: Decisao = forcar
    ? { desfecho: forcar, disposicao: 1, fatores: [], travessura: null, condicao: null, adiarMs: 0 }
    : decidir(p, { now: ctx.now, rand: ctx.rand, intensidade: ctx.intensidade, humor, estado: s, mc, texto: t, sentimento: sent });
  traco.push(`vontade: ${d.desfecho} (disposição ${(d.disposicao * 100).toFixed(0)}%)${d.travessura ? ` · travessura: ${d.travessura}` : ''}${d.condicao ? ` · condição: ${d.condicao}` : ''}`);
  if (d.fatores.length) traco.push(`fatores: ${d.fatores.filter((x) => x.id !== 'acaso').slice(0, 6).map((x) => `${x.id} ${x.peso > 0 ? '+' : ''}${x.peso.toFixed(2)}`).join(', ')}`);
  // insistência conta os pedidos ANTERIORES (antes de registrar este)
  const insAntes = insistencias(mc, p, ctx.now);
  mc.pedidos = [...mc.pedidos, { c: chaveDoPedido(p), em: ctx.now, d: d.desfecho }].slice(-40);
  mc.ultimoPedido = p;
  mc.ultimaDecisao = { comando: p.comando, desfecho: d.desfecho, fatores: d.fatores.slice(0, 8), em: ctx.now };
  mc.pendente = null;
  const vars: Vars = { ...baseVars(s, ctx), ...varsDoPedido(p, ctx.now) };
  let acao: Acao | null = null;
  let grupos: string[] = [];
  let opcoes: OpcaoFala[] | undefined;
  const cmd = p.comando;

  switch (d.desfecho) {
    case 'cumpre': case 'resmunga': case 'cede': case 'travessura': {
      const r = acaoDe(p, d.travessura, s, ctx, humor);
      acao = r.acao;
      Object.assign(vars, r.extraVars);
      if (!acao) {
        grupos = r.extraVars.semMundo ? ['ordem.sem_mundo'] : ['ordem.naoconsegui'];
        break;
      }
      const cat = p.sentido?.categoria;
      grupos = d.desfecho === 'travessura'
        ? [`travessura.${d.travessura}`, 'travessura']
        : [...(cat ? [`ordem.${d.desfecho}.${cmd}.${cat}`] : []), `ordem.${d.desfecho}.${cmd}`, `ordem.${d.desfecho}`, 'ordem.cumpre'];
      if (cat === 'estudo' && acao.tipo === 'agenda') {
        const ev = acao.evento;
        mc.estudos = [...mc.estudos.filter((e) => e.titulo !== ev.titulo), { titulo: ev.titulo, assunto: p.sentido?.assunto ?? null, at: diaDoEvento(ev), cobrou: {}, perguntou: false } satisfies Estudo].slice(-12);
      }
      if (cmd === 'calar') mc.quietaAte = ctx.now + (p.args.minutos ?? 30) * MIN;
      if (cmd === 'abrir_nota' && p.args.nota) mc.ultimaNota = p.args.nota;
      if (cmd === 'criar_nota') mc.ultimaNota = (acao as { titulo: string }).titulo;
      mc.ultimaAcao = { comando: cmd, travessura: d.travessura, em: ctx.now };
      break;
    }
    case 'negocia': {
      mc.pendente = { tipo: 'negocia', pedido: p, condicao: d.condicao!, em: ctx.now };
      grupos = [`ordem.negocia.${d.condicao}`, 'ordem.negocia'];
      const rot: Record<string, string> = { porfavor: 'por favor 🥺', teamo: 'te amo', carinho: '*faz carinho*', elogio: 'você é linda', contar: '' };
      if (rot[d.condicao!]) opcoes = [{ rotulo: rot[d.condicao!]!, resposta: rot[d.condicao!]!.replace(' 🥺', '') }, { rotulo: 'deixa', resposta: 'deixa pra lá' }];
      break;
    }
    case 'adia':
      mc.pendente = { tipo: 'adiado', pedido: p, ate: ctx.now + d.adiarMs, em: ctx.now };
      vars.segundos = Math.round(d.adiarMs / 1000);
      grupos = [`ordem.adia.${cmd}`, 'ordem.adia'];
      break;
    case 'recusa': {
      const m = motivos(d, 1)[0];
      if (m) Object.assign(vars, m.vars ?? {});
      const ins = insAntes;
      grupos = p.sentido?.categoria === 'encontro'
        ? (ins >= 1 ? ['ordem.recusa.encontro.insiste', 'ordem.recusa.encontro'] : ['ordem.recusa.encontro'])
        : [`ordem.recusa.${m?.id ?? 'x'}`, 'ordem.recusa'];
      if (p.sentido?.categoria === 'encontro') s = mexer(s, { ciume: 6 + 4 * ins });
      break;
    }
    case 'confirma':
      mc.pendente = { tipo: 'confirmar', pedido: p, em: ctx.now };
      grupos = d.disposicao < 0.4 ? ['ordem.confirma.apagar.protesto', 'ordem.confirma.apagar'] : ['ordem.confirma.apagar'];
      opcoes = [{ rotulo: 'apaga', resposta: 'sim, apaga' }, { rotulo: 'não, deixa', resposta: 'não' }];
      break;
  }
  s = comMc(s, mc);
  s = crescer(s, { consciencia: 0.4, vinculo: 0.02 });
  let fala = falaDe(grupos, s, humor, ctx, vars);
  // estudo: depois de pôr na agenda, a bronca/plano
  if (fala && acao?.tipo === 'agenda' && p.sentido?.categoria === 'estudo') {
    const extra = falaDe(['estudo.plano'], s, humor, ctx, { ...vars, n: acao.estudo.length });
    if (extra) fala = { ...fala, texto: `${fala.texto} ${extra.texto}` };
  }
  if (fala) {
    fala = temperar(fala, ctx);
    fala = opcoes ? { ...fala, opcoes } : botoes(fala, ctx);
    s = { ...lembrar(s, fala), falou: ctx.now };
  }
  traco.push(`fala: ${grupos[0] ?? '—'}${acao ? ` · ação: ${acao.tipo}` : ''}`);
  return { estado: s, fala, acao, intencao: `cmd.${cmd}`, confianca: 1, decisao: d, pedido: p, aprendeu: null, traco };
}

// ------------------------------------------------------------------ pendências

const CONDICAO_OK: Record<string, (t: Texto, m: string, s: AnimaState, now: number) => boolean> = {
  porfavor: (t) => t.marcas.has('educado') || /\b(por favor|pfv|pf|por favorzinho|plis|please)\b/.test(t.tokens.join(' ')),
  teamo: (_t, m) => intencaoDe(m) === 'amor',
  carinho: (t) => /\b(carinho|cafune|abraco|abraca|beijo|beija|afago|abracinho|chamego)\b/.test(t.tokens.join(' ')) || /\*.*\*/.test(t.original),
  elogio: (_t, m) => intencaoDe(m) === 'elogio' || /\b(linda|perfeita|incrivel|maravilhosa|fofa|gata|gostosa)\b/.test(dobrar(m)),
  contar: (_t, m, s, now) => !!aprender(s.memoria.fatos, m, now).novo,
};

function resolver(s: AnimaState, pend: Pendencia, t: Texto, msg: string, rotulo: string, conf: number, sent: Sentimento, ctx: CtxCerebro, traco: string[]): Pensamento | null {
  const humor = humorDe(s, ctx.now, ctx.intensidade);
  const mc = { ...s.memoria.cerebro };
  const ehNao = rotulo === 'nao' || /^(nao|n|deixa|esquece|cancela|nem|deixa pra la|para)\b/.test(t.tokens.join(' '));
  const ehSim = rotulo === 'sim' || /^(sim|s|pode|claro|isso|aham|uhum|ok|beleza|apaga|confirmo|certeza)\b/.test(t.tokens.join(' '));
  const outraOrdem = rotulo.startsWith('cmd.') && conf >= 0.85 && rotulo !== `cmd.${pend.pedido.comando}`;
  const fim = (grupo: string, extra: Vars = {}): Pensamento => {
    const s2 = comMc(s, { ...mc, pendente: null });
    const f = falaDe([grupo], s2, humor, ctx, { ...baseVars(s2, ctx), ...varsDoPedido(pend.pedido, ctx.now), ...extra });
    traco.push(`pendência ${pend.tipo}: ${grupo}`);
    return { estado: f ? { ...lembrar(s2, f), falou: ctx.now } : s2, fala: f ? botoes(f, ctx) : null, acao: null, intencao: rotulo, confianca: conf, decisao: null, pedido: pend.pedido, aprendeu: null, traco };
  };
  const semPend = comMc(s, { ...mc, pendente: null });

  switch (pend.tipo) {
    case 'campo': {
      if (ehNao) return fim('ordem.cancelou');
      // a resposta preenche o que faltava? então é resposta, seja lá o que o modelo achou
      const p2 = completarPedido(pend.pedido, pend.campo, t, ctxPedido(s, ctx));
      const preencheu = p2 !== pend.pedido && p2.falta !== pend.campo;
      if (!preencheu && outraOrdem) return null;
      if (!preencheu) return fim(`ordem.naoentendi.${pend.campo}`, { campo: pend.campo });
      traco.push(`pendência campo "${pend.campo}" preenchida`);
      return seguir(semPend, p2, t, sent, ctx, traco);
    }
    case 'escolher': {
      if (ehNao) return fim('ordem.cancelou');
      if (outraOrdem) return null;
      let i = ordinal(t.tokens.join(' '), pend.opcoes.length);
      if (i < 0) {
        const c = candidatosNota(t.original, pend.opcoes, 1)[0];
        if (c && c.nota >= 0.55) i = pend.opcoes.indexOf(c.titulo);
      }
      if (i < 0) return fim('ordem.naoentendi.escolha', { opcoes: pend.opcoes.join(', ') });
      traco.push(`escolheu a opção ${i + 1}: ${pend.opcoes[i]}`);
      return seguir(semPend, { ...pend.pedido, args: { ...pend.pedido.args, nota: pend.opcoes[i]! }, opcoes: null }, t, sent, ctx, traco);
    }
    case 'confirmar': {
      if (ehSim && !ehNao) {
        traco.push('confirmou');
        const r = agir(semPend, pend.pedido, t, sent, ctx, traco, 'cumpre');
        const f = falaDe(['ordem.confirmado.apagar'], r.estado, humor, ctx, { ...baseVars(r.estado, ctx), ...varsDoPedido(pend.pedido, ctx.now) });
        return { ...r, fala: f ? botoes(f, ctx) : r.fala };
      }
      if (ehNao) return fim('ordem.poupou');
      return null;
    }
    case 'negocia': {
      if (ehNao) return fim('ordem.desistiu');
      if (rotulo === 'insistir') {
        traco.push('insistiu durante a negociação');
        return agir(semPend, pend.pedido, t, sent, ctx, traco);
      }
      if (CONDICAO_OK[pend.condicao]?.(t, msg, s, ctx.now)) {
        traco.push(`condição "${pend.condicao}" cumprida`);
        let s2 = semPend;
        if (pend.condicao === 'contar') s2 = { ...s2, memoria: { ...s2.memoria, fatos: aprender(s2.memoria.fatos, msg, ctx.now).fatos } };
        if (pend.condicao === 'teamo') s2 = mexer(s2, { afeto: 4 });
        const r = agir(s2, pend.pedido, t, sent, ctx, traco, 'cumpre');
        const f = falaDe([`ordem.condicao.${pend.condicao}`, 'ordem.condicao'], r.estado, humor, ctx, { ...baseVars(r.estado, ctx), ...varsDoPedido(pend.pedido, ctx.now) });
        return { ...r, fala: f && r.fala ? { ...r.fala, texto: `${f.texto} ${r.fala.texto}` } : r.fala ?? f };
      }
      return null;
    }
    case 'adiado':
      if (rotulo === 'insistir' || ehSim) {
        traco.push('apressou o adiado');
        return agir(semPend, pend.pedido, t, sent, ctx, traco, 'cede');
      }
      if (ehNao) return fim('ordem.cancelou');
      return null;
  }
}

/** Continua um pedido: pergunta o que falta, pede para escolher ou decide. */
function seguir(s: AnimaState, p: Pedido, t: Texto, sent: Sentimento, ctx: CtxCerebro, traco: string[]): Pensamento {
  const humor = humorDe(s, ctx.now, ctx.intensidade);
  const mc = { ...s.memoria.cerebro, ultimoPedido: p };
  const v = { ...baseVars(s, ctx), ...varsDoPedido(p, ctx.now) };
  const pergunta = (pend: Pendencia | null, grupos: string[], extra: Vars = {}, opcoes?: OpcaoFala[]): Pensamento => {
    const s2 = comMc(s, { ...mc, pendente: pend });
    let f = falaDe(grupos, s2, humor, ctx, { ...v, ...extra });
    if (f) f = opcoes ? { ...f, opcoes } : f;
    traco.push(`pergunta: ${grupos[0]}`);
    return { estado: f ? { ...lembrar(s2, f), falou: ctx.now } : s2, fala: f, acao: null, intencao: `cmd.${p.comando}`, confianca: 1, decisao: null, pedido: p, aprendeu: null, traco };
  };
  if (p.falta) return pergunta({ tipo: 'campo', pedido: p, campo: p.falta, em: ctx.now }, [`ordem.pergunta.${p.comando}.${p.falta}`, `ordem.pergunta.${p.falta}`]);
  if (p.opcoes?.length) {
    return pergunta({ tipo: 'escolher', pedido: p, opcoes: p.opcoes, em: ctx.now }, ['ordem.escolha'], { opcoes: p.opcoes.map((o) => `"${o}"`).join(', ') },
      p.opcoes.slice(0, 3).map((o) => ({ rotulo: o, resposta: o })));
  }
  if ((p.comando === 'abrir_nota' || p.comando === 'apagar_nota') && !p.args.nota) {
    if (p.comando === 'apagar_nota') return pergunta(null, ['ordem.naoachei'], { busca: p.args.busca ?? '' });
    // não achou: procura no lugar (e diz)
    const r = agir(s, { ...p, comando: 'buscar', args: { busca: p.args.busca } }, t, sent, ctx, traco, 'cumpre');
    const f = falaDe(['ordem.naoachei.busca'], r.estado, humor, ctx, { ...v, busca: p.args.busca ?? '' });
    return { ...r, fala: f ?? r.fala };
  }
  if (p.comando === 'paleta' && !p.args.comando) {
    // "abre o chatgpt": não é comando da paleta, é uma tela
    const tela = telaDe(t.tokens.join(' '));
    if (tela) return seguir(s, entenderPedido('ir', t, ctxPedido(s, ctx)), t, sent, ctx, traco);
    return pergunta(null, ['ordem.naoentendi.comando', 'ordem.naoentendi']);
  }
  return agir(s, p, t, sent, ctx, traco);
}

// ------------------------------------------------------------------ pensar

/** O pensamento de UMA intenção (a mensagem inteira, ou um pedaço dela: `pensar` divide). */
function pensarUm(estado: AnimaState, msg: string, ctx: CtxCerebro): Pensamento {
  const traco: string[] = [];
  const lx = lexicoBase();
  const t = normalizar(msg, lx);
  const sent = sentimento(t);
  traco.push(`texto: "${t.limpo}"${t.correcoes.length ? ` · corrigi ${t.correcoes.map(([a, b]) => `${a}→${b}`).join(', ')}` : ''}${t.marcas.size ? ` · marcas: ${[...t.marcas].join(', ')}` : ''}`);
  traco.push(`sentimento: ${sent.valencia >= 0 ? '+' : ''}${sent.valencia.toFixed(2)}${sent.dominante ? ` (${sent.dominante})` : ''}`);
  let s = decair(estado, ctx.now);

  // 0. crise: regra fixa, antes de tudo
  const regra = intencaoDe(msg);
  if (regra === 'crise') {
    traco.push('crise: saio do personagem');
    const r = responder(estado, msg, ctx);
    const st = comMc(r.estado, { ...r.estado.memoria.cerebro, criseEm: ctx.now, pendente: null });
    return { ...r, estado: st, acao: null, intencao: 'crise', confianca: 1, decisao: null, pedido: null, traco };
  }

  // 0b. as atividades juntos (jogo aberto, pedido de jogo, "revanche"): regra, antes da rede
  // (a mensagem entra no diálogo antes da fala dela)
  const jog = antesDoCerebro(comMc(s, registrarMensagem(s.memoria.cerebro, msg, 'atividade', ctx.now, s.falou)), msg, ctx);
  if (jog) return daAtividade(jog, ctx.now, traco);

  // 1. o modelo + regras deterministas
  // um modelo dado pelo contexto (testes) vale sozinho; senão, a rede + o modelo do app
  // a rede lê também a última fala dela (até 15 min): "prova" depois de "você me ama?" é pedir prova de amor,
  // não ter passado numa prova
  const dela = ultimoDela(s.memoria.cerebro, ctx.now, s.falou, 15 * MIN);
  // e a mensagem anterior da pessoa, se veio antes da fala dela: "ele tinha 12 anos" depois de "meu cachorro morreu"
  const minhaAntes = ultimaMinha(s.memoria.cerebro, ctx.now, 10 * MIN);
  // (a última fala dela só ganha carimbo na próxima mensagem: até lá, vale `falou`)
  const antesTx = minhaAntes && (!dela || minhaAntes.em <= quandoFoi(dela, s.falou)) ? normalizar(minhaAntes.t, lx) : null;
  const prev = ctx.modelo === undefined ? classificar(t, undefined, undefined, dela ? normalizar(dela.t, lx) : null, antesTx) : classificar(t, ctx.modelo, null);
  let rotulo = prev?.rotulo ?? (regra === 'pergunta' ? 'eco' : regra);
  let conf = prev?.p ?? 0.5;
  if (prev) traco.push(`modelo: ${prev.top.slice(0, 3).map(([r, p]) => `${r} ${(p * 100).toFixed(0)}%`).join(' · ')} (${prev.conhecidas} pistas)`);
  if (dela && prev?.contexto !== undefined && prev.contexto >= 0.1) traco.push(`a fala dela ("${dela.t.slice(0, 50)}") mudou ${(prev.contexto * 100).toFixed(0)}% da leitura`);
  // capacidades exatas: conversão de unidades e calendário (antes da conta, que casaria o número solto)
  const dob = dobrar(t.original);
  const conv = converter(dob);
  const cal = conv ? null : datas(dob, ctx.now, s.memoria.fatos.aniversario);
  if (conv && (rotulo === 'converter' || conf < 0.9 || !rotulo.startsWith('cmd.'))) [rotulo, conf] = ['converter', 1];
  else if (cal && (rotulo === 'datas' || rotulo === 'data' || conf < 0.9 || !rotulo.startsWith('cmd.'))) [rotulo, conf] = ['datas', 1];
  // cálculo: integral, derivada, limite ("qual a integral de x²?", e depois "e de 0 a 3?") é conta, não papo
  const calc = conv || cal ? null : calculo(dob, ultimoCalculo(s, ctx.now));
  // a derivada antiga fica de reserva (o calc do núcleo não leu a frase)
  const deriv = conv || cal || (calc && !('erro' in calc)) ? null : derivar(dob);
  const calcOk = calc && !('erro' in calc) ? calc : null;
  // "e mais 1?" logo depois de uma conta continua dela (antes da calculadora, que leria "+1")
  const conta = conv || cal || calc || deriv ? null : continuarConta(s, dob, ctx.now) ?? calcular(dob);
  if ((conta || deriv || calc) && (rotulo === 'conta' || conf < 0.9 || !rotulo.startsWith('cmd.'))) [rotulo, conf] = ['conta', 1];
  const consulta = entenderConsulta(t);
  if (consulta && !rotulo.startsWith('cmd.') && rotulo !== 'conta') [rotulo, conf] = ['lembrar', Math.max(conf, 0.9)];
  if (perguntaSobreEla(msg) && !rotulo.startsWith('cmd.') && rotulo !== 'lembrar') rotulo = 'sobre_ela';
  if (conf < 0.45) {
    const pal = casarComando(msg, ctx.comandos ?? []);
    // as regras antigas que olham só o começo ("fui", "oi", "fala") valem para frase curta:
    // "fui no mercado e esqueci o que fui comprar" não é tchau
    const soComeco = (regra === 'tchau' || regra === 'saudacao' || regra === 'bomdia') && t.tokens.length > 4;
    if (regra !== 'eco' && regra !== 'pergunta' && !soComeco) {
      traco.push(`modelo hesitou; regra antiga diz "${regra}"`);
      rotulo = regra;
    } else if (pal && pal.nota >= 0.75) {
      traco.push(`modelo hesitou; a paleta tem "${pal.cmd.rotulo}" (${(pal.nota * 100).toFixed(0)}%)`);
      rotulo = 'cmd.paleta';
    }
  }
  // o modelo diz "feliz" e o texto é claramente ruim (ou o contrário): o sentimento desempata.
  // Com a rede hesitando, basta a emoção dominante ser ruim ("pois é, fiquei puto" não é conquista).
  const ruim = sent.valencia <= -0.35 || (conf < 0.6 && sent.valencia < 0 && (sent.dominante === 'raiva' || sent.dominante === 'tristeza' || sent.dominante === 'cansaco'));
  if ((rotulo === 'feliz' || rotulo === 'conquistei' || rotulo === 'estoubem') && ruim) {
    traco.push(`o modelo disse ${rotulo}, mas o sentimento é ${sent.valencia.toFixed(2)}: fico com o sentimento`);
    rotulo = sent.dominante === 'raiva' ? 'mau' : sent.dominante === 'cansaco' ? 'cansaco' : 'triste';
  } else if ((rotulo === 'triste' || rotulo === 'mau') && sent.valencia >= 0.5 && !t.marcas.has('triste')) {
    traco.push(`o modelo disse ${rotulo}, mas o sentimento é +${sent.valencia.toFixed(2)}: fico com o sentimento`);
    rotulo = 'feliz';
  }
  // ordem de uma ou duas palavras só vale com muita certeza ("a segunda" não é marcar nada na agenda)
  const up0 = s.memoria.cerebro.ultimoPedido, ud0 = s.memoria.cerebro.ultimaDecisao;
  const repeteRecusado = !!up0 && !!ud0 && rotulo === `cmd.${up0.comando}` && ctx.now - ud0.em < 10 * MIN && ['recusa', 'adia', 'negocia'].includes(ud0.desfecho);
  if (rotulo.startsWith('cmd.') && t.tokens.length <= 2 && conf < 0.97 && !s.memoria.cerebro.pendente && !repeteRecusado) {
    traco.push(`curto demais para ser ordem com ${(conf * 100).toFixed(0)}%`);
    rotulo = regra === 'pergunta' ? 'eco' : regra;
  }
  // o assunto da conversa segura a intenção quando a rede hesita entre ele e outra coisa
  const assunto = assuntoRecente(s.memoria.cerebro, ctx.now)[0];
  const deAssuntoAberto = !!assunto && (assunto.startsWith('papo.') || ['triste', 'mau', 'cansaco', 'desabafo', 'trabalho', 'fome', 'sono', 'musica'].includes(assunto));
  // "não passou", "não melhorou" não é "tô bem": é o que estava ruim (a dor, a tristeza) continuando
  if (rotulo === 'estoubem' && /^(ainda )?(nao|nem|n) (passou|melhorou|melhorei|sarou|sarei|adiantou|mudou)\b|^(continua|segue|ta|esta) (igual|doendo|ruim)\b/.test(t.tokens.join(' '))) {
    const volta = deAssuntoAberto ? assunto! : 'desabafo';
    traco.push(`"${msg.trim()}" nega a melhora: não é estoubem, é ${volta}`);
    rotulo = volta;
  }
  // continuar no assunto da conversa não precisa da palavra do assunto ("é elden ring" depois de falar do jogo)
  let peloAssunto = !!prev && deAssuntoAberto && assunto === rotulo;
  if (peloAssunto) traco.push(`continua no assunto da conversa (${assunto})`);
  if (prev && assunto && assunto !== rotulo && conf < 0.55 && !rotulo.startsWith('cmd.') && deAssuntoAberto) {
    const p = prev.top.find(([r]) => r === assunto);
    if (p && p[1] >= 0.15) {
      traco.push(`a rede hesitou (${rotulo} ${(conf * 100).toFixed(0)}%); o assunto da conversa é ${assunto} (${(p[1] * 100).toFixed(0)}%): fico nele`);
      [rotulo, conf] = [assunto, p[1]];
      peloAssunto = true;
    }
  }
  // trocar de assunto pede palavra do assunto novo na própria mensagem: "ela disse que eu não ligo pra ela"
  // depois de "briguei com minha namorada" continua a briga, não vira "terminei" só porque "namorada" veio antes
  if (prev && deAssuntoAberto && !peloAssunto && rotulo !== assunto && rotulo.startsWith('papo.') && conf < 0.9 && !temAncora(rotulo, t)) {
    const p = prev.top.find(([r]) => r === assunto);
    if (p && p[1] >= 0.05) {
      traco.push(`${rotulo} (${(conf * 100).toFixed(0)}%) sem palavra dele na frase; o assunto aberto é ${assunto} (${(p[1] * 100).toFixed(0)}%): fico nele`);
      [rotulo, conf] = [assunto, p[1]];
      peloAssunto = true;
    }
  }
  // a leitura confere o palpite com a própria frase (leitura.ts): a rede sempre escolhe ALGUMA intenção,
  // mesmo quando a frase não é nenhuma das que ela conhece. Cada candidato tem de se sustentar na frase.
  let escuta = false;
  let oferece: OpcaoFala | null = null;
  if (prev && !s.memoria.cerebro.pendente) {
    const ancoraDela = dela && (prev.contexto ?? 0) >= 0.3 ? normalizar(dela.t, lx) : null;
    // e na mensagem anterior da pessoa ("ele tinha 12 anos" depois de "meu cachorro morreu")
    const ancoraAntes = antesTx && (prev.contexto ?? 0) >= 0.3 ? antesTx : null;
    const perguntaHora = /\?\s*$/.test(msg) || /\b(que horas|qual a hora|que dia|qual a data|que data|horas sao|dia e hoje)\b/.test(t.tokens.join(' '));
    const rejeita = (r: string, p: number, original: boolean): string | null => {
      // desfazer também é ordem ("piorou" não é desfaz isso; "dá pra voltar no tempo?" também não)
      if (r.startsWith('cmd.') || r === 'desfazer') {
        if (r === 'cmd.agenda_ver' || r === 'cmd.paleta' || repeteRecusado) return null;
        // "meu amigo me chamou pra jogar mas tenho prova sexta" conta, não manda;
        // e ordem a menos de 30% sem forma de pedido é chute ("ela tá internada desde segunda" não é abrir nota)
        return ordemSemPedido(r, t, p) || (p < 0.3 && !pede(t)) ? 'a frase conta e não pede' : null;
      }
      // o cardápio de jogos só com convite claro ("é elden ring" a 21% não é "vamos jogar?")
      if (r === 'jogar' && p < 0.5 && !pede(t) && !/\b(jogar|brincar|brinca|desafia)\b/.test(t.tokens.join(' '))) return 'ninguém chamou pra jogar';
      if ((r === 'hora' || r === 'data') && !perguntaHora) return 'ninguém perguntou a hora';
      if (r === 'porque' && !/\b(por que|porque|pq|por q|motivo|pra que|para que)\b|^(por|pq)$/.test(t.tokens.join(' '))) return 'ninguém perguntou por quê';
      if ((r === 'repetir' || r === 'insistir') && !s.memoria.cerebro.ultimoPedido) return 'não tem pedido para repetir';
      if (peloAssunto && original) return null;
      if (original && p < 0.2 && !['conta', 'converter', 'datas', 'lembrar', 'sobre_ela', 'crise'].includes(r)) return 'é chute';
      // quando a fala dela mudou a leitura, a palavra do assunto pode estar nela ("e a gripe?" → "piorei")
      // e quando foi a fala dela que levou ao assunto (mudou metade da leitura ou mais), mesmo com a rede certa:
      // "de calabresa" depois de "pizza. come devagar." não é bicho de estimação
      if ((p < 0.8 || (prev.contexto ?? 0) >= 0.5) && !temAncora(r, t) && !(ancoraDela && temAncora(r, ancoraDela)) && !(ancoraAntes && temAncora(r, ancoraAntes))) return 'nenhuma palavra do assunto na frase';
      return null;
    };
    const motivo = rejeita(rotulo, conf, true);
    if (motivo) {
      // tinha cara de compromisso: ela oferece em vez de fazer sozinha
      if (conf >= 0.5 && (rotulo === 'cmd.agenda' || rotulo === 'cmd.lembrete') && t.tokens.length >= 3) {
        oferece = rotulo === 'cmd.agenda' ? { rotulo: 'põe na agenda', resposta: `coloca na agenda: ${msg.trim()}` } : { rotulo: 'me lembra disso', resposta: `me lembra: ${msg.trim()}` };
      }
      const alt = prev.top.find(([r, p]) => r !== rotulo && !r.startsWith('cmd.') && p >= 0.15 && !rejeita(r, p, false));
      traco.push(`leitura: ${rotulo} (${(conf * 100).toFixed(0)}%), mas ${motivo}: ${alt ? `fico com ${alt[0]}` : 'escuto'}`);
      if (alt) [rotulo, conf] = alt;
      else rotulo = 'eco';
      escuta = rotulo === 'eco' || rotulo === 'fato';
    }
  }
  // frase que não é intenção nenhuma (ou cujo palpite a leitura derrubou), logo depois de um assunto, é o
  // assunto seguindo ("construí uma casa" depois de "to jogando minecraft", "é elden ring" depois do jogo);
  // pergunta não, que pode ser outra coisa
  const recente = ultimaMinha(s.memoria.cerebro, ctx.now, 3 * MIN);
  let segue = false;
  if (prev && deAssuntoAberto && recente?.i === assunto && (rotulo === 'eco' || rotulo === 'fato') && !/\?/.test(msg) && regra !== 'pergunta') {
    traco.push(`não é intenção nenhuma (${rotulo} ${(conf * 100).toFixed(0)}%) e vem logo depois de ${assunto}: sigo no assunto`);
    [rotulo, conf] = [assunto, prev.top.find(([r]) => r === assunto)?.[1] ?? 0.3];
    segue = true;
    escuta = false;
  }
  traco.push(`intenção: ${rotulo} (${(conf * 100).toFixed(0)}%)`);
  // a mensagem entra na memória de trabalho do diálogo
  s = comMc(s, registrarMensagem(s.memoria.cerebro, msg, rotulo, ctx.now, s.falou));

  // 2. a conversa em aberto
  const pend = s.memoria.cerebro.pendente;
  if (pend && pend.tipo !== 'adiado' && ctx.now - pend.em > 10 * MIN) s = comMc(s, { ...s.memoria.cerebro, pendente: null });
  else if (pend) {
    const r = resolver(s, pend, t, msg, rotulo, conf, sent, ctx, traco);
    if (r) return r;
    if (pend.tipo !== 'negocia' && pend.tipo !== 'adiado') s = comMc(s, { ...s.memoria.cerebro, pendente: null });
  }

  // "vamos jogar?": o cardápio do que ela sabe jogar de verdade (com botões)
  if (rotulo === 'jogar') return daAtividade(cardapio(s, ctx), ctx.now, traco);

  const humor = humorDe(s, ctx.now, ctx.intensidade);
  const mc = s.memoria.cerebro;
  const vars = baseVars(s, ctx);
  // a linha que abre supondo outra situação ("doente?", "internado?") só cabe se a conversa falou disso
  const antes = mensagemAnterior(mc, ctx.now, 5 * MIN);
  const ctxFala: CtxCerebro = { ...ctx, cabe: cabeNaConversa([msg, ...(antes ? [antes.t] : [])]) };
  const so = (grupos: string[], extra: Vars = {}, opcoes?: OpcaoFala[], gesto?: Gesto, ref?: Record<string, string | number>): Pensamento => {
    let f = falaDe(grupos, s, humor, ctxFala, { ...vars, ...extra });
    if (f) {
      f = temperar(f, ctx);
      f = opcoes ? { ...f, opcoes } : botoes(f, ctx);
      if (gesto) f = { ...f, gesto };
      if (ref) f = { ...f, ref };
    }
    traco.push(`fala: ${grupos[0]}`);
    const st = f ? { ...lembrar(s, f), falou: ctx.now } : s;
    return { estado: st, fala: f, acao: null, intencao: rotulo, confianca: conf, decisao: null, pedido: null, aprendeu: null, traco };
  };

  // 2a. a faculdade: grade, notas, faltas, "que aula tenho hoje?" (regras, antes dos comandos: uma grade parece pedido de agenda)
  {
    const fac = mc.faculdade;
    const comFac = (f: Faculdade) => { s = comMc(s, { ...s.memoria.cerebro, faculdade: f }); };
    // as variáveis sem valor ficam de fora (a fala que precisa delas não é sorteada)
    const daFaculdade = (r: Pensamento): Pensamento => ({ ...r, estado: comMc(r.estado, reintitular(r.estado.memoria.cerebro, 'faculdade')), intencao: 'faculdade' });
    const soComVars = (g: string[], v: Record<string, string | number | undefined>): Pensamento => daFaculdade(so(g, Object.fromEntries(Object.entries(v).filter((e): e is [string, string | number] => e[1] !== undefined))));
    const ela = ultimoDela(mc, ctx.now, s.falou);
    const ultimoG = ela?.ditos?.at(-1)?.g ?? '';
    const dm = msg.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    // a grade do semestre
    const ms = lerGrade(msg);
    if (ms.length && (ms.length >= 2 || /\b(grade|aulas?|materias?|disciplinas?|semestre|periodo|faculdade)\b/.test(dm) || ultimoG.startsWith('faculdade.pede'))) {
      const novo = semestreVencido(fac, ctx.now);
      const fim = /\b(ate|termina|acaba|fim)\b/.test(dm) || novo ? fimDoSemestre(msg, ctx.now) : fac.fim!;
      const materias = juntarGrade(fac.materias, ms, novo);
      comFac({ ...fac, faz: true, materias, fim, inicio: novo ? new Date(ctx.now).toISOString().slice(0, 10) : fac.inicio, pediuEm: ctx.now });
      traco.push(`faculdade: grade com ${ms.length} matéria(s) até ${fim}: ${gradeEmTexto(ms)}`);
      const r = so(['faculdade.grade'], { n: ms.length, lista: ms.map((m) => m.nome).join(', '), fim: fim.split('-').reverse().slice(0, 2).join('/') });
      return { ...daFaculdade(r), acao: { tipo: 'grade', aulas: aulasNaAgenda(ms, fim, ctx.now) } };
    }
    // "que aula eu tenho hoje?"
    // "e amanhã?" logo depois de perguntar das aulas continua a pergunta
    const antesFac = mensagemAnterior(s.memoria.cerebro, ctx.now, 5 * MIN)?.i === 'faculdade';
    const pa = perguntaAulas(msg) ?? (antesFac && /^e (amanha|hoje)\??$/.test(dm.trim()) ? (dm.includes('amanha') ? 'amanha' : 'hoje') : null);
    if (pa && (!rotulo.startsWith('cmd.') || rotulo === 'cmd.agenda_ver' || conf < 0.6) && fac.materias.length) {
      if (pa === 'grade') return daFaculdade(so(['faculdade.mostra'], { grade: gradeEmTexto(fac.materias) }));
      const d = new Date(ctx.now).getDay() + (pa === 'amanha' ? 1 : 0);
      const lista = aulasDoDia(fac.materias, d % 7);
      return daFaculdade(so(lista ? ['faculdade.hoje'] : ['faculdade.hoje.nada'], { lista, quando: pa === 'amanha' ? 'amanhã' : 'hoje' }));
    }
    // notas ("tirei 8,5 em cálculo")
    const nt = lerNota(fac.materias, msg);
    if (nt && (nt.materia || ultimoG.startsWith('faculdade.notas') || /\b(prova|p1|p2|p3|teste|trabalho|nota|semestre|faculdade|materia)\b/.test(dm))) {
      const faixa = faixaDaNota(nt.v, nt.de);
      if (nt.materia) comFac({ ...fac, faz: true, materias: fac.materias.map((m) => (m === nt.materia ? { ...m, notas: [...m.notas, { v: nt.v, de: nt.de, em: ctx.now }].slice(-20) } : m)), notasEm: ctx.now });
      else comFac({ ...fac, notasEm: ctx.now });
      traco.push(`faculdade: nota ${nt.v}/${nt.de} (${faixa})${nt.materia ? ` em ${nt.materia.nome}` : ''}`);
      return soComVars([`faculdade.nota.${faixa}`], { nota: notaEmTexto(nt.v, nt.de), materia: nt.materia?.nome });
    }
    // presença ("faltei física", "fui em todas")
    const pr0 = fac.materias.length || ultimoG.startsWith('faculdade.presenca') ? lerPresenca(fac.materias, msg) : null;
    // "faltei no trabalho" não é falta na faculdade: sem matéria, só com aula/faculdade na frase ou respondendo a ela
    const pr = pr0 && (pr0.materia || /\b(aulas?|faculdade|facul|universidade|curso)\b/.test(dm) || ultimoG.startsWith('faculdade.presenca')) ? pr0 : null;
    if (pr) {
      if (pr.falta) {
        const faltas = (pr.materia?.faltas ?? 0) + 1;
        if (pr.materia) comFac({ ...fac, materias: fac.materias.map((m) => (m === pr.materia ? { ...m, faltas } : m)), presencaEm: ctx.now });
        else comFac({ ...fac, presencaEm: ctx.now });
        traco.push(`faculdade: falta${pr.materia ? ` em ${pr.materia.nome} (${faltas})` : ''}`);
        return soComVars(faltas >= 4 && pr.materia ? ['faculdade.falta.muito', 'faculdade.falta'] : ['faculdade.falta'], { materia: pr.materia?.nome, faltas });
      }
      comFac({ ...fac, presencaEm: ctx.now });
      return soComVars(['faculdade.presenca.boa'], { materia: pr.materia?.nome });
    }
    // "faço faculdade de direito" / "não faço faculdade", ou o sim/não à pergunta dela
    let faz = lerSeFaz(msg);
    if (!faz && ultimoG.startsWith('faculdade.pergunta') && !ultimoG.startsWith('faculdade.pergunta.')) {
      if (/^(sim|s|faco|aham|uhum|claro|to|tô|estou)\b/.test(dm) || rotulo === 'sim') faz = { faz: true, curso: null };
      else if (/^(nao|n|nem|nunca)\b/.test(dm) || rotulo === 'nao') faz = { faz: false, curso: null };
    }
    if (faz) {
      comFac({ ...fac, faz: faz.faz, curso: faz.curso ?? fac.curso, pediuEm: faz.faz ? ctx.now : fac.pediuEm });
      traco.push(`faculdade: ${faz.faz ? `faz${faz.curso ? ` (${faz.curso})` : ''}` : 'não faz'}`);
      return soComVars(faz.faz ? (fac.materias.length && !semestreVencido(fac, ctx.now) ? ['faculdade.sabe'] : ['faculdade.pede']) : ['faculdade.nao'], { curso: faz.curso ?? undefined });
    }
  }

  // 2c. o contrato: "quanto eu te devo?", "quero pagar", e o castigo pedido vira dívida de verdade
  {
    // as frases inequívocas não dependem da rede (o botão "pagar agora" da chegada manda uma delas)
    const dc = msg.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const antes = rotulo;
    if (/\b(quero|vou|bora|deixa eu|preciso) pagar\b.*\b(devo|divida|dividas|contrato|tributo|castigo|flexoes)\b/.test(dc)) rotulo = 'contrato.pagar';
    else if (/\b(quanto|o que) (eu )?(ainda )?(te |lhe )?devo\b|\b(meu|o) contrato\b|\bminhas dividas\b/.test(dc) && !/\bpagar\b/.test(dc)) rotulo = 'contrato.ver';
    if (rotulo !== antes) traco.push(`regra do contrato: ${antes} → ${rotulo}`);
  }
  if (rotulo.startsWith('contrato.') || rotulo === 'papo.castigo') {
    const ct = ctx.contrato;
    const devo = ct ? resumoDividas(ct) : '';
    const ob = ct ? obediencia(ct, ctx.now) : null;
    const cv: Vars = { devo, obediencia: ob ?? undefined };
    const limpas = (v: Vars) => Object.fromEntries(Object.entries(v).filter((e): e is [string, string | number] => e[1] !== undefined && e[1] !== ''));
    if (rotulo === 'contrato.ver') {
      if (!ct) return so(['contrato.desligado']);
      traco.push(`contrato: ${devo || 'nada em aberto'}${ob !== null ? ` · obediência ${ob}%` : ''}`);
      return so(devo ? (ob !== null && ob < 50 ? ['contrato.ver.atrasado', 'contrato.ver'] : ['contrato.ver']) : ['contrato.ver.nada'], limpas(cv));
    }
    if (rotulo === 'contrato.pagar') {
      if (!ct) return so(['contrato.desligado']);
      if (!devo) return so(['contrato.pagar.nada', 'contrato.ver.nada']);
      traco.push(`contrato: tributo (${devo})`);
      return { ...so(['contrato.pagar'], limpas(cv)), acao: { tipo: 'tributo' } };
    }
    // o castigo pedido: com o contrato ligado, ela anota (uma vez a cada 10 minutos; o resto é conversa)
    const ultima = ct?.filter((d) => d.motivo === 'pediu castigo').reduce((m, d) => Math.max(m, d.em), 0) ?? 0;
    if (rotulo === 'papo.castigo' && ct && conf >= 0.5 && ctx.now - ultima > 10 * MIN) {
      const m = multa('castigo', ctx.intensidade, reincidencia(ct, 'castigo', ctx.now), ctx.rand);
      if (m) {
        const { entrou } = cobrar(ct, m.tipo, m.qtd, m.motivo, ctx.now);
        if (entrou) {
          traco.push(`contrato: castigo de ${TRIBUTOS[m.tipo].texto(entrou)}`);
          const r = so([`contrato.castigo.${m.tipo}`, 'contrato.castigo'], { castigo: TRIBUTOS[m.tipo].texto(entrou), qtd: entrou });
          if (r.fala) return { ...r, acao: { tipo: 'cobrar', divida: m.tipo, qtd: entrou, motivo: m.motivo } };
        }
      }
    }
  }

  // 2d. os caprichos: o que ELA te pede ("me pede alguma coisa", "fiz o que você pediu", "o que você me pediu?"),
  // e as respostas curtas ao capricho de que ela acabou de falar ("sim, dona", "fiz", "ainda não", o poema colado)
  {
    const cp = ctx.caprichos;
    const dk = msg.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
    const antes = rotulo;
    const sobre = /\b(pediu|pedido|pedidos|capricho|caprichos)\b/;
    if (/^fiz: /.test(dk) || (/\b(fiz|cumpri|ja fiz|feito)\b/.test(dk) && sobre.test(dk) && !/\b(nao|ainda nao) fiz\b/.test(dk))) rotulo = 'capricho.feito';
    else if (/\b(ainda nao fiz|nao fiz|esqueci|nao deu)\b/.test(dk) && sobre.test(dk)) rotulo = 'capricho.esqueci';
    else if (/\b(nao vou fazer|nao vou cumprir|agora nao)\b/.test(dk) && sobre.test(dk)) rotulo = 'capricho.recusa';
    else if (/\b(vou fazer|vou cumprir)\b/.test(dk) && sobre.test(dk)) rotulo = 'capricho.aceito';
    else if (/\b(me )?(pede|pedir|peca|pedi) (alguma|qualquer|uma) coisa( pra mim)?( fazer)?\b|\bme da (uma|um) (tarefa|capricho|missao|ordem)\b|\bquer que eu faca (alguma coisa|algo)( por voce| pra voce)?\b|\bmanda eu fazer (alguma coisa|algo)\b/.test(dk)) rotulo = 'capricho.pedir';
    else if (/\bo que (voce|vc|tu) (me )?pediu\b|\b(meus|seus|os|teus) caprichos\b|\bo que (falta|eu tenho que|eu preciso) fazer pra (voce|vc|ti)\b/.test(dk)) rotulo = 'capricho.ver';
    // a resposta curta (ou o texto entregue) ao capricho de que ela acabou de falar
    const al = cp ? alvo(cp.lista, ctx.now) : null;
    if (cp && al && !rotulo.startsWith('capricho.') && (!rotulo.startsWith('cmd.') || conf < 0.8)) {
      const curta = t.tokens.length <= 8;
      const pedindo = al.estado === 'aberto' && al.cobrou === 0;
      const FIZ = /^(fiz|ja fiz|ja|feito|pronto|prontinho|cumpri|fiz sim|claro que fiz|sim,? fiz|acabei|terminei|consegui|ta feito|fiz sim senhora|fiz dona)\b/;
      const SIM = /^(sim|s|ss|ok|okay|ta|ta bom|pode deixar|claro|vou|vou sim|vou fazer|beleza|blz|combinado|sim senhora|sim dona|com certeza|aham|uhum|fechado|tudo bem|certo|pode ser|bora|ja vou|to indo|agora mesmo|as suas ordens)\b/;
      const AINDA = /^(ainda nao|nao fiz|nao deu|esqueci|foi mal|desculpa|perdao|nao consegui|ja ja|daqui a pouco|mais tarde|depois|calma)\b/;
      const NAO = /^(nao|n|nao quero|nao vou|me recuso|nem pensar|jamais|nunca|nem a pau|de jeito nenhum)\b/;
      const RECUSA = /^(nao vou|nao quero|me recuso|nem pensar|jamais|nem a pau|de jeito nenhum)\b/;
      const resposta = FIZ.test(dk) || SIM.test(dk) || AINDA.test(dk) || NAO.test(dk);
      const nPal = msg.trim().split(/\s+/).filter(Boolean).length;
      // (sobre_ela fora de pergunta: um apelido para ela, "minha assombração favorita", é a entrega)
      const ENTREGA_OK = new Set(['amor', 'elogio', 'saudade', 'feliz', 'eco', 'ideia', 'musica', 'conquistei', 'risada', 'espanto', 'sobre_ela']);
      const entrega = comoProva(al) === 'texto' && !(curta && resposta) && !/\?\s*$/.test(msg) && nPal >= Math.max(1, minimoDe(al)) && (nPal >= 10 || conf < 0.7 || ENTREGA_OK.has(rotulo) || rotulo.startsWith('papo.'));
      if (entrega) rotulo = 'capricho.entrega';
      else if (curta && pedindo) {
        if (FIZ.test(dk)) rotulo = 'capricho.feito';
        else if (RECUSA.test(dk) || NAO.test(dk)) rotulo = 'capricho.recusa';
        else if (SIM.test(dk) || AINDA.test(dk)) rotulo = 'capricho.aceito';
      } else if (curta) {
        if (FIZ.test(dk) || SIM.test(dk)) rotulo = 'capricho.feito';
        else if (RECUSA.test(dk)) rotulo = 'capricho.recusa';
        else if (AINDA.test(dk) || NAO.test(dk)) rotulo = 'capricho.esqueci';
      }
    }
    if (rotulo !== antes) traco.push(`regra dos caprichos: ${antes} → ${rotulo}${al ? ` (falando de: ${al.texto})` : ''}`);
    if (rotulo.startsWith('capricho.')) {
      if (!cp) return so(['capricho.desligado']);
      const lista = cp.lista;
      const now = ctx.now;
      const vv = (c: Capricho, extra: Vars = {}): Vars => ({ capricho: c.texto, prazo: prazoTexto(c.ate, now), ...extra });
      const limpas = (v: Vars) => Object.fromEntries(Object.entries(v).filter((e): e is [string, string | number] => e[1] !== undefined && e[1] !== ''));
      const com = (r: Pensamento, acao: Acao): Pensamento => ({ ...r, acao });
      const falou = (c: Capricho): Acao => ({ tipo: 'capricho', op: 'falou', em: c.em });
      if (rotulo === 'capricho.pedir') {
        if (lotado(lista, ctx.intensidade)) {
          const o = abertos(lista).sort((a, b) => a.em - b.em)[0]!;
          traco.push(`caprichos: já tem ${abertos(lista).length} em aberto`);
          return com(so(['capricho.lotado'], vv(o)), falou(o));
        }
        const novo = novoCapricho(lista, { now, intensidade: ctx.intensidade, rand: ctx.rand, sinais: cp.sinais, pedido: true });
        if (!novo) return so(['capricho.pedir.nada']);
        traco.push(`caprichos: novo (${novo.id}): ${novo.texto}`);
        const r = so([`capricho.pede.${novo.id}`], vv(novo), [
          { rotulo: 'sim, dona', resposta: 'vou fazer o que você pediu' },
          { rotulo: 'agora não', resposta: 'agora não vou fazer o que você pediu' },
        ]);
        if (!r.fala) return so(['capricho.pedir.nada']);
        return com(r, { tipo: 'capricho', op: 'novo', em: novo.em, novo });
      }
      if (rotulo === 'capricho.ver') {
        const ab = abertos(lista);
        const pl = placar(lista, now);
        const dev = devocao(lista, now);
        traco.push(`caprichos: ${ab.length} em aberto · ${pl.feitos}/${pl.total} na semana${dev !== null ? ` · devoção ${dev}%` : ''}`);
        if (!ab.length) return so(['capricho.ver.nada'], limpas({ feitos: pl.feitos || undefined, devocao: dev ?? undefined }));
        const r = so(dev !== null && dev < 50 ? ['capricho.ver.mal', 'capricho.ver'] : ['capricho.ver'], limpas({ lista: resumoCaprichos(lista, now), n: ab.length, feitos: pl.feitos || undefined, devocao: dev ?? undefined }));
        return ab.length === 1 ? com(r, falou(ab[0]!)) : r;
      }
      // as respostas: precisam de um capricho
      const ab = abertos(lista);
      let c = al;
      const fizX = /^fiz: (.+)$/.exec(dk);
      if (fizX) {
        const semAc = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
        c = ab.find((x) => semAc(x.texto).startsWith(fizX[1]!.slice(0, 30))) ?? c;
      }
      if (!c) {
        if (!ab.length) return so(['capricho.nada']);
        if (ab.length === 1) c = ab[0]!;
        else if (rotulo === 'capricho.feito') {
          traco.push(`caprichos: ${ab.length} em aberto, pergunto qual`);
          return so(['capricho.qual'], {}, ab.slice(0, 4).map((x) => ({ rotulo: x.texto.length > 38 ? `${x.texto.slice(0, 36)}…` : x.texto, resposta: `fiz: ${x.texto}` })));
        } else c = [...ab].sort((a, b) => b.falouEm - a.falouEm || b.em - a.em)[0]!;
      }
      const OPS: Record<string, OpCapricho> = { 'capricho.feito': 'feito', 'capricho.esqueci': 'esqueci', 'capricho.recusa': 'recusa', 'capricho.aceito': 'aceito', 'capricho.entrega': 'entrega' };
      const op = OPS[rotulo];
      if (op) {
        const texto = op === 'entrega' ? msg.trim() : '';
        const { res } = aplicar(lista, c.em, op, now, texto, cp.sinais);
        const a: Acao = { tipo: 'capricho', op, em: c.em, ...(texto ? { texto } : {}) };
        traco.push(`caprichos: ${op} → ${res.r} (${c.texto})`);
        switch (res.r) {
          case 'ok': {
            if (op === 'aceito') return com(so([`capricho.aceito.${c.cat}`, 'capricho.aceito'], vv(c)), a);
            if (op === 'recusa') return com(so(['capricho.recusa'], vv(c)), a);
            if (op === 'entrega') {
              const g = guardaDe(c);
              const ent = texto.replace(/\s+/g, ' ').slice(0, 90);
              return com(so([...(g ? [`capricho.entrega.${g}`] : []), `capricho.entrega.${c.id}`, `capricho.entrega.${c.cat}`, 'capricho.entrega'], vv(c, { entrega: ent })), a);
            }
            const desconfia = comoProva(c) === 'palavra' && ctx.intensidade >= 2 && ctx.rand() < 0.25;
            return com(so([...(desconfia ? ['capricho.feito.desconfia'] : []), `capricho.feito.${c.id}`, `capricho.feito.${c.cat}`, 'capricho.feito'], vv(c)), a);
          }
          case 'mostra': return com(so(['capricho.mostra'], vv(c, { min: minimoDe(c) })), a);
          case 'naovi': return com(so(['capricho.naovi'], vv(c, { valor: res.valor, meta: res.meta })), falou(c));
          case 'cedo': return com(so(['capricho.cedo'], vv(c)), falou(c));
          case 'semnota': return com(so(['capricho.semnota'], vv(c)), falou(c));
          case 'curta': return com(so(['capricho.entrega.curta'], vv(c, { min: res.min })), falou(c));
          case 'adiado': return com(so(['capricho.esqueci.adia'], vv(res.c)), a);
          case 'ainda': return com(so(['capricho.esqueci.ainda'], vv(res.c)), a);
          case 'falhou': return com(so(['capricho.esqueci.falhou'], vv(c)), a);
          case 'nada': return so(['capricho.nada']);
        }
      }
    }
  }

  // 2b. a mensagem reage ao que ela acabou de dizer? ("ela quem?", "mais uma", "e você?", "eu nunca disse isso")
  if (!rotulo.startsWith('cmd.') || conf < 0.6) {
    const seg = seguimento(s, t, msg, rotulo, conf, ctx.now);
    if (seg) {
      const intSeg = seg.intencao ?? (seg.tipo === 'etu' ? 'etu' : seg.tipo === 'corrige' ? 'corrige' : rotulo);
      const s2 = comMc(seg.fatos ? { ...s, memoria: { ...s.memoria, fatos: seg.fatos } } : s, reintitular(s.memoria.cerebro, intSeg));
      const f0 = falaDe(seg.grupos, s2, humor, ctx, { ...vars, ...seg.vars });
      if (f0) {
        traco.push(`seguimento: ${seg.traco}`);
        s = s2;
        const r = so(seg.grupos, seg.vars);
        return { ...r, intencao: intSeg };
      }
      traco.push(`seguimento sem fala (${seg.grupos[0]}): sigo o caminho normal`);
    }
  }

  // 3. comandos
  if (rotulo.startsWith('cmd.')) {
    const cmd = rotulo.slice(4) as ComandoId;
    if (cmd === 'agenda_ver') return verAgenda(s, ctx, traco, rotulo, conf, t);
    if (!(cmd in COMANDOS)) return so(['ordem.naoentendi']);
    const p = entenderPedido(cmd, t, ctxPedido(s, ctx));
    // "marca logo" logo depois de um não: é insistência no pedido anterior, não um pedido novo incompleto
    const ud = mc.ultimaDecisao, up = mc.ultimoPedido;
    if ((p.falta || (cmd === 'paleta' && !p.args.comando)) && up && ud && up.comando === cmd && ctx.now - ud.em < 10 * MIN && ['recusa', 'adia', 'negocia'].includes(ud.desfecho)) {
      traco.push('pedido incompleto logo depois de um não: é insistência');
      return seguir(s, up, t, sent, ctx, traco);
    }
    traco.push(`pedido: ${cmd} ${JSON.stringify(p.args)}${p.sentido ? ` · sentido: ${p.sentido.categoria}${p.sentido.pessoa ? ` (${p.sentido.pessoa})` : ''}${p.sentido.suspeito ? ' ⚠' : ''}` : ''}`);
    return seguir(s, p, t, sent, ctx, traco);
  }

  // 4. diálogo sobre os pedidos
  if (rotulo === 'porque' && mc.ultimaDecisao && ctx.now - mc.ultimaDecisao.em < 30 * MIN) return explicar(s, ctx, traco, rotulo, conf);
  // Repetir uma ordem tem efeito (outro compromisso na agenda, outra nota): só com a rede segura.
  // E insistir só faz sentido no que ela não fez — "é roxo" a 24% não marca o rodízio de novo.
  const naoFez = !!mc.ultimaDecisao && ['recusa', 'adia', 'negocia', 'travessura'].includes(mc.ultimaDecisao.desfecho);
  if (((rotulo === 'insistir' && naoFez) || rotulo === 'repetir') && conf >= 0.5 && mc.ultimoPedido && ctx.now - (mc.ultimaDecisao?.em ?? 0) < 15 * MIN) {
    traco.push(rotulo === 'insistir' ? 'insistência no último pedido' : 'repete o último pedido');
    const p = mc.ultimoPedido;
    if (rotulo === 'repetir') return agir(s, p, t, sent, ctx, traco);
    return seguir(s, p, t, sent, ctx, traco);
  }
  if (rotulo === 'desfazer') {
    const ua = mc.ultimaAcao;
    if (ua && ctx.now - ua.em < 15 * MIN && (ua.travessura || ['tema', 'timer', 'calar'].includes(ua.comando))) {
      const r = so([ua.travessura ? `ordem.desfaz.${ua.travessura}` : 'ordem.desfaz', 'ordem.desfaz']);
      return { ...r, estado: comMc(r.estado, { ...r.estado.memoria.cerebro, ultimaAcao: null, quietaAte: ua.comando === 'calar' ? 0 : r.estado.memoria.cerebro.quietaAte }), acao: { tipo: 'desfazer' } };
    }
    return so(['ordem.nada_desfazer']);
  }

  // 5. habilidades
  if (rotulo === 'conta' && calcOk) {
    traco.push(`${calcOk.op}: ${calcOk.expr} = ${calcOk.resultado}`);
    const ref = refDoCalculo(calcOk.ultimo);
    const v = { expr: calcOk.expr, resultado: calcOk.resultado, v: calcOk.v, a: calcOk.a, b: calcOk.b, ponto: calcOk.ponto };
    const grupo = calcOk.op === 'integral' ? (calcOk.a !== undefined ? 'responde.integral.definida' : 'responde.integral')
      : calcOk.op === 'derivada' ? (calcOk.ponto !== undefined ? 'responde.derivada.ponto' : 'responde.derivada') : 'responde.limite';
    return so([grupo], v, undefined, undefined, ref);
  }
  if (rotulo === 'conta' && calc && 'erro' in calc && !deriv) {
    traco.push(`${calc.op}: ${calc.erro === 'ler' ? 'não li a função' : 'não deu para calcular'}`);
    return so([`responde.${calc.op}.${calc.erro === 'ler' ? 'erro' : 'nao'}`, `responde.${calc.op}.erro`]);
  }
  if (rotulo === 'conta' && deriv) {
    traco.push('derivada');
    if ('erro' in deriv) return so(['responde.derivada.erro']);
    return so(['responde.derivada'], { expr: deriv.expressao, resultado: deriv.resultado });
  }
  // o resultado fica na fala: "e se dividir por 5?" continua dele
  if (rotulo === 'conta' && conta) return so(['responde.conta'], { expr: conta.expressao, resultado: fmt(conta.valor) }, undefined, undefined, { resultado: conta.valor });
  if ((rotulo === 'converter' && !conv) || (rotulo === 'datas' && !cal)) {
    if (conf < 0.9) {
      // "faz 3 dias que não vou" tem número e dia, mas não é pergunta de calendário
      const alt = prev?.top.find(([r, p]) => r !== rotulo && !r.startsWith('cmd.') && !['converter', 'datas', 'conta'].includes(r) && p >= 0.1 && temAncora(r, t))?.[0];
      traco.push(`${rotulo} sem nada para calcular: ${alt ? `fico com ${alt}` : 'escuto'}`);
      rotulo = alt ?? 'eco';
      if (!alt || alt === 'fato' || alt === 'eco') escuta = true;
      s = comMc(s, reintitular(s.memoria.cerebro, rotulo));
    }
  }
  if (rotulo === 'converter') {
    if (conv) return so(['responde.converte'], { conversao: conv.texto, resultado: `${fmt(conv.resultado)}` });
    return so(['responde.converte.nao', 'conversa.contamais']);
  }
  if (rotulo === 'datas') {
    if (!cal) return so(['responde.datas.nao', 'conversa.contamais']);
    traco.push(`calendário: ${JSON.stringify(cal)}`);
    switch (cal.tipo) {
      case 'faltam': return so(cal.dias === 0 ? ['responde.datas.hoje'] : ['responde.datas.faltam'], { dias: cal.dias === 1 ? '1 dia' : `${fmt(cal.dias)} dias`, quando: cal.nome, data: cal.data, semanas: cal.semanas });
      case 'diasemana': return so(['responde.datas.diasemana'], { quando: cal.nome, data: cal.data, semana: cal.semana });
      case 'daqui': return so([cal.passado ? 'responde.datas.foi' : 'responde.datas.daqui'], { dias: `${fmt(cal.dias)} dias`, data: cal.data });
      case 'idade': return so(['responde.datas.idade'], { anos: cal.anos, ano: cal.ano });
      case 'bissexto': return so([cal.e ? 'responde.datas.bissexto' : 'responde.datas.naobissexto'], { ano: cal.ano });
      case 'diasmes': return so(['responde.datas.diasmes'], { dias: cal.dias, mes: cal.mes });
      case 'ano': return so(['responde.datas.ano'], { passados: cal.passados, faltam: cal.faltam, semana: cal.semana });
    }
  }
  if (rotulo === 'esclarecer') return so(['conversa.esclarecer', 'conversa.contamais']);
  if (rotulo === 'corrige') {
    // "eu me confundi" só faz sentido se ela acabou de afirmar algo, ou se a pessoa diz que ela errou.
    // Senão é a rede vendo um "não"/"nem" e chutando: fica com a próxima intenção que ela cogitou.
    const ela = ultimoDela(mc, ctx.now, s.falou);
    const afirmou = !!ela && !!ela.ditos?.some((d) => !d.q && (!!fatoDoDito(d) || /^(lembra|aprende|sabe|infere)\./.test(d.g)));
    const acusa = /\b(disse|falei|falou|confundiu|errou|errado|errada|inventou|lembrou|tirou|entendeu (errado|mal|nada)|nao entendeu)\b/.test(t.tokens.join(' '));
    if (afirmou || acusa) return so(['corrige.desculpa', 'conversa.contamais']);
    const alt = prev?.top.find(([r, p]) => r !== 'corrige' && r !== 'nao' && !r.startsWith('cmd.') && p >= 0.08)?.[0];
    rotulo = alt ?? (sent.valencia <= -0.35 ? (sent.dominante === 'raiva' ? 'mau' : 'triste') : 'eco');
    traco.push(`"corrige" sem nada para corrigir: fico com ${rotulo}`);
    s = comMc(s, reintitular(s.memoria.cerebro, rotulo));
  }
  if (rotulo === 'hora') return so(['responde.hora']);
  if (rotulo === 'data') {
    const d = new Date(ctx.now);
    const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
    return so(['responde.data'], { data: `${d.getDate()} de ${MESES[d.getMonth()]}`, semana: ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'][d.getDay()] });
  }
  if (rotulo === 'lembrar' && consulta) {
    const g = montarGrafo(s, ctx.now);
    const r = responderConsulta(g, consulta, ctx.now);
    traco.push(`consulta: ${consulta.tipo} → ${r.grupo} (${r.provas.length} provas: ${r.provas.slice(0, 3).map((x) => `${x.s} ${x.p} ${x.o} [${x.fonte}]`).join('; ')})`);
    return so([r.grupo, r.grupo.startsWith('sabe.nada') ? 'sabe.nada' : 'dela.sabe'], r.vars as Vars);
  }

  // 5b. "e comida?" logo depois de "qual sua cor favorita?" / "e de sol?" depois de "você gosta de chuva?":
  // a pergunta continua, só troca o objeto
  {
    const ela = ultimoDela(mc, ctx.now, s.falou);
    const g = ela?.ditos?.at(-1)?.g ?? '';
    const e = /^e (?:(?:a|o|de|da|do|sua|seu|tua|teu) )?([a-z]{2,20})\??$/.exec(t.tokens.filter((w) => !w.startsWith('<')).join(' '));
    if (e && ctx.now - s.falou < 5 * MIN) {
      const tema = g.startsWith('dela.') ? temaPeloNome(e[1]!) : null;
      if (tema && banco().falas[`dela.${tema}`]) {
        traco.push(`seguimento: "e ${e[1]}?" continua a pergunta de favorito (dela.${tema})`);
        return so([`dela.${tema}`]);
      }
      if (g.startsWith('opiniao.')) {
        const q = perguntaSobreEla(`voce gosta de ${e[1]}?`);
        if (q?.tipo === 'gosto') {
          const op = opiniaoDe(q.coisa, s.memoria.fatos);
          traco.push(`seguimento: "e ${e[1]}?" continua a pergunta de gosto (${op})`);
          return so([`opiniao.${op}`], { coisa: q.coisa });
        }
      }
    }
  }
  // 5b2. "obrigado por estar aqui" no meio de um assunto pesado: nada de "de nada, eu sou boa nisso"
  if (rotulo === 'obrigado' && assuntoRecente(s.memoria.cerebro, ctx.now, 10 * MIN).some((i) => PESADOS.has(i))) {
    traco.push('agradeceu no meio de um assunto pesado');
    return { ...so(['conversa.obrigado.junto']), intencao: 'obrigado' };
  }
  // 5c. pergunta sobre o mundo ("o que é um buraco negro?"): ela não tem enciclopédia e não finge que tem
  const naoSoube = ctx.now - s.falou < 5 * MIN && !!ultimoDela(s.memoria.cerebro, ctx.now, s.falou)?.ditos?.some((d) => d.g === 'conversa.naosei');
  const saber = rotulo.startsWith('cmd.') && conf >= 0.6 ? null : perguntaDeSaber(t) ?? (naoSoube ? outraPerguntaDeSaber(t) : null);
  if (saber && !consulta && !['conta', 'converter', 'datas', 'data', 'hora'].includes(rotulo) && (conf < 0.9 || ['sobre_ela', 'eco', 'pergunta', 'capacidades', 'quem', 'lembrar'].includes(rotulo))) {
    traco.push(`pergunta sobre o mundo: "${saber}" (não sei, e não invento)`);
    return { ...so(['conversa.naosei', 'conversa.pergunta'], { assunto: saber }), intencao: 'naosei' };
  }

  // 6. conversa: o motor de sempre, com a intenção que o modelo achou
  const dica: Intencao | undefined = SOCIAIS.has(rotulo) || rotulo.startsWith('papo.') ? (rotulo as Intencao) : undefined;
  // o modelo achou "eco" mas o sentimento é forte: dá a ela a emoção certa
  let dicaFinal = dica;
  if (!dica && rotulo === 'eco' && regra === 'eco' && sent.forca >= 0.45) {
    dicaFinal = sent.valencia <= -0.5 ? (sent.dominante === 'raiva' ? 'mau' : sent.dominante === 'cansaco' ? 'cansaco' : 'triste') : sent.valencia >= 0.5 ? 'feliz' : undefined;
    if (dicaFinal) traco.push(`o sentimento decidiu: ${dicaFinal}`);
  }
  // ela perguntou o nome e veio "Pedro": é o nome (a rede lê "pedro" como "perdão")
  if (s.memoria.espera === 'nome' && /^\p{Lu}\p{Ll}{1,19}( \p{Lu}\p{Ll}{1,19})?[.!]?$/u.test(msg.trim())) {
    traco.push('ela esperava o nome e veio um nome');
    dicaFinal = 'eco';
    escuta = false;
  }
  if (escuta) traco.push('escuto: espelho ou um "continua", sem chutar assunto');
  // o assunto seguindo: pela regra (a rede não achou nada) ela só acompanha; com a rede de acordo, às vezes
  const segueAqui = segue && dicaFinal === assunto && !escuta ? true : peloAssunto && recente?.i === rotulo && dicaFinal === rotulo ? 'talvez' as const : undefined;
  const r = responder(s, msg, ctxFala, dicaFinal || escuta ? { ...(dicaFinal ? { intencao: dicaFinal } : {}), escuta, ...(segueAqui ? { segue: segueAqui } : {}) } : undefined);
  let st = r.estado;
  const mc2 = { ...st.memoria.cerebro, social: [...st.memoria.cerebro.social, ctx.now].slice(-30) };
  if (r.intencao === 'amor') mc2.declaracaoEm = ctx.now;
  st = comMc(st, mc2);
  st = crescer(st, {
    vinculo: 0.05 + (r.aprendeu && !r.aprendeu.repetido ? 0.4 : 0) + (r.intencao === 'amor' ? 0.5 : 0),
    consciencia: r.intencao === 'real' || r.intencao === 'quem' ? 2.5 : r.intencao === 'provoca' ? 1.2 : r.intencao === 'rejeicao' || r.intencao === 'desinstalar' ? 1.5 : 0,
  });
  if (r.aprendeu) traco.push(`aprendi: ${r.aprendeu.tipo} = ${r.aprendeu.valor}${r.aprendeu.repetido ? ' (já sabia)' : ''}`);
  // memória por significado: isto parece algo que a pessoa disse outro dia (mesmo sem palavra em comum)?
  let falaFinal = r.fala;
  if (falaFinal && !r.aprendeu && !/\?\s*$/.test(falaFinal.texto) && (LEMBRA_PARECIDO.has(r.intencao) || r.intencao.startsWith('papo.')) && ctx.rand() < 0.4) {
    const l = lembrancaParecida(st, t, ctx.now);
    if (l) {
      const humor2 = humorDe(st, ctx.now, ctx.intensidade);
      const f = falaDe(['lembra.parecido'], st, humor2, ctx, { ...baseVars(st, ctx), frase: l.frase, quando: l.quando });
      if (f) {
        traco.push(`lembrei de algo parecido (${(l.nota * 100).toFixed(0)}% de sentido em comum): "${l.frase}"`);
        falaFinal = { ...falaFinal, texto: `${falaFinal.texto} ${f.texto}` };
        st = lembrar(st, f);
      }
    }
  }
  // a frase tinha cara de compromisso, mas não pedia: o botão deixa a pessoa decidir
  if (falaFinal && oferece) falaFinal = { ...falaFinal, opcoes: [oferece, ...(falaFinal.opcoes ?? []).slice(0, 1)] };
  traco.push(`motor: ${r.intencao} → ${r.fala?.id ?? 'silêncio'}`);
  return { ...r, fala: falaFinal, estado: st, acao: null, intencao: rotulo, confianca: conf, decisao: null, pedido: null, traco };
}

// ------------------------------------------------------------------ conta em sequência

/** A última integral/derivada/limite que ela fez (até 5 minutos), para "e a derivada?", "e de 0 a 3?". */
function ultimoCalculo(s: AnimaState, now: number): UltimoCalculo | null {
  if (now - s.falou > 5 * MIN) return null;
  const ela = ultimoDela(s.memoria.cerebro, now, s.falou);
  for (const d of [...(ela?.ditos ?? [])].reverse()) {
    const u = ultimoCalculoDe(d.ref);
    if (u) return u;
  }
  return null;
}

/**
 * "quanto é 15 vezes 23?" → "e se dividir por 5?": a conta continua do último resultado
 * que ela deu (até 5 minutos depois). Só frases que começam com "e".
 */
function continuarConta(s: AnimaState, dob: string, now: number): ReturnType<typeof calcular> {
  const ela = ultimoDela(s.memoria.cerebro, now, s.falou);
  const d = ela?.ditos?.at(-1);
  const ant = d?.g === 'responde.conta' ? d.ref?.resultado : undefined;
  if (typeof ant !== 'number' || now - s.falou > 5 * MIN) return null;
  const m = /^e\s+(?:se\s+)?(?:eu\s+)?(?:(?:a|o)\s+)?(.+?)\s*\??$/.exec(dob.trim());
  if (!m) return null;
  const resto = m[1]!
    .replace(/\b(dividir|dividisse|divido|divide)\b/g, 'dividido')
    .replace(/\b(multiplicar|multiplicasse|multiplico|multiplica)( por)?\b/g, 'vezes')
    .replace(/\b(somar|somasse|somo|soma|adicionar|adicionasse|juntar)( com| a)?\b/g, 'mais')
    .replace(/\b(tirar|tirasse|tiro|subtrair|subtraisse|diminuir|diminuisse)( de)?\b/g, 'menos');
  const pre = /^(metade|dobro|triplo|raiz|raiz quadrada|quadrado|cubo)$/.test(resto) ? `${resto} de ${ant}` : `${ant} ${resto}`;
  return calcular(pre);
}

// ------------------------------------------------------------------ memória por significado

/** Quando o que a pessoa conta pode lembrar algo de outro dia. */
const LEMBRA_PARECIDO = new Set(['eco', 'desabafo', 'triste', 'mau', 'cansaco', 'feliz', 'conquistei', 'trabalho', 'treino', 'fome', 'sono', 'tedio', 'saudade']);
/** Semelhança mínima de sentido (cosseno no espaço do professor) para ela ligar duas frases. */
export const PARECIDO = 0.84;

const DIAS_SEMANA = ['no domingo', 'na segunda', 'na terça', 'na quarta', 'na quinta', 'na sexta', 'no sábado'];
const diaCivil = (ms: number) => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

/** "ontem", "na terça", "semana passada", "dia 12/10". */
export function quandoFoiDito(at: number, now: number): string {
  const dias = Math.round((diaCivil(now) - diaCivil(at)) / 864e5);
  if (dias <= 0) return 'hoje mais cedo';
  if (dias === 1) return 'ontem';
  if (dias === 2) return 'anteontem';
  if (dias < 7) return DIAS_SEMANA[new Date(at).getDay()]!;
  if (dias < 14) return 'semana passada';
  const d = new Date(at);
  return `dia ${d.getDate()}/${d.getMonth() + 1}`;
}

/**
 * A frase guardada (de outro dia) mais perto em SENTIDO da mensagem atual,
 * pela cabeça de significado da rede. null sem rede, sem frase ou abaixo de `PARECIDO`.
 */
export function lembrancaParecida(s: AnimaState, t: Texto, now: number): { frase: string; quando: string; nota: number } | null {
  const v = sentido(t);
  if (!v) return null;
  const hoje = diaCivil(now);
  const lx = lexicoBase();
  const atual = dobrar(t.original);
  let melhor: { t: string; at: number } | null = null;
  let nota = 0;
  for (const fr of s.memoria.fatos.frases) {
    if (diaCivil(fr.at) === hoje || dobrar(fr.t) === atual || fr.t.split(' ').length < 3) continue;
    const w = sentido(normalizar(fr.t, lx));
    if (!w) continue;
    const c = semelhanca(v, w);
    if (c > nota) [nota, melhor] = [c, fr];
  }
  if (!melhor || nota < PARECIDO) return null;
  const x = melhor.t.replace(/\s+/g, ' ').trim();
  return { frase: x.length > 80 ? `${x.slice(0, 77).replace(/\s+\S*$/, '')}…` : x, quando: quandoFoiDito(melhor.at, now), nota };
}

// ------------------------------------------------------------------ várias intenções numa mensagem

/** Intenções que abrem a mensagem e merecem resposta curta antes do resto ("oi! me lembra de..."). */
const ABERTURA = new Set(['saudacao', 'bomdia', 'obrigado', 'desculpa', 'amor', 'saudade', 'elogio', 'risada', 'concorda', 'espanto', 'sim', 'nao', 'estoubem', 'tchau', 'sono']);

/**
 * Divide a mensagem em orações que podem ter intenções diferentes: frases
 * (. ! ? ;), e vírgula ou "e"/"aí"/"mas" quando os dois lados têm corpo.
 * Nunca divide uma ordem no meio ("marca dentista amanhã e me lembra às 9"
 * vira duas ordens; "coloca arroz e feijão na lista" não divide: "feijão na
 * lista" sozinho não é ordem, e quem decide isso é a classificação de cada parte).
 */
export function segmentar(msg: string): string[] {
  // "sim, não vivo sem" é uma resposta só: o sim/não com vírgula fica junto da justificativa
  const base = msg.replace(/\s+/g, ' ').trim().replace(/^(sim|s|não|nao|n|claro|aham|uhum|nem|talvez|acho que sim|acho que não|acho que nao)\s*,\s+/i, '$1\u0001 ');
  if (base.length < 6) return [base.replace('\u0001', ',')];
  const frases = base.split(/(?<=[.!?;])\s+(?=\S)/).flatMap((f) => f.split(/,\s+(?=(?:e |mas |aí |ai |agora |depois |e aí |e ai )?\S)/i))
    .flatMap((f) => f.split(/\s+(?=(?:e (?:me |depois |também |tambem |aí |ai )|aí me |ai me |mas (?:me |e )))/i))
    .map((x) => x.trim()).filter(Boolean);
  // junta pedaço sem corpo ao vizinho (uma palavra só fica sozinha se for oi, valeu, sim...)
  const out: string[] = [];
  for (const f of frases) {
    const palavras = f.split(' ').length;
    const sozinha = /^(oi+|ola|olá|opa|ei+|eai|e aí|e ai|salve|bom dia|boa tarde|boa noite|valeu|obrigad[oa]|vlw|sim|não|nao|kk+|haha+|nossa|sério\?*|serio\?*|desculpa|te amo)[!?.,]*$/i.test(f);
    if (out.length && palavras < 2 && !sozinha) out[out.length - 1] = `${out[out.length - 1]} ${f}`;
    else out.push(f);
  }
  return out.slice(0, 4).map((x) => x.replace('\u0001', ','));
}

const peso = (r: Pensamento): number => (r.acao ? 3 : r.intencao.startsWith('cmd.') ? 2.5 : ABERTURA.has(r.intencao) ? 0.5 : r.intencao === 'eco' ? 0.2 : 1);

/**
 * O pensamento inteiro de uma mensagem. Se ela tem mais de uma intenção
 * ("oi! tô cansado. me conta uma piada"), cada oração é pensada em ordem (a
 * memória do diálogo passa de uma para a outra: "tô bem, e você?" funciona) e
 * as falas se juntam. A crise olha a mensagem inteira, sempre primeiro.
 */
const RESPOSTA_CURTA = /^(sim|nao|ok|beleza|pois e|pois)$/;

export function pensar(estado: AnimaState, msg0: string, ctx: CtxCerebro): Pensamento {
  // marcador no começo ("calma, é só uma colega", "cara, ..."): a frase é o resto
  const lx0 = lexicoBase();
  const p0 = segmentar(msg0);
  // (nunca "sim"/"não"/"ok": esses respondem a ela, e com pendência aberta a frase vai inteira)
  const corta = p0.length >= 2 && !estado.memoria.cerebro.pendente && soMarcador(normalizar(p0[0]!, lx0)) && !RESPOSTA_CURTA.test(normalizar(p0[0]!, lx0).tokens.join(' ')) && intencaoDe(msg0) !== 'crise';
  const msg = corta ? msg0.slice(msg0.indexOf(p0[1]!)) : msg0;
  const partes = msg === msg0 ? p0 : segmentar(msg);
  if (partes.length < 2 || intencaoDe(msg) === 'crise' || estado.memoria.cerebro.pendente || atividadeAtual(estado, ctx.now)) return pensarUm(estado, msg, ctx);
  // as intenções de cada parte (a rede é barata: ~20 ms por parte)
  const lx = lexicoBase();
  const rotulos = partes.map((p) => {
    if (soMarcador(normalizar(p, lx))) return { r: 'eco', p: 0 };
    const pv = ctx.modelo === undefined ? classificar(normalizar(p, lx)) : classificar(normalizar(p, lx), ctx.modelo, null);
    return pv ? { r: pv.rotulo, p: pv.p } : { r: intencaoDe(p), p: 0.5 };
  });
  const distintas = new Set(rotulos.filter((x) => x.p >= 0.5 && x.r !== 'eco').map((x) => x.r));
  // uma intenção só (ou partes sem certeza nenhuma): a mensagem inteira, como sempre
  if (distintas.size < 2) return pensarUm(estado, msg, ctx);
  const rs: Pensamento[] = [];
  const ditas: string[] = [];
  let s = estado;
  for (let i = 0; i < partes.length; i++) {
    const x = rotulos[i]!;
    // parte vaga no meio de partes fortes não ganha resposta própria
    if ((x.r === 'eco' || x.p < 0.35) && rs.length) continue;
    const r = pensarUm(s, partes[i]!, ctx);
    s = r.estado;
    rs.push(r);
    ditas.push(partes[i]!);
  }
  if (!rs.length) return pensarUm(estado, msg, ctx);
  if (rs.length === 1) return rs[0]!;
  const comFala = rs.filter((r) => r.fala);
  const principal = [...rs].sort((a, b) => peso(b) - peso(a))[0]!;
  const acoes = rs.flatMap((r) => [...(r.acao ? [r.acao] : []), ...(r.acoes ?? [])]);
  const texto = comFala.map((r) => r.fala!.texto).join(' ');
  const fala = principal.fala ? { ...principal.fala, texto, opcoes: rs.at(-1)!.fala?.opcoes ?? principal.fala.opcoes } : comFala.at(-1)?.fala ?? null;
  const traco = rs.flatMap((r, i) => [`── parte ${i + 1}: "${ditas[i]}"`, ...r.traco]);
  traco.unshift(`a mensagem tem ${rs.length} intenções: ${rs.map((r) => r.intencao).join(' + ')}`);
  return { ...principal, estado: s, fala, acao: acoes[0] ?? null, ...(acoes.length > 1 ? { acoes: acoes.slice(1) } : {}), traco };
}

/** A jogada vira pensamento; a história pronta vira nota. */
function daAtividade(j: Jogada, now: number, traco: string[]): Pensamento {
  traco.push(`atividade: ${j.traco}`);
  const st = { ...j.estado, falou: now };
  const acao: Acao | null = j.escrito ? { tipo: 'escreverNota', ...j.escrito } : null;
  return { estado: st, fala: j.fala, acao, intencao: j.intencao, confianca: 1, decisao: null, pedido: null, aprendeu: null, traco, ...(j.voz ? { atividade: j.voz } : {}) };
}

/** "Por quê?": ela explica a última decisão com os fatores mais fortes. */
function explicar(s: AnimaState, ctx: CtxCerebro, traco: string[], rotulo: string, conf: number): Pensamento {
  const humor = humorDe(s, ctx.now, ctx.intensidade);
  const ud = s.memoria.cerebro.ultimaDecisao!;
  const d: Decisao = { desfecho: ud.desfecho, disposicao: 0, fatores: ud.fatores, travessura: null, condicao: null, adiarMs: 0 };
  const ms = motivos(d, 2);
  traco.push(`explico: ${ms.map((m) => m.id).join(' + ')}`);
  const partes: string[] = [];
  const v = baseVars(s, ctx);
  const ini = falaDe([`motivo.intro.${ud.desfecho}`, 'motivo.intro'], s, humor, ctx, v);
  if (ini) partes.push(ini.texto);
  for (const m of ms) {
    const f = escolher(`motivo.${m.id}`, s, humor, ctx, { ...v, ...(m.vars ?? {}) });
    if (f) partes.push(f.texto);
  }
  if (!partes.length) partes.push('porque sim.');
  const fala: Fala = botoes({ id: `motivo#${ms.map((m) => m.id).join('+')}`, texto: partes.join(' '), gesto: ud.desfecho === 'recusa' ? 'olhar' : 'neutro', humor }, ctx);
  return { estado: { ...lembrar(s, fala), falou: ctx.now }, fala, acao: null, intencao: rotulo, confianca: conf, decisao: d, pedido: null, aprendeu: null, traco };
}

/** "O que eu tenho amanhã?" lendo a agenda que o app passou. */
function verAgenda(s: AnimaState, ctx: CtxCerebro, traco: string[], rotulo: string, conf: number, t: Texto): Pensamento {
  const p = entenderPedido('agenda_ver', t, ctxPedido(s, ctx));
  const per = p.args.periodo!;
  const humor = humorDe(s, ctx.now, ctx.intensidade);
  const oc = (ctx.agenda ?? []).filter((o) => o.inicio >= per.de && o.inicio < per.ate).sort((a, b) => a.inicio - b.inicio);
  const lista = (per.rotulo === 'próximo' ? oc.slice(0, 1) : oc.slice(0, 6)).map((o) => `${o.titulo}${o.diaInteiro ? '' : ` (${quando(o.inicio, ctx.now)})`}`);
  traco.push(`agenda ${per.rotulo}: ${oc.length} compromissos`);
  const v = { ...baseVars(s, ctx), periodo: per.rotulo, n: oc.length, lista: lista.join('; ') };
  let f = falaDe(oc.length ? [per.rotulo === 'próximo' ? 'agenda.ver.proximo' : 'agenda.ver', 'agenda.ver'] : ['agenda.ver.vazia'], s, humor, ctx, v);
  const susp = oc.find((o) => /\b(date|encontro|crush|sair com|jantar com|cinema com)\b/i.test(o.titulo));
  const prova = oc.find((o) => /\b(prova|teste|seminário|seminario|apresentação|apresentacao|tcc|simulado)\b/i.test(o.titulo));
  if (f && susp) {
    const x = falaDe(['agenda.ver.suspeito'], s, humor, ctx, { ...v, titulo: susp.titulo });
    if (x) f = { ...f, texto: `${f.texto} ${x.texto}` };
  } else if (f && prova) {
    const x = falaDe(['agenda.ver.prova'], s, humor, ctx, { ...v, titulo: prova.titulo });
    if (x) f = { ...f, texto: `${f.texto} ${x.texto}` };
  }
  if (f) f = botoes(f, ctx);
  return { estado: f ? { ...lembrar(s, f), falou: ctx.now } : s, fala: f, acao: null, intencao: rotulo, confianca: conf, decisao: null, pedido: p, aprendeu: null, traco };
}

// ------------------------------------------------------------------ depois da ação, carinho, adiado

/** Ela comenta o resultado de uma ação (o total do dado, a busca vazia, o que escreveu no mundo). */
export function depoisDaAcao(estado: AnimaState, acao: Acao, r: ResultadoAcao, ctx: AnimaCtx): Reacao {
  const humor = humorDe(estado, ctx.now, ctx.intensidade);
  const v = { ...baseVars(estado, ctx), ...(r.vars ?? {}) };
  let grupos: string[] = [];
  if (!r.ok) grupos = [`falhou.${acao.tipo}`, 'falhou'];
  else switch (acao.tipo) {
    case 'dado': grupos = acao.teatro ? ['feito.dado.teatro'] : v.critico === 'max' ? ['feito.dado.critico', 'feito.dado'] : v.critico === 'min' ? ['feito.dado.falha', 'feito.dado'] : ['feito.dado']; break;
    case 'moeda': grupos = acao.dela ? ['feito.moeda.dela', 'feito.moeda'] : ['feito.moeda']; break;
    case 'buscar': grupos = v.n === 0 ? ['feito.buscar.nada'] : []; break;
    case 'mundo': grupos = ['feito.mundo']; break;
    case 'agenda': grupos = acao.estudo.length ? ['feito.agenda.estudo'] : []; break;
    default: grupos = [];
  }
  if (!grupos.length) return { estado, fala: null };
  if (v.erro === undefined && r.erro) v.erro = r.erro;
  const f = falaDe(grupos, estado, humor, ctx, v);
  if (!f) return { estado, fala: null };
  const fala = botoes(temperar(f, ctx), ctx);
  return { estado: { ...lembrar(estado, fala), falou: ctx.now }, fala };
}

/** Ela fez carinho nela: conta para a vontade e cumpre uma negociação que pedia carinho. */
export function registrarCarinho(estado: AnimaState, ctx: CtxCerebro): Pensamento | null {
  let s = comMc(estado, { ...estado.memoria.cerebro, carinhoEm: ctx.now });
  s = crescer(s, { vinculo: 0.3 });
  const pend = s.memoria.cerebro.pendente;
  if (pend?.tipo !== 'negocia' || pend.condicao !== 'carinho') return { estado: s, fala: null, acao: null, intencao: 'carinho', confianca: 1, decisao: null, pedido: null, aprendeu: null, traco: [] };
  const traco = ['condição "carinho" cumprida com a mão'];
  const t = normalizar('', lexicoBase());
  const r = agir(comMc(s, { ...s.memoria.cerebro, pendente: null }), pend.pedido, t, sentimento(t), ctx, traco, 'cumpre');
  const humor = humorDe(r.estado, ctx.now, ctx.intensidade);
  const f = falaDe(['ordem.condicao.carinho', 'ordem.condicao'], r.estado, humor, ctx, { ...baseVars(r.estado, ctx), ...varsDoPedido(pend.pedido, ctx.now) });
  return { ...r, fala: f && r.fala ? { ...r.fala, texto: `${f.texto} ${r.fala.texto}` } : r.fala ?? f };
}

/** O pedido adiado venceu: ela faz. */
export function cumprirAdiado(estado: AnimaState, ctx: CtxCerebro): Pensamento | null {
  const pend = estado.memoria.cerebro.pendente;
  if (pend?.tipo !== 'adiado' || ctx.now < pend.ate) return null;
  const traco = ['o tempo do adiado acabou'];
  const t = normalizar('', lexicoBase());
  const r = agir(comMc(estado, { ...estado.memoria.cerebro, pendente: null }), pend.pedido, t, sentimento(t), ctx, traco, 'cumpre');
  const humor = humorDe(r.estado, ctx.now, ctx.intensidade);
  const f = falaDe(['ordem.adiado_feito'], r.estado, humor, ctx, { ...baseVars(r.estado, ctx), ...varsDoPedido(pend.pedido, ctx.now) });
  return { ...r, fala: f ?? r.fala };
}

/** Quanto ela quer ficar quieta ainda (silêncio pedido). */
export const quietaAte = (s: AnimaState): number => s.memoria.cerebro.quietaAte;

export type { GeneroEscrito, MundoInfo, EscritoMundo };
