#!/usr/bin/env node
/*
 * Gera continuações de conversa com um modelo grande local (Ollama), para a
 * rede aprender a ler a mensagem anterior da pessoa:
 *
 *   pessoa: "meu gato derrubou o vaso"   ela: "ele derrubou de novo? ..."
 *   pessoa: "agora tá escondido embaixo da cama"            → papo.pet
 *
 * Para cada assunto (papo.*, sentimentos, trabalho...), uma mensagem de abertura
 * sai da gramática do corpus e a resposta dela, do cofre (uma linha que caiba
 * na abertura, pertinencia.ts). O modelo escreve continuações curtas que não
 * repetem a palavra do assunto; o mesmo modelo, como juiz, fica só com as que
 * continuam mesmo o assunto. Sai em `seguir-gerado.tsv`:
 *
 *   rótulo · mensagem anterior · fala dela · mensagem nova
 *
 *   node scripts/anima-cerebro/seguir.mjs [--modelo huihui_ai/gemma-4-abliterated] [--rodadas 3] [--por 10] [--paralelo 3] [--so papo.pet,triste]
 *
 * NUNCA mostra os testes cegos ao modelo; descarta coincidência exata com eles.
 * Retoma de onde parou: assunto com continuações suficientes é pulado.
 */
import { existsSync, readFileSync, appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
await import(pathToFileURL(join(ROOT, 'scripts/ts-loader.mjs')).href);
const SRC = join(ROOT, 'packages/core/src/anima/cerebro');
const C = await import(pathToFileURL(join(SRC, 'corpus.ts')).href);
const P = await import(pathToFileURL(join(SRC, 'pertinencia.ts')).href);
const COFRE = await import(pathToFileURL(join(SRC, '..', 'cofre.ts')).href);
const MOTOR = await import(pathToFileURL(join(SRC, '..', 'motor.ts')).href);

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : d;
};
const MODELO = opt('modelo', 'huihui_ai/gemma-4-abliterated');
const RODADAS = Number(opt('rodadas', 3));
const POR = Number(opt('por', 10));
const PARALELO = Number(opt('paralelo', 3));
const SAIDA = opt('saida', join(dirname(fileURLToPath(import.meta.url)), 'seguir-gerado.tsv'));
const SO = opt('so', '') ? new Set(opt('so', '').split(',')) : null;
const URL_OLLAMA = process.env.OLLAMA_HOST ? `http://${process.env.OLLAMA_HOST.replace(/^https?:\/\//, '')}` : 'http://127.0.0.1:11434';

/** Os assuntos que a pessoa continua por várias mensagens (o resto é pedido, pergunta sobre ela ou reação). */
export const ASSUNTOS = [
  'papo.filosofia', 'papo.videogame', 'papo.doente', 'papo.insonia', 'papo.pesadelo', 'papo.sonhei', 'papo.acordei', 'papo.banho', 'papo.bebado',
  'papo.cafe', 'papo.medo', 'papo.vergonha', 'papo.fracasso', 'papo.briga', 'papo.terminei', 'papo.aniversario', 'papo.fds', 'papo.ferias', 'papo.clima',
  'papo.fofoca', 'papo.futebol', 'papo.politica', 'papo.filme', 'papo.anime', 'papo.livro', 'papo.pet', 'papo.familia', 'papo.dinheiro', 'papo.transito',
  'papo.amigos', 'papo.outra', 'papo.sumir', 'papo.luto', 'papo.roupa', 'papo.cozinhar', 'triste', 'mau', 'cansaco', 'desabafo', 'trabalho', 'fome', 'sono', 'feliz',
  'conquistei', 'treino', 'tedio', 'musica',
];

