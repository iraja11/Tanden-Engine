/*
 * A leitura: o que a pessoa está FAZENDO com a frase, além do assunto.
 *
 * A rede diz a intenção mais provável, mas sempre diz alguma — mesmo quando a
 * frase não é nenhuma das 166 que ela conhece. Era daí que vinham as respostas
 * "nada a ver": "meu professor passou uma lista enorme" virava lembrete (36%),
 * "o final é muito doido" virava trânsito (68%), "tô pensando em trocar de
 * curso" virava treino. Esta camada confere o palpite com a própria frase:
 *
 * - `pede`: a frase tem forma de pedido (imperativo, "me lembra", "pode...",
 *   "quero que você..."). Ordem só se cumpre com pedido — ou com uma frase
 *   telegráfica sem verbo nenhum ("dentista amanhã 15h").
 * - `relata`: a frase conta algo (verbo no passado, "tô pensando", "tenho
 *   prova", "ela tá internada"). Relato sem pedido nunca vira ordem.
 * - `temAncora`: os assuntos (`papo.*` e os temas antigos como fome e treino)
 *   têm palavras próprias na gramática. Sem nenhuma delas na frase e com a rede
 *   em dúvida, o assunto foi chute.
 * - `perguntaDeSaber`: "o que é um buraco negro?", "quem descobriu o Brasil?":
 *   pergunta sobre o mundo, que ela não sabe responder (e não deve fingir).
 */
import { GRAMATICA } from './corpus';
import { dobrar, normalizar, radical, type Texto } from './texto';

// ------------------------------------------------------------------ pedido e relato

/** Verbos no imperativo (e as formas que a gente usa como imperativo) que abrem um pedido a ela. */
const IMPERATIVOS = new Set(`
coloca coloque poe ponha bota bote marca marque agenda agende anota anote escreve escreva cria crie faz faca abre abra fecha feche
busca busque procura procure acha ache pesquisa pesquise mostra mostre lembra lembre avisa avise toca toque liga ligue desliga desligue
muda mude troca troque apaga apague deleta delete remove remova tira tire cancela cancele para pare inicia inicie comeca comece roda rode
sorteia sorteie rola role joga jogue fica fique cala silencia dorme durma sincroniza sincronize salva salve adiciona adicione inclui inclua
programa programe define defina ativa ative desativa desative aumenta aumente diminui diminua abaixa abaixe sobe suba confere confira
checa cheque traduz traduza calcula calcule converte converta manda mande envia envie acorda acorde cobra cobre ajuda ajude deixa deixe
chama chame bloqueia bloqueie esconde esconda vai va volta volte guarda guarde agende passa passe tranca tranque registra registre
cronometra conte
`.split(/\s+/).filter(Boolean));

/** Pedidos com verbo auxiliar: "pode marcar", "consegue achar", "quero que você...". */
const MODAIS = /\b(pode|poderia|podia|consegue|conseguiria|da para|tem como|quero que|queria que|preciso que|gostaria que|bora|vamos|me ajuda a|faz o favor de|por favor|pfv|pf)\b/;

/** "me lembra", "me avisa", "me mostra"... (o "me" antes de verbo no passado é relato: "me chamou"). */
const ME_VERBO = /\bme (lembra|lembre|avisa|avise|mostra|mostre|da|de|ajuda|ajude|manda|mande|acorda|acorde|cobra|cobre|fala|conta|diz|chama|chame|coloca|bota|poe|passa|leva|traz|deixa|faz|abre|toca|tira)\b/;

/** Sinais de que a pessoa está contando algo (estado, rotina, o que aconteceu). */
const RELATO_PALAVRAS = new Set(`
estou esta estao estava estive tava fui foi fomos foram era eram tenho tinha tive sei sabia acho achei penso pensei
fiquei ficou esqueci lembrei consegui perdi ganhei comprei vi assisti li passei passou chamou disse falou
sao eh
`.split(/\s+/).filter(Boolean));

/** Verbo no pretérito (perfeito ou imperfeito) pela terminação, com tamanho para não pegar "vou", "sou", "meu". */
const PASSADO = /^[a-z]{3,}(ei|ou|eu|iu|amos|aram|eram|iram|ava|avam|iam)$/;
/** Palavras com essas terminações que não são verbo no passado. */
const NAO_PASSADO = new Set(['estou', 'museu', 'chapeu', 'europeu', 'trofeu', 'adeus', 'deus', 'ateu', 'judeu', 'reu', 'pneu', 'seu', 'meu', 'teu', 'ceu', 'breu', 'agora', 'outrou', 'show', 'oitava', 'lava', 'trava', 'cava', 'fava', 'java', 'uva', 'nova', 'prova', 'escova', 'cova', 'ova', 'dia', 'tia', 'via', 'pia', 'guia', 'mania', 'magia', 'energia', 'alegria', 'agonia', 'familia', 'academia', 'padaria', 'farmacia', 'policia', 'noticia', 'avia', 'bahia', 'maria', 'sofia', 'julia', 'lucia', 'anaia']);

