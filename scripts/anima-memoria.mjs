#!/usr/bin/env node
/*
 * Edita o que a Ânima lembra de você (nome, idade, cidade, gostos, pessoas…)
 * direto no armazenamento do app de desktop.
 *
 *   node scripts/anima-memoria.mjs            → menu interativo
 *   node scripts/anima-memoria.mjs --ver      → só mostra
 *   node scripts/anima-memoria.mjs --banco <arquivo.localstorage>
 *
 * Feche o Tanden antes: o app guarda a memória dela em RAM e sobrescreve o que
 * for salvo aqui. Antes de gravar, o script faz uma cópia do banco ao lado
 * (*.bak-<data>).
 *
 * O estado mora no localStorage do WebKit (Linux: ~/.local/share/dev.tanden.engine/localstorage/),
 * chave "tanden.anima.estado", em JSON codificado em UTF-16LE.
 */
import { DatabaseSync } from 'node:sqlite';
import { copyFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { homedir, platform } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout, argv, exit } from 'node:process';

const CHAVE = 'tanden.anima.estado';
const ID = 'dev.tanden.engine';

function bancoPadrao() {
  const base = platform() === 'darwin'
    ? join(homedir(), 'Library/WebKit', ID, 'WebsiteData/LocalStorage')
    : join(process.env.XDG_DATA_HOME || join(homedir(), '.local/share'), ID, 'localstorage');
  for (const nome of ['tauri_localhost_0.localstorage', 'http_tauri.localhost_0.localstorage']) {
    const p = join(base, nome);
    if (existsSync(p)) return p;
  }
  return join(base, 'tauri_localhost_0.localstorage');
}

const args = argv.slice(2);
const soVer = args.includes('--ver');
const forcar = args.includes('--forcar');
const iBanco = args.indexOf('--banco');
const banco = iBanco >= 0 ? args[iBanco + 1] : bancoPadrao();
if (!banco || !existsSync(banco)) {
  console.error(`não achei o banco do app em ${banco}\nabra o Tanden uma vez (ou passe --banco <arquivo>).`);
  exit(1);
}