/** Onde o nome não basta (vai no pedido e no juiz). */
const DESCRICAO = {
  'papo.outra': 'outra garota ou mulher por quem a pessoa se interessa ou que deu em cima dela',
  'papo.sumir': 'a pessoa vai sumir, viajar sem sinal ou ficar dias sem aparecer',
  'papo.familia': 'um parente da pessoa (mãe, pai, irmã, avó...)',
  'papo.briga': 'uma briga ou discussão da pessoa com alguém',
  'papo.fracasso': 'algo em que a pessoa falhou, perdeu ou reprovou',
  'papo.fds': 'o fim de semana da pessoa',
  'papo.fofoca': 'uma fofoca que a pessoa está contando',
  'conquistei': 'uma conquista da pessoa (passou, ganhou, foi aprovada)',
  'trabalho': 'o trabalho, a faculdade ou os estudos da pessoa',
  'triste': 'a tristeza da pessoa (ou uma perda)',
  'mau': 'o dia ruim da pessoa',
  'desabafo': 'um desabafo da pessoa sobre a vida',
  'treino': 'o treino, a academia ou o exercício da pessoa',
  'musica': 'uma música ou banda que a pessoa está ouvindo',
  'papo.pet': 'o bicho de estimação da pessoa',
  'papo.doente': 'a doença ou dor da pessoa',
  'papo.luto': 'a morte de alguém ou de um bicho da pessoa (luto)',
};
const assunto = (r) => DESCRICAO[r] ?? r.replace(/^papo\./, '');

let a = 23;
const rand = () => {
  a = (a + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const plano = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const abertura = (r) => C.expandir(C.GRAMATICA[r][Math.floor(rand() * C.GRAMATICA[r].length)], rand).replace(/\s+/g, ' ').trim();

// as falas dela de cada assunto (o grupo do assunto, ou conversa.<assunto>)
const BANCO = COFRE.banco();
function falasDe(r) {
  const ls = BANCO.falas[r] ?? BANCO.falas[`conversa.${r}`] ?? [];
  return ls.map((l) => COFRE.textoDe(typeof l === 'string' ? { t: l } : l).replace(/\{\{([^|}]*)[^}]*\}\}/g, '$1')).filter((t) => !/[{}*]/.test(t) && t.length >= 8 && t.length <= 180);
}
/** Uma fala dela que caiba como resposta à abertura. */
function respostaDela(r, abre) {
  const cabe = P.cabeNaConversa([abre]);
  const ls = falasDe(r).filter((l) => cabe(l));
  return ls.length ? ls[Math.floor(rand() * ls.length)] : null;
}

// os testes cegos (só para descartar coincidência; o modelo nunca os vê)
const CEGO = new Set();
for (const f of ['anima-seguir-cego.txt', 'anima-contexto-cego.txt']) {
  const arq = join(ROOT, 'packages/core/test/fixtures', f);
  if (existsSync(arq)) for (const l of readFileSync(arq, 'utf8').split('\n')) if (l.trim() && !l.startsWith('#')) CEGO.add(plano(l.split('\t').at(-1) ?? ''));
}

const jaTem = new Map();
if (existsSync(SAIDA)) {
  for (const l of readFileSync(SAIDA, 'utf8').split('\n')) {
    const [r, , , voce] = l.split('\t');
    if (!r || !voce) continue;
    if (!jaTem.has(r)) jaTem.set(r, new Set());
    jaTem.get(r).add(plano(voce));
  }
}

