import http from 'node:http';import {readFile,writeFile,mkdir} from 'node:fs/promises';import {resolve,extname} from 'node:path';
await mkdir('.local',{recursive:true});
let state=JSON.parse(await readFile('../yart-ops/.private/tracker-state-backup.json','utf8'));
try{state=JSON.parse(await readFile('.local/board.json','utf8'));}catch{}
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml'};
http.createServer(async(req,res)=>{
  try{
    if(req.url==='/api/board'){
      if(req.method==='PUT'){let body='';for await(const chunk of req)body+=chunk;state=JSON.parse(body);await writeFile('.local/board.json',JSON.stringify(state),{mode:0o600});}
      res.setHeader('Content-Type','application/json');res.end(JSON.stringify(state));return;
    }
    if(req.url==='/config.js'){res.setHeader('Content-Type','text/javascript');res.end('window.YART_TRACKER={url:"/api/board",key:"local-only"};');return;}
    const path=new URL(req.url,'http://127.0.0.1:8788').pathname;
    const file=resolve('.','.'+(path==='/'?'/tracker.html':path));
    if(!file.startsWith(resolve('.')+'/')||path.includes('..')||path.includes('/.')){res.writeHead(404);res.end();return;}
    res.setHeader('Content-Type',types[extname(file)]||'application/octet-stream');res.setHeader('Cache-Control','no-store');res.end(await readFile(file));
  }catch{res.writeHead(404);res.end('Not found');}
}).listen(8788,'127.0.0.1',()=>console.log('Tracker local copy: http://127.0.0.1:8788 — no production writes or notifications'));
