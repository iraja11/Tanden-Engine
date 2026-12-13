#!/usr/bin/env node
/*
 * A rede neural da Ânima (packages/core/src/anima/cerebro/rede.ts).
 *
 *   node scripts/anima-cerebro/rede.mjs exportar <pasta> [--por 2500] [--L 32]
 *       gera o corpus (gramática + ruído), normaliza com o mesmo corretor do app e
 *       grava os tokens já em índices (treino.bin, val.bin, reais.bin, meta.json)
 *
 *   scripts/anima-cerebro/.venv/bin/python scripts/anima-cerebro/rede.py <pasta>
 *       treina na GPU e grava <pasta>/rede.bin
 *
 *   node scripts/anima-cerebro/rede.mjs empacotar <pasta> [--seco]
 *       confere que o TypeScript dá o mesmo resultado que o PyTorch, avalia e
 *       grava packages/core/src/anima/cerebro/rede.dat.ts
 *
 *   node scripts/anima-cerebro/rede.mjs avaliar
 *       mede a rede atual (e o conjunto rede + modelo antigo) nas frases reais e no cego
 *
 * O Node faz a normalização, o corretor e o hash; o Python só vê índices, então
 * não existe diferença entre o que a rede aprende e o que o app vê.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
await import(pathToFileURL(join(ROOT, 'scripts/ts-loader.mjs')).href);
const SRC = join(ROOT, 'packages/core/src/anima/cerebro');
const DAT = join(SRC, 'rede.dat.ts');
const FIX = join(ROOT, 'packages/core/test/fixtures');

const C = await import(pathToFileURL(join(SRC, 'corpus.ts')).href);
const GC = await import(pathToFileURL(join(SRC, 'gramatica-contexto.ts')).href);
const COFRE = await import(pathToFileURL(join(SRC, '..', 'cofre.ts')).href);
const R = await import(pathToFileURL(join(SRC, 'rede.ts')).href);
const M = await import(pathToFileURL(join(SRC, 'modelo.ts')).href);
const K = await import(pathToFileURL(join(SRC, 'classificador.ts')).href);
const T = await import(pathToFileURL(join(SRC, 'texto.ts')).href);

const args = process.argv.slice(2);
const cmd = args[0];
const opt = (k, d) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? Number(args[i + 1]) : d;
};
const BUCKETS = 1 << 18;
const rotulos = [...C.ROTULOS];

function frases(arq) {
  return readFileSync(join(FIX, arq), 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('#')).map((l) => {
    const [rotulo, texto] = l.split('\t');
    return { rotulo, texto };
  });
}

/**
 * Grava exemplos como: u32 n · u16 y[n] · u8 ntok[n] · u8 nfeat[total tokens] · u32 ids[...]
 * Se algum exemplo tem contexto (a última fala dela), grava ao lado `<nome>.ctx.bin` no mesmo
 * formato, com y = 1 quando o rótulo DEPENDE do contexto (os quadros de gramatica-contexto.ts).
 */
function gravarBin(arq, ex, L, Lc = 0) {
  const r = gravarStream(arq, ex.map((e) => ({ toks: R.idsDaRede(T.normalizar(e.texto, M.lexicoBase()), L, BUCKETS), y: pos0.get(e.rotulo) ?? 0 })));
  if (Lc > 0 && ex.some((e) => e.ctx || e.antes)) {
    const lx = M.lexicoBase();
    gravarStream(arq.replace(/\.bin$/, '.ctx.bin'), ex.map((e) => ({
      toks: e.ctx || e.antes ? R.idsDoContexto(e.ctx ? T.normalizar(e.ctx, lx) : null, Lc, BUCKETS, e.antes ? T.normalizar(e.antes, lx) : null) : [],
      y: e.dep ? 1 : 0,
    })));
  }
  return r;
}

const pos0 = new Map(rotulos.map((r, i) => [r, i]));

