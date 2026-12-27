'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.join(__dirname,'docs');
const files=['index.html','clip.html','photo.html','audio.html','design.html','suite.css','suite.js',
 'assets/airclip-cloud.svg','assets/airphoto-cloud.svg','assets/airaudio-cloud.svg','assets/airdesign-cloud.svg',
 'site.css','app.js','manifest.webmanifest','assets/airclip-logo.png',
 'assets/airclip-icon.png','assets/airclip-mark.png','assets/icon-192.png','assets/icon-512.png'];
const sw=path.join(root,'sw.js');
let source=fs.readFileSync(sw,'utf8').replace(/const CACHE='[^']*'/,"const CACHE='VERSION'");
const hash=crypto.createHash('sha256');hash.update(source);
for(const f of files){hash.update(f);hash.update(fs.readFileSync(path.join(root,f)));}
const version=hash.digest('hex').slice(0,12);
source=source.replace("const CACHE='VERSION'","const CACHE='airclip-shell-"+version+"'");
fs.writeFileSync(sw,source);console.log('Web update version '+version);