function appAberto() {
  try {
    execFileSync('pgrep', ['-x', 'tanden'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

// ------------------------------------------------------------------ ler

const db = new DatabaseSync(banco);
const linha = db.prepare('SELECT value FROM ItemTable WHERE key = ?').get(CHAVE);
if (!linha) {
  console.error('a Ânima ainda não tem memória salva neste aparelho.');
  exit(1);
}
const estado = JSON.parse(Buffer.from(linha.value).toString('utf16le'));
const f = estado.memoria?.fatos;
if (!f) {
  console.error('formato inesperado: não achei memoria.fatos.');
  exit(1);
}
for (const k of ['gosta', 'odeia', 'medos', 'sonhos', 'pessoas', 'bichos', 'frases']) f[k] ??= [];

// ------------------------------------------------------------------ mostrar

const traco = '—';
const aniv = (v) => (v ? `${v.slice(2)}/${v.slice(0, 2)}` : traco);
const lista = (xs) => (xs.length ? xs.join(', ') : traco);
const CAMPOS = [
  { k: 'nome', rotulo: 'nome', ver: () => f.nome ?? traco },
  { k: 'idade', rotulo: 'idade', ver: () => (f.idade ?? traco) + '' },
  { k: 'cidade', rotulo: 'cidade', ver: () => f.cidade ?? traco },
  { k: 'trabalho', rotulo: 'trabalho', ver: () => f.trabalho ?? traco },
  { k: 'aniversario', rotulo: 'aniversário', ver: () => aniv(f.aniversario) },
  { k: 'gosta', rotulo: 'gosta de', ver: () => lista(f.gosta) },
  { k: 'odeia', rotulo: 'odeia', ver: () => lista(f.odeia) },
  { k: 'medos', rotulo: 'medos', ver: () => lista(f.medos) },
  { k: 'sonhos', rotulo: 'sonhos', ver: () => lista(f.sonhos) },
  { k: 'pessoas', rotulo: 'pessoas', ver: () => lista(f.pessoas.map((p) => `${p.nome} (${p.rel})`)) },
  { k: 'bichos', rotulo: 'bichos', ver: () => lista(f.bichos.map((b) => `${b.nome} (${b.tipo})`)) },
  { k: 'frases', rotulo: 'frases', ver: () => (f.frases.length ? `${f.frases.length} guardada(s)` : traco) },
];

function painel() {
  console.log('\n  o que a Ânima lembra de você\n');
  CAMPOS.forEach((c, i) => console.log(`  ${String(i + 1).padStart(2)}  ${c.rotulo.padEnd(12)} ${c.ver()}`));
  console.log('\n   s  salvar e sair    q  sair sem salvar');
}

if (soVer) {
  painel();
  exit(0);
}

// ------------------------------------------------------------------ editar

const rl = createInterface({ input: stdin, terminal: stdin.isTTY });
// lê linha a linha (com entrada colada ou por pipe, rl.question perderia as linhas que chegam antes)
const linhas = rl[Symbol.asyncIterator]();
let fim = false;
async function pergunta(q) {
  stdout.write(q);
  const r = await linhas.next();
  if (r.done) { fim = true; return 'q'; }
  if (!stdin.isTTY) stdout.write(`${r.value}\n`);
  return r.value;
}
let mudou = false;

async function escalar(c) {
  const dica = { idade: ' (número)', aniversario: ' (dd/mm)' }[c.k] ?? '';
  const r = (await pergunta(`  ${c.rotulo} agora: ${c.ver()}\n  novo valor${dica} — vazio apaga, Enter com "." mantém: `)).trim();
  if (fim || r === '.') return;
  if (!r) {
    f[c.k] = null;
  } else if (c.k === 'idade') {
    const n = Number(r);
    if (!Number.isInteger(n) || n <= 0 || n >= 130) return console.log('  idade inválida.');
    f.idade = n;
  } else if (c.k === 'aniversario') {
    const m = /^(\d{1,2})\s*[/.-]\s*(\d{1,2})$/.exec(r);
    if (!m || +m[1] < 1 || +m[1] > 31 || +m[2] < 1 || +m[2] > 12) return console.log('  use dd/mm (ex.: 11/11).');
    f.aniversario = `${m[2].padStart(2, '0')}${m[1].padStart(2, '0')}`;
  } else {
    const max = c.k === 'nome' ? 24 : 40;
    if (r.length > max) return console.log(`  no máximo ${max} letras.`);
    f[c.k] = r;
  }
  mudou = true;
}

const TEXTO = (k, x) => (k === 'pessoas' ? `${x.nome} (${x.rel})` : k === 'bichos' ? `${x.nome} (${x.tipo})` : k === 'frases' ? `"${x.t}"` : x);

async function emLista(c) {
  const k = c.k;
  const como = { pessoas: '+ Nome, relação', bichos: '+ Nome, tipo', frases: '+ frase' }[k] ?? '+ texto';
  for (;;) {
    const xs = f[k];
    console.log(`\n  ${c.rotulo}:`);
    if (!xs.length) console.log('    (nada)');
    xs.forEach((x, i) => console.log(`    ${String(i + 1).padStart(2)}  ${TEXTO(k, x)}`));
    const r = (await pergunta(`  número apaga (ex.: 1 3) · "${como}" acrescenta · Enter volta: `)).trim();
    if (fim || !r) return;
    if (r.startsWith('+')) {
      const v = r.slice(1).trim();
      if (!v) continue;
      if (k === 'pessoas' || k === 'bichos') {
        const [nome, outro] = v.split(',').map((s) => s.trim());
        if (!nome || !outro) { console.log(`  use: ${como}`); continue; }
        if (k === 'pessoas') xs.push({ nome, rel: outro, vezes: 1, at: Date.now() });
        else xs.push({ nome, tipo: outro });
      } else if (k === 'frases') xs.push({ t: v.slice(0, 160), at: Date.now() });
      else {
        if (v.length > 60) { console.log('  no máximo 60 letras.'); continue; }
        xs.push(v);
      }
      mudou = true;
      continue;
    }
    const idx = [...new Set(r.split(/[\s,]+/).map(Number))].filter((n) => Number.isInteger(n) && n >= 1 && n <= xs.length);
    if (!idx.length) { console.log('  não entendi.'); continue; }
    f[k] = xs.filter((_, i) => !idx.includes(i + 1));
    mudou = true;
  }
}

try {
  for (;;) {
    painel();
    const r = (await pergunta('\n  > ')).trim().toLowerCase();
    if (r === 'q') {
      if (mudou && !fim && (await pergunta('  descartar as mudanças? (s/n) ')).trim().toLowerCase() !== 's') continue;
      break;
    }
    if (r === 's') {
      if (!mudou) { console.log('  nada mudou.'); break; }
      if (appAberto() && !forcar) {
        console.log('  o Tanden está aberto: ele sobrescreveria isso. feche o app e digite s de novo (ou rode com --forcar).');
        continue;
      }
      const carimbo = new Date().toISOString().replace(/[:.]/g, '-');
      db.exec('PRAGMA wal_checkpoint(FULL)');
      copyFileSync(banco, `${banco}.bak-${carimbo}`);
      const json = JSON.stringify(estado);
      db.prepare('UPDATE ItemTable SET value = ? WHERE key = ?').run(Buffer.from(json, 'utf16le'), CHAVE);
      db.exec('PRAGMA wal_checkpoint(FULL)');
      console.log(`  salvo. cópia de antes em ${banco}.bak-${carimbo}`);
      break;
    }
    const c = CAMPOS[Number(r) - 1];
    if (!c) continue;
    if (Array.isArray(f[c.k])) await emLista(c);
    else await escalar(c);
  }
} finally {
  rl.close();
  db.close();
}
