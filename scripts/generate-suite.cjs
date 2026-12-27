'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..','docs');
const apps=[
 ['clip','AirClip','#63c5d6','<path d="M37 33v24l21-12z" fill="#14343f"/>'],
 ['photo','AirPhoto','#94b9ee','<rect x="28" y="30" width="38" height="28" rx="5" fill="none" stroke="#19314e" stroke-width="4"/><path d="m31 53 11-13 9 10 5-6 8 9" fill="#19314e"/><circle cx="55" cy="38" r="4" fill="#19314e"/>'],
 ['audio','AirAudio','#bba3ed','<path d="M29 43v6m8-15v24m8-30v36m8-28v20m8-16v12" fill="none" stroke="#33234e" stroke-width="4" stroke-linecap="round"/>'],
 ['design','AirDesign','#ecb38a','<path d="m32 55 18-25 16 25h-9l-7-12-9 12z" fill="#55321e"/>']
];
for(const [slug,name,color,mark] of apps){
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><defs><linearGradient id="g" x2="0.2" y2="1"><stop stop-color="#f8fbff"/><stop offset="1" stop-color="'+color+'"/></linearGradient></defs><rect width="96" height="96" rx="24" fill="#1b252d"/><path d="M23 63C8 63 8 43 23 40c0-12 12-19 22-14 8-17 31-13 35 5 17 2 20 30 1 32z" fill="url(#g)"/>'+mark+'</svg>';
 fs.writeFileSync(path.join(root,'assets','air'+slug.replace(/^clip$/,'clip')+'-cloud.svg'),svg);
 if(slug==='clip')continue;
 const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+name+' · Air Creative</title><link rel="icon" href="assets/air'+slug+'-cloud.svg"><link rel="stylesheet" href="site.css"><link rel="stylesheet" href="suite.css"></head><body data-tool="'+slug+'"><header class="nav"><a class="brand" href="index.html"><img src="assets/airclip-mark.png" alt=""><b>Air Creative</b><span>SUITE</span></a><nav><a href="index.html#apps">All apps</a><a href="clip.html">AirClip</a><a href="https://github.com/airclip-project/airclip-studio">GitHub ↗</a></nav></header><main class="suite-tool"><div class="eyebrow">AIR CREATIVE SUITE</div><h1>'+name+'</h1><p class="sub" id="description"></p><div class="tool-grid"><div class="tool-preview"><canvas id="preview" width="800" height="600"></canvas><audio id="audioPreview" controls hidden></audio></div><div class="settings" id="controls"></div></div><p id="status" role="status" class="sub"></p></main><footer>Air Creative Suite <span>Files stay on your device</span></footer><script src="suite.js"></script></body></html>';
 fs.writeFileSync(path.join(root,slug+'.html'),html);
}
