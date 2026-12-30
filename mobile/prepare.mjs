import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
await mkdir('www',{recursive:true});
let html=await readFile('../index.html','utf8');
html=html.replace(/if\('serviceWorker'in navigator&&location.protocol==='https:'\)navigator.serviceWorker.register\([^;]+;/g,'');
await writeFile('www/index.html',html);

for (const file of ['raid.js','raid.css']) await copyFile('../'+file,'www/'+file);
