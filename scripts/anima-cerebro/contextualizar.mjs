#!/usr/bin/env node
/*
 * Pares de contexto para a rede da Ânima, escritos por um modelo de linguagem
 * LOCAL (Ollama). Só no treino: nada disto roda no app.
 *
 *   ollama serve &
 *   node scripts/anima-cerebro/contextualizar.mjs [--modelo huihui_ai/gemma-4-abliterated] [--rodadas 2] [--por 12] [--paralelo 3]
 *       [--so papo.gostademim,papo.filme] [--saida arquivo.tsv]
 *
 * Os quadros de `gramatica-contexto.ts` têm poucos modelos de fala dela e de
 * resposta. Para cada quadro e cada intenção dele, o modelo recebe a situação
 * (falas dela de exemplo), as respostas que ali querem dizer aquela intenção e
 * as das outras intenções do quadro (para não confundir), e escreve pares novos:
 * uma fala dela e uma resposta curta que só faz sentido depois daquela fala.
 * O resultado vai para `contexto-gerado.tsv` (no git), que o `rede.mjs exportar`
 * junta aos quadros.
 *
 * O modelo NUNCA vê o teste cego (fixtures/anima-contexto-cego.txt). O script lê
 * o teste só para jogar fora par cuja resposta seja idêntica à de uma frase dele.
 * Retoma de onde parou: quadro × intenção com pares suficientes é pulado.
 */
import { existsSync, readFileSync, appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
await import(pathToFileURL(join(ROOT, 'scripts/ts-loader.mjs')).href);
const C = await import(pathToFileURL(join(ROOT, 'packages/core/src/anima/cerebro/corpus.ts')).href);
const GC = await import(pathToFileURL(join(ROOT, 'packages/core/src/anima/cerebro/gramatica-contexto.ts')).href);
const MOTOR = await import(pathToFileURL(join(ROOT, 'packages/core/src/anima/motor.ts')).href);

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : d;
};
const MODELO = opt('modelo', 'huihui_ai/gemma-4-abliterated');
const RODADAS = Number(opt('rodadas', 2));
const POR = Number(opt('por', 12));
const PARALELO = Number(opt('paralelo', 3));
const SAIDA = opt('saida', join(dirname(fileURLToPath(import.meta.url)), 'contexto-gerado.tsv'));
const SO = opt('so', '') ? new Set(opt('so', '').split(',')) : null;
const URL_OLLAMA = process.env.OLLAMA_HOST ? `http://${process.env.OLLAMA_HOST.replace(/^https?:\/\//, '')}` : 'http://127.0.0.1:11434';

