// Prepara a malha a partir das artes. MediaPipe roda somente aqui, sem câmera.
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [toolsDir, playwrightEntry, executablePath] = process.argv.slice(2);
if (!toolsDir || !playwrightEntry) throw new Error('Uso: node scripts/anima-visual/rig.mjs <ferramentas> <playwright/index.mjs> [chromium]');
const { chromium } = await import(pathToFileURL(resolve(playwrightEntry)).href);
const { default: Delaunator } = await import(pathToFileURL(resolve(toolsDir, 'node_modules/delaunator/index.js')).href);
const assets = resolve('apps/tanden/src/lib/anima/experimental');
const vision = resolve(toolsDir, 'node_modules/@mediapipe/tasks-vision');
const routes = new Map([
  ['/expressions.png', [join(assets, 'expressoes.png'), 'image/png']],
  ['/speech.png', [join(assets, 'articulacao.png'), 'image/png']],
  ['/model.task', [resolve(toolsDir, 'face_landmarker.task'), 'application/octet-stream']],
  ['/vision.mjs', [join(vision, 'vision_bundle.mjs'), 'application/javascript']],
]);
const server = createServer(async (req, res) => {
  try {
    if (req.url === '/') { res.setHeader('Content-Type', 'text/html'); res.end('<!doctype html><title>Preparar malha da Ânima</title>'); return; }
    const wasm = /^\/wasm\/(vision_wasm_[\w.]+)$/.exec(req.url ?? '');
    const route = wasm ? [join(vision, 'wasm', wasm[1]), wasm[1].endsWith('.wasm') ? 'application/wasm' : 'application/javascript'] : routes.get(req.url);
    if (!route) { res.writeHead(404); res.end(); return; }
    res.setHeader('Content-Type', route[1]);
    res.end(await readFile(route[0]));
  } catch { res.writeHead(500); res.end(); }
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  const result = await page.evaluate(async () => {
    const { FaceLandmarker, FilesetResolver } = await import('/vision.mjs');
    const fileset = await FilesetResolver.forVisionTasks('/wasm');
    const model = await FaceLandmarker.createFromOptions(fileset, { baseOptions: { modelAssetPath: '/model.task', delegate: 'CPU' }, runningMode: 'IMAGE', numFaces: 1, minFaceDetectionConfidence: .35 });
    const frames = [];
    for (const source of ['/expressions.png', '/speech.png']) {
      const image = new Image(); image.src = source; await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 512;
      const ctx = canvas.getContext('2d');
      for (let i = 0; i < 6; i++) {
        ctx.drawImage(image, (i % 3) * 512, Math.floor(i / 3) * 512, 512, 512, 0, 0, 512, 512);
        const face = model.detect(canvas).faceLandmarks[0];
        if (!face) throw new Error(`Rosto não encontrado em ${source}, célula ${i}.`);
        frames.push(face.slice(0, 468).map(p => [p.x, p.y, p.z]));
      }
    }
    model.close();
    return { frames, oval: FaceLandmarker.FACE_LANDMARKS_FACE_OVAL };
  });
  const base = result.frames[0];
  // A triangulação inclui cabelo, pescoço e ombros; as feições usam a mesma
  // topologia em todas as poses. UVs distintos evitam dissolver rostos desalinhados.
  const oval = result.oval.map(edge => base[edge.start]);
  const inside = (x, y) => {
    let hit = false;
    for (let i = 0, j = oval.length - 1; i < oval.length; j = i++) {
      const a = oval[i], b = oval[j];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit;
    }
    return hit;
  };
  const extra = [];
  for (let y = 0; y <= 28; y++) for (let x = 0; x <= 28; x++) {
    const p = [x / 28, y / 28, 0];
    if (!inside(p[0], p[1]) && !base.some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < .008)) extra.push(p);
  }
  const points = [...base, ...extra];
  const triangles = [...Delaunator.from(points).triangles];
  // Alinha cada pose pelo nariz e cantos dos olhos antes de extrair o movimento.
  const anchors = [33, 133, 362, 263, 168, 6];
  const average = (frame, axis) => anchors.reduce((s, i) => s + frame[i][axis], 0) / anchors.length;
  const bx = average(base, 0), by = average(base, 1);
  const aligned = result.frames.map(frame => {
    const fx = average(frame, 0), fy = average(frame, 1);
    let dot = 0, cross = 0, denom = 0;
    for (const i of anchors) {
      const x = frame[i][0] - fx, y = frame[i][1] - fy;
      dot += x * (base[i][0] - bx) + y * (base[i][1] - by);
      cross += x * (base[i][1] - by) - y * (base[i][0] - bx);
      denom += x * x + y * y;
    }
    const a = dot / denom, b = cross / denom;
    return frame.map(p => [a * (p[0] - fx) - b * (p[1] - fy) + bx, b * (p[0] - fx) + a * (p[1] - fy) + by, p[2]]);
  });
  const round = x => Math.round(x * 100000) / 100000;
  const data = {
    version: 2,
    landmarks: 468,
    positions: points.flatMap((p, i) => {
      const nearest = i < 468 ? p : base.reduce((best, q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < Math.hypot(best[0] - p[0], best[1] - p[1]) ? q : best, base[0]);
      const distance = Math.hypot(nearest[0] - p[0], nearest[1] - p[1]);
      const z = i < 468 ? -p[2] * 1.5 : (-nearest[2] * 1.5) * Math.exp(-distance * 12) - distance * .1;
      return [round(p[0]), round(p[1]), round(z)];
    }),
    uv: result.frames.map(frame => [...frame, ...extra].flatMap(p => [round(p[0]), round(p[1])])),
    morph: aligned.map(frame => points.flatMap((p, i) => i >= 468 ? [0, 0] : [round(frame[i][0] - p[0]), round(frame[i][1] - p[1])])),
    triangles,
    eyes: [[33, 133, 159, 145], [362, 263, 386, 374]],
  };
  await writeFile(join(assets, 'face-rig.json'), JSON.stringify(data));
  console.log(`${points.length} vértices, ${triangles.length / 3} triângulos, ${data.uv.length} poses alinhadas.`);
} finally { await browser.close(); server.close(); }
