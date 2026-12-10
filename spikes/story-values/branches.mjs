/**
 * Throwaway: node spikes/story-values/branches.mjs <checkout> <function> <start line> <subject>
 *
 * For one function: each call's noted class of a subject beside the regions of the function visited before its next entry.
 */
import { readFileSync, readdirSync } from 'node:fs'; import { join } from 'node:path';
const [root,name,line,subject]=process.argv.slice(2);
const V=new URL('../../packages/sense/dist/',import.meta.url).href;
const {default:format}=await import(V+'story/format.cjs');const {storyDirectories}=await import(V+'story/directory.js');const {regionsOfStory,placesOf,inCheckout}=await import(V+'story/read.js');const {default:m}=await import(V+'test-selection/module-id.cjs');
const {handedOf,classOf}=await import(V+'test-selection/grow-values.js');
const C=new Map(),T={};
for(const d of storyDirectories(root))for(const n of readdirSync(d)){if(!format.readingOf(n))continue;const p=join(d,n),s=format.decodeStory(readFileSync(p));const at=[];
 for(const row of s.rows){const k=row[0]+row[1];if(!C.has(k)){const {regions:[r]}=regionsOfStory(p,{rows:[row]});const f=inCheckout(root,m.pathOf(row[0]));const pl=r&&placesOf(f,r).places;C.set(k,Array.from({length:row[1]},(_,i)=>pl?.[i]?.name===name&&pl[i].startLine===+line?r[i].path:null))}for(const x of C.get(k))at.push(x)}
 const notes=new Map();for(const [a,t] of s.notes)if(t.startsWith('handed '))notes.set(a-1,t);
 let cur=null;const end=()=>{if(cur){const k=cur.c+' -> '+[...new Set(cur.r)].join(' ');T[k]=(T[k]||0)+1}};
 s.visits.forEach((v,i)=>{const x=at[v&0x7fffffff];if(x==null)return;if(x==='entry'&&notes.has(i)){end();const h=handedOf(notes.get(i)).get(subject);cur={c:h===undefined?'?':classOf(h),r:[]}}else if(cur&&x!=='entry')cur.r.push(x)});end();}
console.log(name,subject,Object.entries(T).sort((a,b)=>b[1]-a[1]));