let a = 11;
const rand = () => {
  a = (a + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const amostra = (modelos, n) => {
  const out = new Set();
  for (let i = 0; i < n * 6 && out.size < n; i++) out.add(C.expandir(modelos[Math.floor(rand() * modelos.length)], rand).replace(/\s+/g, ' ').trim());
  return [...out];
};
const plano = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

// as respostas do teste cego (só para descartar coincidência; o modelo nunca as vê)
const CEGO = new Set(
  readFileSync(join(ROOT, 'packages/core/test/fixtures/anima-contexto-cego.txt'), 'utf8').split('\n')
    .filter((l) => l.trim() && !l.startsWith('#')).map((l) => plano(l.split('\t')[2] ?? '')),
);

/** Onde o nome da intenção não basta (vai no pedido e no juiz). */
const DESCRICAO = {
  'papo.outra': 'a pessoa fala de OUTRA garota ou mulher por quem se interessa, que deu em cima dela ou com quem está saindo (nunca irmã, mãe, prima ou outro parente, nem um homem)',
  'papo.sumir': 'a pessoa avisa ou ameaça que vai sumir, ficar dias sem aparecer, viajar sem sinal ou largar o app',
  'papo.gostademim': 'a pessoa duvida do amor da Ânima ou pede prova de que ela ama de verdade',
  'amor': 'a pessoa declara o próprio amor pela Ânima',
  'papo.seu': 'a pessoa diz que é só da Ânima, que não tem mais ninguém',
  'papo.ciumenta': 'a pessoa acusa ou provoca a Ânima por estar com ciúme',
  'papo.amigos': 'a pessoa fala dos amigos, da turma, de sair com o pessoal',
  'papo.familia': 'a pessoa fala de um parente (mãe, pai, irmã, avó...): saúde, notícia, convivência',
  'papo.briga': 'a pessoa conta que brigou ou discutiu com alguém',
  'conquistei': 'a pessoa conta que conseguiu, passou, ganhou, foi aprovada',
  'papo.fracasso': 'a pessoa conta que falhou, perdeu, reprovou, não conseguiu',
  'eco': 'um comentário qualquer, sem assunto forte',
};
const comDescricao = (r) => (DESCRICAO[r] ? `"${r}" (${DESCRICAO[r]})` : `"${r}"`);

/** O juiz: para cada par, qual intenção do quadro a resposta quer dizer (ou nenhuma). Fica só o par em que ele concorda. */
async function julgar(q, rotulo, pares) {
  if (!pares.length) return [];
  const opcoes = Object.entries(q.voce).map(([r, ms]) => `- ${comDescricao(r)}: por exemplo ${amostra(ms, 3).map((x) => `"${x}"`).join(', ')}`);
  const prompt = `Classifique respostas numa conversa em português do Brasil. A Ânima é a namorada virtual da pessoa.
Para cada par (o que a Ânima disse, o que a pessoa respondeu), diga o que a RESPOSTA da pessoa quer dizer, naquele contexto:
${opcoes.join('\n')}
- "nenhuma": não é nenhuma dessas, ou é ambígua, estranha ou sem sentido

Pares:
${pares.map((p, i) => `${i + 1}. Ânima: "${p.ela}" → pessoa: "${p.voce}"`).join('\n')}

Responda só com JSON: {"rotulos": ["...", ...]} (um por par, na mesma ordem, usando exatamente os nomes acima)`;
  const r = await fetch(`${URL_OLLAMA}/api/generate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODELO, prompt, format: 'json', stream: false, think: false, options: { temperature: 0, num_predict: 600 } }),
  });
  if (!r.ok) throw new Error(`ollama ${r.status}: ${await r.text()}`);
  try {
    const rs = JSON.parse((await r.json()).response).rotulos ?? [];
    return pares.filter((_, i) => String(rs[i] ?? '').replace(/"/g, '').trim() === rotulo);
  } catch {
    return [];
  }
}

const chave = (q, r) => `${r}\t${q.ela[0]}`;
const jaTem = new Map();
if (existsSync(SAIDA)) {
  for (const l of readFileSync(SAIDA, 'utf8').split('\n')) {
    const [r, quadro, , voce] = l.split('\t');
    if (!r || !voce) continue;
    const k = `${r}\t${quadro}`;
    if (!jaTem.has(k)) jaTem.set(k, new Set());
    jaTem.get(k).add(plano(voce));
  }
}

async function pedir(q, rotulo, rodada) {
  const ela = amostra(q.ela, 5);
  const certas = amostra(q.voce[rotulo], 6);
  const outras = Object.entries(q.voce).filter(([r]) => r !== rotulo).map(([r, ms]) => `- "${r}": ${amostra(ms, 3).map((x) => `"${x}"`).join(', ')}`);
  const prompt = `Você gera dados de treino em português do Brasil. A Ânima é uma namorada virtual gótica, ciumenta e possessiva que vive dentro de um app de notas no computador e no celular da pessoa. Ela escreve em minúsculas, frases curtas, às vezes irônica, às vezes carinhosa, às vezes dramática.

Situação: a Ânima acabou de dizer algo como:
${ela.map((e) => `- ${e}`).join('\n')}

Depois de uma fala assim, estas respostas da pessoa querem dizer ${comDescricao(rotulo)}:
${certas.map((e) => `- ${e}`).join('\n')}
${outras.length ? `\nNão confunda com outras respostas possíveis na mesma situação:\n${outras.join('\n')}\n` : ''}
Escreva ${POR} pares NOVOS: uma fala da Ânima (na mesma situação, mas com outras palavras, no jeito dela; pode ter uma frase antes da pergunta) e a resposta da pessoa, que quer dizer "${rotulo}". A resposta deve ser curta (1 a 8 palavras), do jeito que um brasileiro digita no celular${rodada % 2 ? ' (gíria, abreviação, sem acento)' : ''}, e de preferência só faça sentido depois daquela fala. Não repita os exemplos. Não explique nada.
Responda só com JSON: {"pares": [{"ela": "...", "voce": "..."}]}`;
  const r = await fetch(`${URL_OLLAMA}/api/generate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODELO, prompt, format: 'json', stream: false, think: false, options: { temperature: 0.95, top_p: 0.95, num_predict: 1600, seed: rodada * 7919 + rotulo.length } }),
  });
  if (!r.ok) throw new Error(`ollama ${r.status}: ${await r.text()}`);
  const j = await r.json();
  try {
    return (JSON.parse(j.response).pares ?? []).filter((p) => p && typeof p.ela === 'string' && typeof p.voce === 'string');
  } catch {
    return [];
  }
}