function gravarStream(arq, linhas) {
  const ys = [], ntok = [], nfeat = [], ids = [];
  for (const { toks, y } of linhas) {
    ys.push(y);
    ntok.push(toks.length);
    for (const t of toks) {
      nfeat.push(Math.min(255, t.length));
      ids.push(...t.slice(0, 255));
    }
  }
  const n = linhas.length;
  const buf = Buffer.alloc(4 + n * 2 + n + nfeat.length + 3 + ids.length * 4 + 8);
  let o = buf.writeUInt32LE(n, 0);
  for (const y of ys) o = buf.writeUInt16LE(y, o);
  for (const v of ntok) o = buf.writeUInt8(v, o);
  for (const v of nfeat) o = buf.writeUInt8(v, o);
  o = (o + 3) & ~3;
  for (const v of ids) o = buf.writeUInt32LE(v, o);
  writeFileSync(arq, buf.subarray(0, o));
  return { n, tokens: nfeat.length, ids: ids.length };
}

/** Falas reais dela, para servir de contexto sem relação (ela pode ter dito qualquer coisa antes). */
/** As falas reais dela (sem variáveis): `soltas` para contexto qualquer, `porGrupo` para os grupos dos quadros. */
function falasDeContexto() {
  const soltas = [];
  const porGrupo = new Map();
  const quadros = GC.gruposDoContexto();
  const b = COFRE.banco();
  for (const [g, ls] of Object.entries(b.falas)) {
    const conversa = /^(conversa|papo|saudade|espontanea|sobre_ela|amor|elogio|piada|feliz|triste|cansaco|mau|tedio|comovai|saudacao|bomdia|sono|fome|real|quem|provoca|conquistei)/.test(g);
    if (!conversa && !quadros.has(g)) continue;
    for (const l of ls) {
      const t = COFRE.textoDe(typeof l === 'string' ? { t: l } : l).replace(/\{\{([^|}]*)[^}]*\}\}/g, '$1');
      if (/[{}*]/.test(t) || t.length < 8 || t.length > 160) continue;
      if (conversa) soltas.push({ t, g });
      if (quadros.has(g)) porGrupo.set(g, [...(porGrupo.get(g) ?? []), t]);
    }
  }
  return { soltas, porGrupo, quadros };
}

/**
 * Junta o corpus com contexto: uma parte ganha uma fala dela que não muda o rótulo. 70% são falas reais,
 * 30% modelos dos quadros (para a rede não aprender que "modelo curto = contexto que importa"). Resposta
 * curta ("sério?", "prova") nunca ganha fala de um grupo dos quadros: ali a fala mudaria o sentido.
 */
function comContexto(ex, falas, frac, semente, antes = [], fracAntes = 0.3) {
  let a = semente >>> 0;
  const rand = () => ((a = (Math.imul(a, 1103515245) + 12345) >>> 0) / 4294967296);
  const { soltas, quadros } = falas;
  // e, em parte, uma mensagem anterior qualquer da pessoa (de outro assunto): a frase clara não muda por ela
  const comAntes = (e) => (antes.length && rand() < fracAntes ? { ...e, antes: antes[Math.floor(rand() * antes.length)] } : e);
  return ex.map((e) => {
    if (rand() >= frac) return e;
    const curta = e.texto.trim().split(/\s+/).length <= 3;
    if (!curta && rand() < 0.3) return comAntes({ ...e, ctx: GC.elaDeUmQuadro(rand) });
    let f = soltas[Math.floor(rand() * soltas.length)];
    for (let i = 0; curta && quadros.has(f.g) && i < 8; i++) f = soltas[Math.floor(rand() * soltas.length)];
    return comAntes({ ...e, ctx: f.t });
  });
}

/** Metade dos exemplos ganha uma mensagem anterior fixa (para a validação e a paridade serem as mesmas no export e no empacotar). */
function comAntesFixo(ex) {
  const pool = C.gerarCorpus(2, 31).map((e) => e.texto);
  return ex.map((e, i) => (i % 2 ? { ...e, antes: pool[(i * 7) % pool.length] } : e));
}

function medir(prever, lista) {
  let ok = 0;
  const erros = [];
  for (const { rotulo, texto } of lista) {
    const p = prever(texto);
    if (p.rotulo === rotulo) ok++;
    else erros.push(`  ${rotulo} → ${p.rotulo} (${p.p.toFixed(2)})  "${texto}"`);
  }
  return { ok, n: lista.length, erros };
}