/** Interjeições e marcadores que, sozinhos, nunca são ordem ("calma, é só uma colega"). */
export const MARCADORES = new Set(['calma', 'pera', 'peraí', 'perai', 'espera', 'olha', 'tipo', 'cara', 'mano', 'enfim', 'entao', 'bom', 'ah', 'nossa', 'vixe', 'eita', 'poxa', 'pois', 'pois e', 'serio', 'ue', 'ne', 'oxe', 'aff', 'affs', 'putz', 'caramba', 'gente', 'sim', 'nao', 'ok', 'beleza']);

const VOCATIVOS = /^((oi|ei|eai|e ai|ola|hey)\s+)?(anima|amor|linda|lindinha|princesa|dona|mamae|bb|bebe|vida|meu bem|querida|moca)\b[\s,]*/;

/** As palavras da frase sem os vocativos do começo. */
function palavras(t: Texto): string[] {
  const f = t.tokens.join(' ').replace(VOCATIVOS, '');
  return f.split(' ').filter((w) => w && !w.startsWith('<'));
}

/** Imperativos que não se confundem com outra coisa: valem em qualquer ponto ("tenho prova dia 2, coloca no calendário"). */
const IMPERATIVOS_SEGUROS = new Set(`
coloca coloque poe ponha bota bote marque agende anota anote escreva cria crie abra feche busque procure pesquise mostre lembre avise
desliga desligue apaga apague deleta delete remova cancela cancele sincroniza sincronize salva salve adiciona adicione inclua
registra registre guarda guarde silencia
`.split(/\s+/).filter(Boolean));

/** "onde eu anotei...?", "cadê a nota...?": pergunta de quem quer que ela ache. */
const PERGUNTA_DE_BUSCA = /^(onde|cade|qual nota|que nota|em que nota)\b/;

/** A frase tem forma de pedido a ela? */
export function pede(t: Texto): boolean {
  const ws = palavras(t);
  if (!ws.length) return false;
  const f = ws.join(' ');
  if (IMPERATIVOS.has(ws[0]!) || (ws[0] === 'me' && ws[1] && IMPERATIVOS.has(ws[1]))) return true;
  if (ws.some((w) => IMPERATIVOS_SEGUROS.has(w))) return true;
  return MODAIS.test(f) || ME_VERBO.test(f) || PERGUNTA_DE_BUSCA.test(f);
}

/** Pergunta de opinião ou hipótese ("você acha que…", "será que…", "e se…"): conversa, nunca ordem. */
const OPINIAO = /^(voce|vc|tu)? ?(acha|achas|acredita) (que|q)\b|^(sera|seria) (que|q)\b|^e se\b|^como seria\b|^(eh|e) possivel\b|^existe\b/;
export function opiniao(t: Texto): boolean {
  return OPINIAO.test(palavras(t).join(' '));
}

/** A frase conta alguma coisa (passado, estado, o que tem pela frente)? */
export function relata(t: Texto): boolean {
  const ws = palavras(t);
  return ws.some((w) => RELATO_PALAVRAS.has(w) || (PASSADO.test(w) && !NAO_PASSADO.has(w)));
}

/** É só um marcador ("calma", "pera", "tipo")? */
export const soMarcador = (t: Texto): boolean => {
  const ws = palavras(t);
  return ws.length > 0 && ws.length <= 2 && MARCADORES.has(ws.join(' ')) || (ws.length === 1 && MARCADORES.has(ws[0]!));
};

/** Ordens que são registro do que você fez ("bebi água"): o relato é o próprio pedido. */
const REGISTRO = new Set(['cmd.agua']);
/** Ordens caras de errar (ela fica 45 minutos calada): só com a palavra do assunto, mesmo com a rede certa. */
const SO_COM_ANCORA = new Set(['cmd.calar']);

/**
 * Ordem que não deveria ser cumprida: a frase conta algo e não pede nada
 * ("meu amigo me chamou pra jogar mas tenho prova sexta"), ou é um marcador solto.
 * Frases telegráficas sem verbo ("prova de cálculo quinta às 10") continuam ordens.
 * As de registro precisam da palavra-assunto (água, copo) quando a rede hesita.
 */
