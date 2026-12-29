// Marcos faciais (MediaPipe, local) de qualquer lista de imagens.
// uso: node marcos.mjs saida.json nome=imagem.png [nome=imagem.png …]
import {createServer} from 'node:http';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {homedir} from 'node:os';
const raiz=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
const rec=process.env.ANIMA_RECURSOS??join(raiz,'output/anima-corpo-inteiro/bckp do tmp/codex');
const {chromium}=await import(join(homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs'));
const vision=join(rec,'anima-rig/node_modules/@mediapipe/tasks-vision');
const [saida,...pares]=process.argv.slice(2);
const imgs=Object.fromEntries(pares.map(p=>{const i=p.indexOf('=');return [p.slice(0,i),resolve(p.slice(i+1))];}));
const rotas=new Map([['/vision.mjs',[join(vision,'vision_bundle.mjs'),'application/javascript']],['/model.task',[join(rec,'anima-rig/face_landmarker.task'),'application/octet-stream']],...Object.entries(imgs).map(([n,f])=>[`/img/${n}`,[f,'image/png']])]);
const server=createServer(async(req,res)=>{try{
 if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<title>m</title>');return;}
 const w=/^\/wasm\/(vision_wasm_[\w.]+)$/.exec(req.url??'');
 const r=w?[join(vision,'wasm',w[1]),w[1].endsWith('.wasm')?'application/wasm':'application/javascript']:rotas.get(req.url);
 if(!r){res.writeHead(404);res.end();return;}
 res.setHeader('Content-Type',r[1]);res.end(await readFile(r[0]));
}catch(e){res.writeHead(500);res.end(String(e));}});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const cache=join(homedir(),'.cache/ms-playwright');
const {readdirSync}=await import('node:fs');
const dir=readdirSync(cache).filter(d=>d.startsWith('chromium_headless_shell')).sort().at(-1);
const browser=await chromium.launch({executablePath:join(cache,dir,'chrome-headless-shell-linux64/chrome-headless-shell'),headless:true,args:['--no-sandbox','--enable-unsafe-swiftshader']});
try{
 const page=await browser.newPage();await page.goto(`http://127.0.0.1:${server.address().port}`);
 const data=await page.evaluate(async nomes=>{
  const {FaceLandmarker,FilesetResolver}=await import('/vision.mjs');
  const fs=await FilesetResolver.forVisionTasks('/wasm');
  const det=await FaceLandmarker.createFromOptions(fs,{baseOptions:{modelAssetPath:'/model.task',delegate:'CPU'},runningMode:'IMAGE',numFaces:1,minFaceDetectionConfidence:.2});
  const r={};
  for(const n of nomes){const img=new Image();img.src='/img/'+n;await img.decode();const f=det.detect(img).faceLandmarks;
   r[n]=f?.length?{width:img.naturalWidth,height:img.naturalHeight,points:f[0].map(p=>[p.x,p.y,p.z])}:null;}
  det.close();return r;
 },Object.keys(imgs));
 await writeFile(saida,JSON.stringify(data));
 for(const [k,v] of Object.entries(data))console.log(k,v?v.points.length:'SEM ROSTO');
}finally{await browser.close();server.close();}