/** O teste cego de continuação: rótulo, a mensagem anterior, a fala dela, a mensagem nova. */
function frasesDeSeguir(arq = 'anima-seguir-cego.txt') {
  if (!existsSync(join(FIX, arq))) return [];
  return readFileSync(join(FIX, arq), 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('#')).map((l) => {
    const [rotulo, antes, ela, texto] = l.split('\t');
    return { rotulo, antes, ela, texto };
  });
}

/** O teste cego de contexto: rotulo, a fala dela, a sua mensagem. */
function frasesComContexto(arq = 'anima-contexto-cego.txt') {
  if (!existsSync(join(FIX, arq))) return [];
  return readFileSync(join(FIX, arq), 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('#')).map((l) => {
    const [rotulo, ela, texto] = l.split('\t');
    return { rotulo, ela, texto };
  });
}

/** Os conjuntos de avaliação: as frases reais e todos os cegos que existirem (cego, cego2, cego3...). */
const CONJUNTOS = [['reais', 'anima-intencoes.txt'], ['cego', 'anima-intencoes-cego.txt'],
  ...Array.from({ length: 18 }, (_, i) => [`cego${i + 2}`, `anima-intencoes-cego${i + 2}.txt`]).filter(([, a]) => existsSync(join(FIX, a)))];

function relatorio(rede, verErros = true) {
  const lx = M.lexicoBase();
  const antigo = M.modeloPadrao();
  const soRede = (txt) => R.preverComRede(rede, T.normalizar(txt, lx));
  const conjunto = (txt) => M.classificar(T.normalizar(txt, lx), antigo, rede);
  const val = C.gerarCorpus(30, 3);
  const pc = (x) => `${((x.ok / x.n) * 100).toFixed(1)}%`;
  for (const [nome, f] of [['rede', soRede], ['rede+antigo', conjunto]]) {
    const v = medir(f, val);
    const ms = CONJUNTOS.map(([n, a]) => [n, medir(f, frases(a))]);
    console.log(`${nome.padEnd(12)} sintético ${pc(v)} de ${v.n} · ${ms.map(([n, x]) => `${n} ${x.ok}/${x.n} (${pc(x)})`).join(' · ')}`);
    if (verErros && nome === 'rede+antigo') for (const [n, x] of ms) if (x.erros.length) console.log(`erros em ${n}:\n${x.erros.join('\n')}`);
  }
  // o contexto: a mesma mensagem, sem e com a última fala dela
  const cc = frasesComContexto();
  if (cc.length) {
    const sem = medir((txt) => conjunto(txt), cc);
    const com = { ok: 0, n: cc.length, erros: [] };
    for (const { rotulo, ela, texto } of cc) {
      const p = M.classificar(T.normalizar(texto, lx), antigo, rede, T.normalizar(ela, lx));
      if (p.rotulo === rotulo) com.ok++;
      else com.erros.push(`  ${rotulo} → ${p.rotulo} (${p.p.toFixed(2)})  "${ela}" → "${texto}"`);
    }
    console.log(`contexto     sem a fala dela ${sem.ok}/${sem.n} (${pc(sem)}) · com a fala dela ${com.ok}/${com.n} (${pc(com)})${rede.Lc ? '' : ' (esta rede não lê contexto)'}`);
    if (verErros && com.erros.length) console.log(`erros no contexto:\n${com.erros.join('\n')}`);
  }
  // a continuação: sem nada, só com a fala dela, com a fala dela e a mensagem anterior
  const sc = frasesDeSeguir();
  if (sc.length) {
    const n = (x) => (x ? T.normalizar(x, lx) : null);
    const conta = (comEla, comAntes) => {
      const r = { ok: 0, n: sc.length, erros: [] };
      for (const { rotulo, antes, ela, texto } of sc) {
        const p = M.classificar(T.normalizar(texto, lx), antigo, rede, comEla ? n(ela) : null, comAntes ? n(antes) : null);
        if (p.rotulo === rotulo) r.ok++;
        else r.erros.push(`  ${rotulo} → ${p.rotulo} (${p.p.toFixed(2)})  "${antes}" / "${ela.slice(0, 40)}" → "${texto}"`);
      }
      return r;
    };
    const [x0, x1, x2] = [conta(false, false), conta(true, false), conta(true, true)];
    console.log(`continuação  sem nada ${x0.ok}/${x0.n} (${pc(x0)}) · com a fala dela ${x1.ok} (${pc(x1)}) · com a fala dela e a mensagem anterior ${x2.ok} (${pc(x2)})${rede.Lc > R.CTX_ELA ? '' : ' (esta rede não lê a mensagem anterior)'}`);
    if (verErros && x2.erros.length) console.log(`erros na continuação:\n${x2.erros.join('\n')}`);
  }
  if (antigo) {
    const f = (txt) => K.prever(antigo, T.normalizar(txt, lx));
    const ms = CONJUNTOS.map(([n, a]) => [n, medir(f, frases(a))]);
    console.log(`${'só antigo'.padEnd(12)} ${ms.map(([n, x]) => `${n} ${x.ok}/${x.n}`).join(' · ')}${antigo.rotulos.length !== rotulos.length ? ` (o antigo tem ${antigo.rotulos.length} intenções; treine de novo)` : ''}`);
  }
  // tempo de uma mensagem
  const t0 = performance.now();
  for (let i = 0; i < 50; i++) soRede('ânima, coloca minha prova de cálculo na agenda pra quinta às 10 por favor');
  console.log(`inferência: ${((performance.now() - t0) / 50).toFixed(2)} ms por mensagem longa`);
}