export function ordemSemPedido(rotulo: string, t: Texto, conf: number): boolean {
  if (soMarcador(t)) return true;
  // "você acha que dá pra voltar no tempo?" é opinião, não ordem ("dá pra" ali não pede nada)
  if (opiniao(t)) return true;
  if (SO_COM_ANCORA.has(rotulo) && !temAncora(rotulo, t, true)) return true;
  if (REGISTRO.has(rotulo)) return conf < 0.8 && !temAncora(rotulo, t, true);
  return relata(t) && !pede(t);
}

// ------------------------------------------------------------------ âncoras dos assuntos

/** Intenções de forma (como a pessoa fala, não sobre o quê): não precisam de palavra-assunto. */
const DE_FORMA = /^(cmd\.|contrato\.|capricho\.)|^(eco|fato|sim|nao|concorda|espanto|risada|esclarecer|corrige|porque|insistir|repetir|desfazer|contamais|etu|curto|saudacao|bomdia|boanoite|tchau|obrigado|desculpa|elogio|amor|xingar|provoca|rejeicao|crise|pergunta|conta|converter|datas|data|hora|lembrar|sobre_ela|quem|real|opiniaogeral|humordela|comovai|estoubem|perguntame|surpresa|capacidades|jogar|presenca|desinstalar|rotina|triste|mau|feliz|cansaco|desabafo|conquistei|papo\.verdade)$/;

/** Uma palavra aparece na gramática de mais intenções que isso: é comum demais para ser âncora. */
const MAX_INTENCOES = 6;
/** Palavras comuns demais em qualquer conversa para dizer o assunto (mesmo que a gramática use pouco). */
const MINUSCULAS = new Set(`
ela ele elas eles para com uma umas uns que por mais muito voce estou esta minha meu tem isso esse essa aqui agora hoje quero nao sim mim comigo tudo nada
como qual quando onde quem porque pra sobre tambem ainda so ser ter fazer vai vou foi ficar dele dela seu sua mas dois duas tres quatro mil
ontem amanha tarde noite manha dia dias semana lado outro outra outros jeito nenhum nenhuma embora indo viu vejo ver vi acabei terminei
consegui consigo pegar peguei parado parada horrivel bom boa ruim coisa coisas vez vezes sempre nunca depois antes cedo logo
`.split(/\s+/).filter(Boolean));

/**
 * A palavra-núcleo de um assunto que a contagem descarta por aparecer em muitas intenções
 * ("jogo" está em jogar, futebol, atividades...), mas que sozinha já diz o assunto.
 */
const NUCLEO: Record<string, string[]> = {
  'papo.videogame': ['jogo', 'jogos', 'game', 'games', 'fase', 'boss', 'zerei', 'zerar', 'console', 'controle'],
  'papo.semana': ['sexta', 'sextou', 'segunda', 'domingo', 'semana'],
  'papo.boba': ['boba', 'bobo', 'bobinha', 'pateta', 'tonta', 'doida', 'doidinha', 'maluca'],
  'papo.fracasso': ['demitido', 'demitida', 'despedido', 'despedida', 'desempregado', 'desempregada', 'servico'],
  'papo.filosofia': ['mundo', 'sentido'],
  'papo.gostademim': ['gosta', 'gostar', 'ama', 'amo', 'amar', 'amor', 'adoro', 'importante', 'favorito'],
  'papo.corpo': ['dormir', 'dorme', 'comer'],
  'papo.luto': ['morreu', 'morte', 'faleceu', 'falecimento', 'luto', 'velorio', 'enterro', 'sacrificar', 'resistiu'],
};

let ancoras: Map<string, Set<string>> | null = null;

/** As palavras-assunto de cada intenção, tiradas da gramática (radicais que poucas intenções usam). */
export function ancorasDasIntencoes(): Map<string, Set<string>> {
  if (ancoras) return ancoras;
  const porIntencao = new Map<string, Set<string>>();
  const df = new Map<string, number>();
  for (const [rotulo, modelos] of Object.entries(GRAMATICA)) {
    const rs = new Set<string>();
    for (const m of modelos) {
      const plano = m.replace(/\{[^}]*\}/g, ' ').replace(/[()[\]|*?!.,;:]/g, ' ');
      for (const w of normalizar(plano).tokens) {
        const r = radical(w);
        if (r.length >= 3 && !w.startsWith('<') && !MINUSCULAS.has(w)) rs.add(r);
      }
    }
    porIntencao.set(rotulo, rs);
    for (const r of rs) df.set(r, (df.get(r) ?? 0) + 1);
  }
  ancoras = new Map([...porIntencao].map(([k, rs]) => [k, new Set([...rs].filter((r) => (df.get(r) ?? 0) <= MAX_INTENCOES))]));
  for (const [k, ws] of Object.entries(NUCLEO)) {
    const a = ancoras.get(k);
    if (a) for (const w of ws) a.add(radical(w));
  }
  return ancoras;
}