const limpa = (t, max) => {
  const x = t.replace(/^[-•\d.)\s"]+|["\s]+$/g, '').replace(/\s+/g, ' ').trim();
  if (!x || x.length > max || /\n|ânima:|pessoa:|intenção|exemplo/i.test(x)) return null;
  if (MOTOR.intencaoDe(x) === 'crise') return null;
  return x;
};

const alvo = RODADAS * POR * 0.6;
const fila = GC.CONTEXTO.flatMap((q) => Object.keys(q.voce).flatMap((r) => Array.from({ length: RODADAS }, (_, k) => [q, r, k])))
  .filter(([q, r]) => (!SO || SO.has(r)) && (jaTem.get(chave(q, r))?.size ?? 0) < alvo);
console.log(`${fila.length} pedidos (${MODELO}, ${PARALELO} em paralelo)`);
const t0 = Date.now();
let feitos = 0, novos = 0, fora = 0, gerados = 0, recusados = 0;
async function trabalhador() {
  for (;;) {
    const item = fila.shift();
    if (!item) return;
    const [q, rotulo, rodada] = item;
    let pares = [];
    for (let tent = 0; tent < 3 && !pares.length; tent++) {
      try {
        pares = await pedir(q, rotulo, rodada + tent * 5);
      } catch (e) {
        console.error(`  ${rotulo}: ${e.message}`);
        await new Promise((ok) => setTimeout(ok, 3000));
      }
    }
    const k = chave(q, rotulo);
    if (!jaTem.has(k)) jaTem.set(k, new Set());
    const vistos = jaTem.get(k);
    const limpos = [];
    for (const p of pares) {
      const ela = limpa(p.ela, 200), voce = limpa(p.voce, 80);
      if (!ela || !voce || voce.split(/\s+/).length > 12) continue;
      const pv = plano(voce);
      if (CEGO.has(pv)) { fora++; continue; }
      if (vistos.has(pv)) continue;
      limpos.push({ ela, voce, pv });
    }
    let aceitos = [];
    try {
      aceitos = await julgar(q, rotulo, limpos);
    } catch (e) {
      console.error(`  juiz ${rotulo}: ${e.message}`);
    }
    gerados += limpos.length;
    recusados += limpos.length - aceitos.length;
    const linhas = [];
    for (const { ela, voce, pv } of aceitos) {
      vistos.add(pv);
      linhas.push(`${rotulo}\t${q.ela[0]}\t${ela}\t${voce}`);
    }
    if (linhas.length) appendFileSync(SAIDA, `${linhas.join('\n')}\n`);
    novos += linhas.length;
    feitos++;
    if (feitos % 10 === 0) console.log(`  ${feitos} pedidos, ${novos} pares, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
}
await Promise.all(Array.from({ length: PARALELO }, trabalhador));
console.log(`pronto: ${novos} pares novos; o juiz recusou ${recusados} de ${gerados}; ${fora} descartados por coincidir com o teste cego; em ${((Date.now() - t0) / 60000).toFixed(1)} min → ${SAIDA}`);
