// What the recorder would tape differently at the two texts of a change: <hono checkout>
import {execFileSync} from 'node:child_process';
const {instrument}=await import(new URL('../../packages/sense/dist/instrument/index.js',import.meta.url));
const show=(r,f)=>execFileSync('git',['-C',process.argv[2],'show',r+':'+f],{encoding:'utf8'});
for(const[c,f]of[['408dd6b24','src/router/linear-router/router.ts'],['408dd6b24','src/router/pattern-router/router.ts'],['dac5d5794','src/hono-base.ts']]){
 const[a,b]=[c+'^',c].map(r=>instrument(show(r,f),f));const key=x=>x.blocks.map(q=>q.name+'/'+q.path);const A=key(a),B=key(b);
 const notes=x=>[...x.code.matchAll(/__vaL&&__vaL\(([^;]{0,160})/g)].map(m=>m[1].replace(/^\d+,\s*/,''));
 const na=notes(a),nb=notes(b);
 console.log(c,f,'regions',A.length,B.length,'\n  only base',A.filter(x=>!B.includes(x)),'only head',B.filter(x=>!A.includes(x)),'\n  noted only base',na.filter(x=>!nb.includes(x)),'noted only head',nb.filter(x=>!na.includes(x)));
 if(c[0]==='d')console.log('  addRoute note:',na.filter(x=>/baseRoutePath/.test(x)),nb.filter(x=>/baseRoutePath/.test(x)))}