/** A intenção é de assunto (precisa de palavra-assunto na frase)? */
export const deAssunto = (rotulo: string): boolean => !DE_FORMA.test(rotulo) && (ancorasDasIntencoes().get(rotulo)?.size ?? 0) > 0;

/** A frase tem alguma palavra-assunto da intenção? Intenções de forma sempre têm. */
export function temAncora(rotulo: string, t: Texto, mesmoDeForma = false): boolean {
  if (!mesmoDeForma && !deAssunto(rotulo)) return true;
  const a = ancorasDasIntencoes().get(rotulo);
  if (!a?.size) return true;
  // "sexta-feira" vale como "sexta"
  return t.tokens.flatMap((w) => (w.includes('-') ? [w, ...w.split('-')] : [w])).some((w) => {
    if (!w || w.startsWith('<') || MINUSCULAS.has(w)) return false;
    const r = radical(w);
    if (a.has(r)) return true;
    // o radical é leve: "assisti" e "assistir" (assist) têm de se encontrar
    if (r.length < 5) return false;
    for (const x of a) if (x.length >= 5 && (r.startsWith(x) || x.startsWith(r))) return true;
    return false;
  });
}

// ------------------------------------------------------------------ perguntas sobre o mundo

const SOBRE_ELA_OU_VOCE = /\b(voce|vc|tu|te|ti|sua|seu|teu|tua|contigo|anima|eu|meu|minha|mim|comigo|a gente|nos|nosso|nossa)\b/;

/**
 * "o que é um buraco negro?", "como funciona a internet?", "quem descobriu o Brasil?":
 * uma pergunta de conhecimento geral. Devolve o assunto, ou null.
 * Perguntas sobre ela, sobre você ou sobre a conversa não contam.
 */
export function perguntaDeSaber(t: Texto): string | null {
  // "sabe o que é fotossíntese?", "você sabe me dizer quem inventou o rádio?"
  const f = t.tokens.filter((w) => !w.startsWith('<')).join(' ').replace(/^(?:(?:voce|vc|ce) )?(?:sabe|sabia|conhece|saberia)(?: me (?:dizer|falar|explicar))? (?=o que|como|quem|por que|qual|quantos?|onde|quando)/, '');
  if (SOBRE_ELA_OU_VOCE.test(f)) return null;
  const m = /^(?:o que (?:e|sao|significa|quer dizer)|como (?:funciona|funcionam|surgiu|surgiram|se faz|faz para|nasceu|e feito|e feita)|quem (?:inventou|descobriu|criou|foi|escreveu|pintou|fundou|ganhou|matou)|por que (?:o|a|os|as) .+ (?:e|sao|fica|ficam|tem)|qual (?:e )?(?:a|o) (?:capital|maior|menor|origem|altura|distancia|populacao|formula|significado) d[eaos]+|quantos? .+ tem (?:o|a|os|as|um|uma)|onde fica|quando (?:foi|aconteceu|surgiu|comecou|acabou|nasceu|morreu))\s+(.{2,60})$/.exec(f);
  if (!m) return null;
  const assunto = m[1]!.replace(/^(um|uma|o|a|os|as)\s+/, '').trim();
  return assunto.length >= 2 && !/^(isso|isto|aquilo|esse|essa|este|esta|ai|la)\b/.test(assunto) ? comoEscreveu(t, assunto) : null;
}

/** O trecho como a pessoa escreveu (com acento: "frança", não "franca"), se as palavras batem; senão o normalizado. */
function comoEscreveu(t: Texto, dobrado: string): string {
  const ws = t.original.split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter(Boolean);
  const alvo = dobrado.split(' ');
  for (let i = 0; i + alvo.length <= ws.length; i++) {
    if (alvo.every((a, k) => dobrar(ws[i + k]!) === a)) return ws.slice(i, i + alvo.length).join(' ').toLowerCase();
  }
  return dobrado;
}

/** "e respiração celular?" logo depois de ela dizer que não sabe: a mesma pergunta, com outro assunto. */
export function outraPerguntaDeSaber(t: Texto): string | null {
  if (!/\?\s*$/.test(t.original)) return null;
  const f = t.tokens.filter((w) => !w.startsWith('<')).join(' ');
  const m = /^e (?:o |a |os |as |da |do |das |dos |de )?([a-z][a-z ]{1,40})$/.exec(f);
  if (!m || m[1]!.split(' ').length > 4 || SOBRE_ELA_OU_VOCE.test(f) || /^(voce|vc|eu|ai|agora|entao|ela|ele|isso|o meu|a minha)\b/.test(m[1]!)) return null;
  return comoEscreveu(t, m[1]!.trim());
}
