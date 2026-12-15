// Run from the repository root. Network is mocked, including the Apps Script bridge.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const source = fs.readFileSync('webapp/live/index.html','utf8')
  .replace('<base','<meta name="viewport" content="width=device-width,initial-scale=1"><base')
const games = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2])).games :
  Array.from({length:63},(_,i)=>{
    const id = (2000+i).toString(16).padStart(12,'0')
    return {id,share:'https://gemini.google.com/share/'+id,img:'test_cover_'+i,
      title:'별빛 퍼즐 '+(i+1),tier:['초급','중급','고급'][i%3],genre:'퍼즐'}
  })
const ids = games.map(g=>g.id)
const byId = new Map(games.map(g=>[g.id,g]))
const root = 'https://order.invalid/'
async function test(browser,width) {
  const mobile = width<600
  const p = await browser.newPage({viewport:{width,height:820},isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'})
  const errors = []
  p.setDefaultTimeout(8000)
  p.on('pageerror',e=>errors.push(e.message))
  await p.route('**/*',r=>{
    if (r.request().url()===root) return r.fulfill({contentType:'text/html',body:source})
    if (new URL(r.request().url()).hostname==='lh3.googleusercontent.com')
      return r.fulfill({contentType:'image/jpeg',path:'webapp/art/brand/techkwon-logo.jpg'})
    return r.abort()
  })
  await p.addInitScript(games=>{
    window.google={script:{run:{withFailureHandler(){return this},withSuccessHandler(fn){this.done=fn;return this},getData(){this.done({games})}}}}
  },games)
  const all = ()=>p.evaluate(()=>{
    const more=document.querySelector('#more')
    while(!more.hidden){
      const before=document.querySelector('#shelf').childElementCount
      more.click()
      if(document.querySelector('#shelf').childElementCount<=before)throw Error('No new cards')
    }
    return Array.from(document.querySelectorAll('#shelf .card'),node=>node.dataset.id)
  })
  const open = async reload=>{
    if(reload)await p.reload()
    else await p.goto(root)
    await p.waitForSelector('#boot',{state:'hidden'})
    await p.waitForSelector('.cardOpen')
    assert.equal(await p.inputValue('#sort'),'random')
    const order=await all()
    assert.deepEqual([...order].sort(),[...ids].sort())
    return order
  }
  const order=await open(false)
  await p.click('#tiers [data-tier="초급"]')
  assert.deepEqual(await all(),order.filter(id=>byId.get(id).tier==='초급'))
  await p.click('#reset')
  await p.fill('#query',byId.get(order[1]).title)
  await p.waitForFunction(n=>Number(document.querySelector('#count').textContent)<n,games.length)
  assert.ok((await all()).includes(order[1]))
  await p.click('#clear')
  await p.waitForFunction(n=>Number(document.querySelector('#count').textContent)===n,games.length)
  await p.click('#listMode')
  assert.deepEqual(await all(),order)
  await p.click('#gridMode')
  await p.locator('.cardOpen').first().click()
  await p.click('[data-action="next"]')
  assert.equal(await p.locator('#gameTitle').textContent(),byId.get(order[1]).title)
  await p.click('#detail .close')
  await p.click('[data-view="history"]')
  assert.deepEqual(await all(),[order[1],order[0]])
  await p.click('[data-view="all"]')
  assert.deepEqual(await all(),order)
  for(const [sort,expected] of [['latest',[...ids].reverse()],['first',ids],['random',order]]){
    await p.selectOption('#sort',sort)
    assert.deepEqual(await all(),expected)
  }
  await p.selectOption('#sort','name')
  const titles=(await all()).map(id=>byId.get(id).title)
  assert.deepEqual(titles,[...titles].sort((a,b)=>a.localeCompare(b,'ko',{numeric:true})))
  await p.click('#home')
  assert.deepEqual(await all(),order)
  await p.selectOption('#sort','latest')
  const next=await open(true)
  assert.notDeepEqual(order,next)
  assert.deepEqual(errors,[])
  console.log(JSON.stringify({width,count:order.length,first:order.slice(0,3),reloaded:next.slice(0,3),passed:true}))
  await p.close()
}
;(async()=>{
  const browser=await chromium.launch()
  try {for(const width of [1440,390])await test(browser,width)}
  finally {await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1})