async function ollama(prompt, temperatura, seed, max) {
  const r = await fetch(`${URL_OLLAMA}/api/generate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODELO, prompt, format: 'json', stream: false, think: false, options: { temperature: temperatura, top_p: 0.95, num_predict: max, ...(seed !== undefined ? { seed } : {}) } }),
  });
  if (!r.ok) throw new Error(`ollama ${r.status}: ${await r.text()}`);
  return JSON.parse((await r.json()).response);
}

async function pedir(r, abre, ela, rodada) {
  const prompt = `Você gera dados de treino em português do Brasil. A Ânima é a namorada virtual da pessoa: gótica, ciumenta, carinhosa, vive num app no celular.

Conversa:
pessoa: "${abre}"
Ânima: "${ela}"

Escreva ${POR} mensagens DIFERENTES que a pessoa mandaria EM SEGUIDA, continuando o mesmo assunto (${assunto(r)}): um detalhe, o que aconteceu depois, como ela se sente, uma resposta ao que a Ânima disse.
Regras:
- curtas (2 a 10 palavras), do jeito que um brasileiro digita no celular${rodada % 2 ? ' (gíria, abreviação, sem acento)' : ''};
- NÃO repita a palavra principal da primeira mensagem: quem lesse só a mensagem nova não saberia do que se trata;
- nada de pergunta para a Ânima sobre outro assunto, nada de despedida.
Responda só com JSON: {"msgs": ["...", "..."]}`;
  const j = await ollama(prompt, 0.95, rodada * 7919 + r.length, 900);
  return (j.msgs ?? []).filter((m) => typeof m === 'string');
}

/** O juiz: fica só a mensagem que continua o assunto e só se entende com a anterior. */
async function julgar(r, abre, ela, msgs) {
  if (!msgs.length) return [];
  const prompt = `Numa conversa em português do Brasil:
pessoa: "${abre}"
Ânima: "${ela}"

Para cada mensagem nova da pessoa abaixo, responda "mesmo" se ela continua o assunto (${assunto(r)}) e faz sentido logo depois dessa conversa; responda "outro" se muda de assunto, se é estranha, ou se é uma pergunta ou pedido para a Ânima sobre outra coisa.
${msgs.map((m, i) => `${i + 1}. "${m}"`).join('\n')}

Responda só com JSON: {"respostas": ["mesmo" | "outro", ...]} (uma por mensagem, na mesma ordem)`;
  try {
    const rs = (await ollama(prompt, 0, undefined, 400)).respostas ?? [];
    return msgs.filter((_, i) => String(rs[i] ?? '').trim().toLowerCase() === 'mesmo');
  } catch {
    return [];
  }
}

const limpa = (t) => {
  const x = t.replace(/^[-•\d.)\s"]+|["\s]+$/g, '').replace(/\s+/g, ' ').trim();
  if (!x || x.length > 80 || x.split(' ').length > 12 || /\n|ânima:|pessoa:/i.test(x)) return null;
  if (MOTOR.intencaoDe(x) === 'crise') return null;
  return x;
};

const alvo = RODADAS * POR * 0.5;
const fila = ASSUNTOS.filter((r) => C.GRAMATICA[r] && (!SO || SO.has(r)) && (jaTem.get(r)?.size ?? 0) < alvo)
  .flatMap((r) => Array.from({ length: RODADAS }, (_, k) => [r, k]));
console.log(`${fila.length} pedidos (${MODELO}, ${PARALELO} em paralelo)`);
const t0 = Date.now();
let feitos = 0, novos = 0, gerados = 0, recusados = 0;
async function trabalhador() {
  for (;;) {
    const item = fila.shift();
    if (!item) return;
    const [r, rodada] = item;
    const abre = abertura(r);
    const ela = respostaDela(r, abre);
    if (!ela) { feitos++; continue; }
    let msgs = [];
    for (let tent = 0; tent < 3 && !msgs.length; tent++) {
      try {
        msgs = await pedir(r, abre, ela, rodada + tent * 5);
      } catch (e) {
        console.error(`  ${r}: ${e.message}`);
        await new Promise((ok) => setTimeout(ok, 3000));
      }
    }
    if (!jaTem.has(r)) jaTem.set(r, new Set());
    const vistos = jaTem.get(r);
    const limpas = [...new Set(msgs.map(limpa).filter((m) => m && !CEGO.has(plano(m)) && !vistos.has(plano(m))))];
    let ok = [];
    try {
      ok = await julgar(r, abre, ela, limpas);
    } catch (e) {
      console.error(`  juiz ${r}: ${e.message}`);
    }
    gerados += limpas.length;
    recusados += limpas.length - ok.length;
    const linhas = ok.map((m) => {
      vistos.add(plano(m));
      return `${r}\t${abre}\t${ela}\t${m}`;
    });
    if (linhas.length) appendFileSync(SAIDA, `${linhas.join('\n')}\n`);
    novos += linhas.length;
    feitos++;
    if (feitos % 10 === 0) console.log(`  ${feitos} pedidos, ${novos} continuações, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
}
await Promise.all(Array.from({ length: PARALELO }, trabalhador));
console.log(`pronto: ${novos} continuações novas; o juiz recusou ${recusados} de ${gerados}; em ${((Date.now() - t0) / 60000).toFixed(1)} min → ${SAIDA}`);
