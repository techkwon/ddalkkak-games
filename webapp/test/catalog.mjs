// node webapp/test/catalog.mjs [snapshot.json] [기대 제목 JSON] [출력 경로]
import fs from 'node:fs';
import vm from 'node:vm';
import { strict as assert } from 'node:assert';
const read = f => fs.readFileSync(f, 'utf8');
const src = n => read(new URL('../live/' + n, import.meta.url));
const { games } = process.argv[2] ? JSON.parse(read(process.argv[2])) : {
  games: ['초급','중급','고급'].map((tier,i) => {
    const id = String(i+1).repeat(32);
    return {id, tier, prompt:'「별빛 타일 '+i+'」을 만들어 줘.\n[공통 조건] 키보드', genre:'퍼즐 · 조합', desc:'세 칸을 잇는다.', share:'https://gemini.google.com/share/'+id, img:'thumbnail_id_'+i};
  })
};
const props = Object.fromEntries(games.filter(g=>g.img).map(g=>['pv:'+g.id,g.img]));
const sheets = {getSheetByName(name){
  if (name==='추천태그') return null;
  const list=games.filter(g=>g.tier===name);
  return {getLastRow:()=>list.length+1,getRange(r,c,n,w){
    assert.deepEqual([r,c,n,w],[2,2,list.length,4]);
    return { getValues:()=>list.map(g=>[g.prompt,g.share,g.genre,g.desc]) };
  }};
}};
const cache = new Map();
const context = vm.createContext({
  SpreadsheetApp:{openById:()=>sheets},
  PropertiesService:{getScriptProperties:()=>({getProperties:()=>props, getProperty:key=>key==="sheetId"?"offline-sheet":null})},
  CacheService:{getScriptCache:()=>({
    get:key=>cache.get(key),
    getAll:keys=>Object.fromEntries(keys.map(k=>[k,cache.get(k)])),
    putAll:obj=>Object.entries(obj).forEach(([k,v])=>cache.set(k,v))
  })},
  Session:{getActiveUser:()=>({getEmail:()=>''}),getEffectiveUser:()=>({getEmail:()=>'owner@example.invalid'})}
});
vm.runInContext(src('Tags.js')+'\n'+src('Code.js'),context);
const call=expr=>vm.runInContext(expr,context);
assert.throws(()=>call('setupAll()'),/주인|소유자/);
const data=JSON.parse(JSON.stringify(call('getData()')));
assert.equal(data.games.length,games.length);
assert.equal(new Set(data.games.map(g=>g.id)).size,games.length);
const titles=process.argv[3]?new Map(JSON.parse(read(process.argv[3])).map(g=>[g.id,g.title])):null;
for(const [n,g] of data.games.entries()){
  for(const key of ['id','tier','share','prompt','genre','desc','img']) assert.equal(g[key],games[n][key],key+' @ '+n);
  assert.ok(g.title);
  if(titles?.has(g.id))assert.equal(g.title,titles.get(g.id),'title @ '+n);
}
const hit=call('getData()');
assert.equal(JSON.stringify(hit),JSON.stringify(data));
assert.ok(cache.size);
const maxBytes = Math.max(...Array.from(cache.values(),v=>Buffer.byteLength(v)));
cache.delete([...cache.keys()].find(k=>k.endsWith(':0')));
assert.equal(call('getData().games.length'),games.length);
if (titles) {
  assert.ok(maxBytes<=100000,'cache '+maxBytes);
  assert.equal(call("shareId_('https://example.org/share/123456789abc')"),'');
  assert.equal(call("shareId_('https://gemini.google.com/share/123456789abcd/extra')"),'');
  assert.equal(call("shareId_('https://gemini.google.com/share/123456789abc?hl=ko')"),'123456789abc');
  assert.equal(call("shareId_('javascript:alert(1)//share/123456789abc')"),'');
  assert.ok(!src('index.html').includes('ensurePreviews'));
  assert.ok(!src('Code.js').includes('.setTrashed('));
  assert.equal(data.games.find(g=>g.id.startsWith('1675e235'))?.title ?? '3D 블록 쌓기','3D 블록 쌓기');
}
if(process.argv[4]) fs.writeFileSync(process.argv[4],JSON.stringify(data));
console.log(JSON.stringify({items:data.games.length,uniqueIds:new Set(data.games.map(g=>g.id)).size,missingImages:data.games.filter(g=>!g.img).length,maxBytes,tests:'preserved sheet values, owner guard, cache, incomplete cache'+(titles?', titles, allowlist, size, no trash':'')}));