if (cmd === 'exportar') {
  const dir = args[1];
  if (!dir) throw new Error('diga a pasta: exportar <pasta>');
  mkdirSync(dir, { recursive: true });
  const L = opt('L', 32);
  // contexto: 16 tokens da fala dela, o separador e 8 da mensagem anterior da pessoa
  const Lc = opt('Lc', 25);
  const t0 = Date.now();
  const falas = falasDeContexto();
  // o corpus (rótulo não depende de contexto): 35% com uma fala qualquer dela; mais os quadros de contexto
  const doCofre = { doGrupo: (g) => falas.porGrupo.get(g) ?? [], soltas: falas.soltas.map((f) => f.t) };
  // mensagens de abertura quaisquer, para servir de "mensagem anterior" sem relação
  const antesPool = C.gerarCorpus(40, opt('semente', 1) + 13).map((e) => e.texto);
  let ga = 991;
  const ra = () => ((ga = (Math.imul(ga, 1103515245) + 12345) >>> 0) / 4294967296);
  const antesQualquer = (e) => (ra() < 0.3 ? { ...e, antes: antesPool[Math.floor(ra() * antesPool.length)] } : e);
  const ctxEx = GC.gerarContexto(opt('por-quadro', 1500), opt('semente', 1) + 7, 0.4, doCofre).map((e) => antesQualquer({ ...e, dep: true }));
  // os pares escritos pelo modelo grande (contextualizar.mjs, conferidos pelo juiz): limpos e com ruído na resposta
  const GERADO = join(dirname(fileURLToPath(import.meta.url)), 'contexto-gerado.tsv');
  if (existsSync(GERADO) && !args.includes('--sem-gerado')) {
    let g = 777;
    const rg = () => ((g = (Math.imul(g, 1103515245) + 12345) >>> 0) / 4294967296);
    const pares = readFileSync(GERADO, 'utf8').split('\n').map((l) => l.split('\t')).filter((c) => c.length >= 4 && rotulos.includes(c[0]));
    const rep = opt('rep-gerado', 4);
    for (const [rotulo, , ela, voce] of pares) for (let k = 0; k < rep; k++) ctxEx.push(antesQualquer({ rotulo, ctx: ela, texto: k === 0 ? voce : C.ruido(voce, rg, 0.4), dep: true }));
    console.log(`${pares.length} pares de contexto do modelo grande (×${rep})`);
  }
  // as continuações (seguir.mjs, conferidas pelo juiz): a mensagem anterior, a fala dela e a nova
  const SEGUIR = join(dirname(fileURLToPath(import.meta.url)), 'seguir-gerado.tsv');
  if (existsSync(SEGUIR) && !args.includes('--sem-seguir')) {
    let g = 4243;
    const rg = () => ((g = (Math.imul(g, 1103515245) + 12345) >>> 0) / 4294967296);
    const trios = readFileSync(SEGUIR, 'utf8').split('\n').map((l) => l.split('\t')).filter((c) => c.length >= 4 && rotulos.includes(c[0]));
    const rep = opt('rep-seguir', 4);
    for (const [rotulo, antes, ela, voce] of trios) {
      for (let k = 0; k < rep; k++) {
        const texto = k === 0 ? voce : C.ruido(voce, rg, 0.4);
        // às vezes sem a fala dela (ela pode ter dito outra coisa no meio): a mensagem anterior sozinha já diz o assunto
        ctxEx.push({ rotulo, antes: k === 0 ? C.ruido(antes, rg, 0.2) : antes, ctx: k === rep - 1 ? null : ela, texto, dep: true });
      }
    }
    console.log(`${trios.length} continuações do modelo grande (×${rep})`);
  }
  const trEx = [...comContexto(C.gerarCorpus(opt('por', 2500), opt('semente', 1)), falas, opt('frac-ctx', 0.35), 4242, antesPool), ...ctxEx];
  const tr = gravarBin(join(dir, 'treino.bin'), trEx, L, Lc);
  console.log(`${ctxEx.length} exemplos de contexto (${GC.CONTEXTO.length} quadros, ${[...falas.porGrupo.values()].flat().length} falas reais dos grupos deles) · ${falas.soltas.length} falas dela como contexto qualquer`);
  // os textos, para o professor (rede.py --professor) calcular o significado de cada frase
  writeFileSync(join(dir, 'treino.txt'), trEx.map((e) => e.texto.replace(/\s+/g, ' ')).join('\n'));
  // frases naturais sem rótulo (ex.: o Tatoeba em português): só para a destilação
  const extraI = args.indexOf('--extra');
  if (extraI >= 0) {
    const max = opt('extra-max', 200000);
    const vistas = new Set();
    const linhas = readFileSync(args[extraI + 1], 'utf8').split('\n').map((l) => (l.split('\t')[2] ?? l).trim())
      .filter((x) => x && x.split(/\s+/).length <= 14 && !vistas.has(x) && vistas.add(x));
    let a = 12345;
    const rand = () => ((a = (Math.imul(a, 1103515245) + 12345) >>> 0) / 4294967296);
    for (let i = linhas.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [linhas[i], linhas[j]] = [linhas[j], linhas[i]];
    }
    // metade como está, metade estragada como gente digita (minúscula, sem acento, gíria)
    const ex = linhas.slice(0, max).map((texto, i) => ({ texto: i % 2 ? C.ruido(texto, rand, 0.3) : texto, rotulo: rotulos[0] }));
    const ext = gravarBin(join(dir, 'extra.bin'), ex, L);
    writeFileSync(join(dir, 'extra.txt'), ex.map((e) => e.texto.replace(/\s+/g, ' ')).join('\n'));
    console.log(`${ext.n} frases sem rótulo para a destilação`);
  }
  // paráfrases do modelo de linguagem local (parafrasear.mjs): limpas e estragadas como gente digita; o rede.py filtra pelo professor
  const PARA = join(dirname(fileURLToPath(import.meta.url)), 'parafrases.tsv');
  if (existsSync(PARA) && !args.includes('--sem-parafrases')) {
    const conhecidas = new Set(rotulos);
    let a = 777;
    const rand = () => ((a = (Math.imul(a, 1103515245) + 12345) >>> 0) / 4294967296);
    const base = readFileSync(PARA, 'utf8').split('\n').map((l) => l.split('\t')).filter(([r, t]) => r && t && conhecidas.has(r))
      // sem nenhuma palavra (":)", "kkk") não há intenção: só ensinaria que riso é "sim"
      .filter(([, t]) => T.normalizar(t, M.lexicoBase()).tokens.length > 0).map(([rotulo, texto]) => ({ rotulo, texto }));
    const ex = base.flatMap((e) => [e, { rotulo: e.rotulo, texto: C.ruido(e.texto, rand, 0.4) }]);
    const pa = gravarBin(join(dir, 'para.bin'), ex, L);
    writeFileSync(join(dir, 'para.txt'), ex.map((e) => e.texto.replace(/\s+/g, ' ')).join('\n'));
    console.log(`${pa.n} paráfrases (${base.length} × 2: limpa e com ruído)`);
  }
  const va = gravarBin(join(dir, 'val.bin'), C.gerarCorpus(60, 2), L);
  // validação do contexto: quadros com outra semente (frases da gramática, não do teste cego)
  gravarBin(join(dir, 'valctx.bin'), comAntesFixo(GC.gerarContexto(40, 99)).map((e) => ({ ...e, dep: true })), L, Lc);
  const re = gravarBin(join(dir, 'reais.bin'), frases('anima-intencoes.txt'), L);
  writeFileSync(join(dir, 'meta.json'), JSON.stringify({ rotulos, buckets: BUCKETS, L, Lc }, null, 1));
  console.log(`exportado em ${dir} (${((Date.now() - t0) / 1000).toFixed(0)} s): ${tr.n} de treino (${tr.tokens} tokens), ${va.n} de validação, ${re.n} frases reais, ${rotulos.length} intenções`);
} else if (cmd === 'empacotar') {
  const dir = args[1];
  if (!dir || !existsSync(join(dir, 'rede.bin'))) throw new Error('diga a pasta com rede.bin (gerada pelo rede.py)');
  const bin = readFileSync(join(dir, 'rede.bin'));
  const b64 = bin.toString('base64');
  const rede = R.carregarRede(b64);
  if (rede.rotulos.join() !== rotulos.join()) console.warn('⚠ as intenções da rede não batem com o corpus atual: exporte e treine de novo');
  // paridade: o PyTorch gravou os logits de algumas frases; o TypeScript tem de dar o mesmo
  const par = existsSync(join(dir, 'paridade.json')) ? JSON.parse(readFileSync(join(dir, 'paridade.json'), 'utf8')) : [];
  const lx = M.lexicoBase();
  let pior = 0;
  const val = C.gerarCorpus(60, 2);
  const valctx = comAntesFixo(GC.gerarContexto(40, 99));
  for (const { i, z, ctx } of par) {
    const e = ctx ? valctx[i] : val[i];
    const zt = R.logitsDaRede(rede, T.normalizar(e.texto, lx), ctx ? T.normalizar(e.ctx, lx) : null, ctx && e.antes && rede.Lc > R.CTX_ELA ? T.normalizar(e.antes, lx) : null).z;
    for (let i = 0; i < z.length; i++) pior = Math.max(pior, Math.abs(z[i] - zt[i]));
  }
  console.log(`paridade PyTorch × TypeScript: maior diferença nos logits ${pior.toExponential(2)} (${par.length} frases)`);
  if (pior > 0.05) throw new Error('a inferência em TypeScript não bate com o treino');
  if (args.includes('--seco')) process.exit(0); // só confere a paridade, não grava
  const chunks = b64.match(/.{1,160}/g) ?? [];
  writeFileSync(DAT, `/* A rede neural da Ânima (gerada por scripts/anima-cerebro/rede.mjs; não edite à mão). */
// prettier-ignore
export const REDE_DAT: string = [
${chunks.map((c) => `  ${JSON.stringify(c)},`).join('\n')}
].join('');
`);
  console.log(`gravado ${DAT} (${(b64.length / 1024).toFixed(0)} KB em base64; ${rede.emb.idx.length} linhas, d=${rede.d}, ${rede.camadas.length} camadas, ${rede.rotulos.length} intenções, T=${rede.T}, contexto ${rede.Lc} tokens)`);
  M.usarRede(rede);
  relatorio(rede);
} else if (cmd === 'avaliar') {
  const rede = await M.prepararRede();
  if (!rede) throw new Error('não há rede treinada ainda');
  relatorio(rede, !args.includes('--quieto'));
} else {
  console.error('uso: node scripts/anima-cerebro/rede.mjs exportar <pasta>|empacotar <pasta>|avaliar');
  process.exit(1);
}
