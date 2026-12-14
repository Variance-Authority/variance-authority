// today.s comparison over stories already kept for one planted file, starting no test: <checkout> <planted folder>
import {readFileSync} from 'node:fs';
const D=new URL('../../packages/sense/dist/story/',import.meta.url).href;
const {compareLoaded}=await import(D+'compare.js'),{listStories,regionsOfStory}=await import(D+'read.js'),stories=(await import(D+'format.cjs')).default;
const {load}=await import('./compare.mjs');
const [root,d]=process.argv.slice(2);
const by=new Map();for(const e of listStories(root)){const k=`${e.file} > ${e.name}`;(by.get(k)??by.set(k,[]).get(k)).push(e)}
console.log('cases',by.size,'with two "again" readings from one run',[...by.values()].filter(v=>v.filter(e=>e.label==='again').length>1).length);
const harness=x=>/story-plant|__P|setup\.mjs|runtime\.mjs/.test(x);
const read=(e,fix)=>{const s=stories.decodeStory(readFileSync(e.path));const clean=n=>n.filter(([,t])=>!t.startsWith('handed v=')).map(([a,t])=>[a,fix?t.replace(/=ref\d+(?!\d)/g,'=ref'):t]);const story={...s,notes:clean(s.notes),beforeNotes:clean(s.beforeNotes)};return{story,...regionsOfStory(e.path,s)}};
const head=load(d+'/head1/story'),files=new Set();
for(const fix of [false,true])for(const label of ['again','plant0','plant2','plant3']){const o=label==='again'?undefined:load(`${d}/${label}/story`),c={};let cut=0,unnoted=0;const ex=[];
 for(const[k,v]of by){const h=v.filter(e=>e.label==='head'),b=v.filter(e=>e.label===label);if(!h.length||!b.length)continue;const p=o?.get(k);if(o&&!(head.get(k)?.state==='pass'&&p?.state==='pass'))continue;
  const H=h.map(e=>read(e,fix)),B=b.map(e=>read(e,fix));if([...H,...B].some(x=>x.story.untaped>0))cut++;if([...H,...B].some(x=>x.story.unnoted>0))unnoted++;
  const t=compareLoaded(root,[{name:'head',readings:H},{name:label,readings:B}]);
  const n=t.only.flatMap(x=>x.places).filter(q=>!harness(q.place.file+(q.at??''))).length,s=t.only.flatMap(x=>x.said).length,r=t.orders.filter(x=>!harness(JSON.stringify(x.pair))).length;
  t.leftOut.forEach(f=>files.add(f));
  const truth=!o?'same side':p.planted?'planted':'no plant hit',a=(c[truth]??={cases:0,parted:0,bySaidOnly:0,leftOut:0,sameButLeftOut:0});a.cases++;if(n+s+r)a.parted++;if(s&&!n&&!r)a.bySaidOnly++;if(t.leftOut.some(f=>!harness(f))){a.leftOut++;if(!(n+s+r))a.sameButLeftOut++}
  if(truth!=='planted'&&n+s+r&&ex.length<3)ex.push(k+' :: '+t.only.flatMap(x=>x.said).slice(0,2).join(' ; '))}
 console.log(fix?'refs normalised':'as is',label,JSON.stringify(c),'tape cut',cut,'lines dropped',unnoted,'\n   ',ex.join('\n    '))}
console.log([...files]);
for(const label of ['plant0','plant2','plant3']){const o=load(`${d}/${label}/story`),g={whole:new Map,first:new Map};let n=0;
 for(const[k,v]of by){const p=o.get(k);if(!p?.planted||p.state!=='pass'||head.get(k)?.state!=='pass')continue;const L=l=>v.filter(e=>e.label===l).map(e=>read(e,true));
  const t=compareLoaded(root,[{name:'head',readings:L('head')},{name:label,readings:L(label)}]);
  const diffs=t.only.flatMap(x=>[...x.places.filter(q=>!harness(q.place.file)).map(q=>x.sides+' into '+(q.at??q.place.file)),...x.said.map(s=>x.sides+' said '+s)]);if(!diffs.length)continue;n++;
  const add=(m,key)=>m.set(key,(m.get(key)??0)+1);add(g.whole,diffs.join('\n'));add(g.first,diffs[0])}
 console.log(label,'parted',n,'entries by whole set',g.whole.size,'by first listed',g.first.size,[...g.first].sort((a,b)=>b[1]-a[1]).slice(0,4))}
