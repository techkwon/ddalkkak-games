// Real videos and 50-frame GIFs in an isolated browser, without accounts or Google calls.
const {chromium}=require('playwright')
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path')
const out=process.argv[2]||'test-output/previews'
fs.mkdirSync(out,{recursive:true})
const source=fs.readFileSync('webapp/live/index.html','utf8').replace('<base','<meta name="viewport" content="width=device-width,initial-scale=1"><base')
const stamps=JSON.parse(source.match(/^const previewStamps=(\{.*\});$/m)[1])
const media=fs.existsSync('media')?'media':'github/ddalkkak-games/media'
const games=[['11111111','하늘의 정원'],['8b2098a2','오리 구조대와 밀물 문'],['972ce9fd','한 번만 감는 자수틀']].map(([short,title],i)=>{
 const id=Object.keys(stamps).find(k=>k.startsWith(short))||short.repeat(4)
 return {id,share:'https://gemini.google.com/share/'+id,img:'sample_image_'+i,title,prompt:'게임을 만들어 주세요.',genre:'퍼즐 · 반응과 순서',tier:'고급',desc:'길을 연결하고 점수를 얻으세요.'}
})
const [none,second,first]=games
const exceptions=[
 ['038831aa2d09','QWOP','배율',true],
 ['f03cc4f2cfe10673f7773346fc96866f','기찻길 퍼즐','게임판',true],
 ['d0f46e17f223','팩맨 미로','이동',false]
]
for(const [id,title] of exceptions)games.push({...none,id,title,img:'sample_'+id,share:'https://gemini.google.com/share/'+id})
;(async()=>{
 const browser=await chromium.launch({headless:true,channel:process.env.BROWSER_CHANNEL||undefined})
 try{
 for(const [width,height,reduced,saveData] of [[1280,850,false,false],[390,844,false,false],[320,640,true,false],[360,740,false,true]]){
  const p=await browser.newPage({viewport:{width,height},hasTouch:width<700,isMobile:width<700,reducedMotion:reduced?'reduce':'no-preference'})
  const errors=[],calls=[],files=[]
  let method='normal'
  p.setDefaultTimeout(12000)
  p.on('pageerror',err=>errors.push(err.message))
  await p.route('**/*',async r=>{
   const req=r.request(),u=new URL(req.url())
   if(u.hostname==='game.test')return r.fulfill({contentType:'text/html',body:source})
   if(u.hostname==='lh3.googleusercontent.com')return r.fulfill({path:'webapp/art/brand/techkwon-logo.jpg',contentType:'image/jpeg'})
   if(u.hostname==='raw.githubusercontent.com'){
    const name=u.pathname.split('/media/')[1]||''
    calls.push({name,referrer:req.headers().referer||'',cookie:!!req.headers().cookie})
    if(!/^[0-9a-f]{2}\/[0-9a-f]{8}-[0-9a-f]{8}\.(gif|mp4)$/.test(name))return r.abort()
    if(method==='fail')return r.fulfill({status:404,body:'not found',headers:{'access-control-allow-origin':'*'}})
    if(method==='slow')await new Promise(res=>setTimeout(res,950))
    if(process.env.CHECK_REMOTE==='1')return r.continue()
    return r.fulfill({path:path.join(media,name),contentType:name.endsWith('.mp4')?'application/octet-stream':'image/gif',headers:{'access-control-allow-origin':'*'}}).catch(()=>{})
   }
   return r.abort()
  })
  await p.addInitScript(({games,saveData})=>{
   if(saveData)Object.defineProperty(navigator,'connection',{value:{saveData:true}})
   window.google={script:{run:{withFailureHandler(){return this},withSuccessHandler(fn){this.done=fn;return this},getData(){this.done({games})}}}}
   const original=URL.createObjectURL.bind(URL),release=URL.revokeObjectURL.bind(URL)
   window.activeBlobs=new Set()
   URL.createObjectURL=f=>{const u=original(f);window.activeBlobs.add(u);return u}
   URL.revokeObjectURL=u=>{window.activeBlobs.delete(u);release(u)}
  },{games,saveData})
  const click=selector=>p.locator(selector).first()[width<700?'tap':'click']()
  const open=g=>click('[data-open="'+g.id+'"]')
  const close=()=>click('#detail .close')
  const ready=async()=>{
   try{await p.waitForFunction(()=>{const v=document.querySelector('video.playback');return v&&!v.paused&&v.currentTime>.08&&v.videoWidth})}
   catch(e){console.error(errors,calls,await p.locator('#detail').innerText());await shot('error');throw e}
  }
  const released=()=>p.waitForFunction(()=>!window.activeBlobs.size&&!document.querySelector('.playback'))
  const shot=async tag=>{files.push(tag);await p.screenshot({path:out+'/'+width+'-'+tag+'.png'})}
  const checkLarge=async()=>{
   const before=calls.length
   await click('#detail [data-action=zoom]')
   await p.waitForSelector('.fullscreen img.ok')
   assert.equal(await p.locator('.fullscreen .previewKeys').count(),1)
   assert.equal(calls.length,before)
   await click('.fullscreen .playPreview')
   await p.waitForFunction(()=>{
    const v=document.querySelector('.fullscreen .playback')
    return v instanceof HTMLImageElement?v.naturalWidth===480:v?.currentTime>.08
   })
   const view=await p.evaluate(()=>{
    const layer=document.querySelector('.fullscreen')
    const f=layer.querySelector('.playback').getBoundingClientRect(),controls=layer.querySelector('.previewKeys').getBoundingClientRect()
    return {height:f.height,width:f.width,inside:controls.bottom<=innerHeight+1&&controls.top>=f.bottom-1,blobs:window.activeBlobs.size}
   })
   assert.ok(view.height>height*.78&&view.width>=width*.96&&view.inside&&view.blobs===1,JSON.stringify(view))
   await shot('large')
   if(width===390){
    if(await p.locator('.fullscreen img.playback').count()){
     await click('.fullscreen .showGif')
     await released()
    }
    await click('.fullscreen .showGif')
    await p.waitForFunction(()=>document.querySelector('.fullscreen img.playback')?.naturalWidth===480)
    await shot('large-gif')
   }
   if(width===1280)await p.keyboard.press('Escape')
   else await click('.fullscreen [data-action=zoom]')
   await p.waitForSelector('.fullscreen',{state:'detached'})
   await released()
   assert.ok(await p.locator('#detail[open]').count())
   await click('#detail .playPreview')
   await p.waitForFunction(()=>!!document.querySelector('#detail .playback'))
   await click('#detail .playPreview')
   await released()
  }
  await p.goto('https://game.test/')
  if(await p.locator('#bootSkip').isVisible())await click('#bootSkip')
  await p.waitForSelector('.card img.ok')
  for(const [id,title,word,moving] of exceptions){
   await open({id})
   const note=p.locator('#detail .playNote')
   assert.equal(await p.locator('#gameTitle').textContent(),title)
   assert.ok((await note.innerText({timeout:2400})).includes(word))
   assert.equal(await p.locator('#detail .previewKeys').count(),Number(moving))
   assert.equal(await p.locator('#detail .play').getAttribute('href'),'https://gemini.google.com/share/'+id)
   assert.ok(await p.locator('#detail .panel').evaluate(n=>n.scrollWidth<=n.clientWidth+1))
   await close()
  }
  await released()
  calls.length=0
  await open(none);assert.equal(await p.locator('.previewKeys').count(),0)
  assert.equal(await p.locator('#detail .playNote').count(),0)
  await click('#detail [data-action=zoom]')
  await p.waitForSelector('.fullscreen img.ok')
  assert.equal(await p.locator('.fullscreen .previewKeys').count(),0)
  await click('.fullscreen button')
  await p.waitForSelector('.fullscreen',{state:'detached'})
  await close();assert.equal(calls.length,0)
  await open(first)
  if(reduced||saveData){
   await p.waitForTimeout(630);assert.equal(calls.length,0);await click('.playPreview')
  }
  if(!await p.evaluate(()=>!!document.createElement('video').canPlayType('video/mp4; codecs="avc1.64001E"'))){
   await p.waitForFunction(()=>document.querySelector('img.playback')?.naturalWidth===480)
   assert.equal(calls.length,1);assert.ok(calls[0].name.endsWith('.gif'))
   await shot('fallback');await click('.playPreview');await released()
   await checkLarge()
   await close();assert.deepEqual(errors,[]);await p.close()
   console.log(JSON.stringify({width,reduced,saveData,fallback:'gif',passed:true}))
   continue
  }
  await ready()
  const proof=await p.evaluate(()=>{
   const el=document.querySelector('video.playback'),panel=document.querySelector('.panel')
   return {duration:el.duration,muted:el.muted,inline:el.playsInline,frame:el.videoWidth,overflow:panel.scrollWidth-panel.clientWidth,rom:!!document.querySelector('.cartStage'),blobs:window.activeBlobs.size}
  })
  assert.deepEqual(proof,{duration:5,muted:true,inline:true,frame:480,overflow:0,rom:false,blobs:1})
  assert.equal(calls.length,1);assert.ok(calls[0].name.includes('972ce9fd-'))
  await shot('playing')
  if(width===1280){
   await released();assert.equal(await p.locator('.playPreview').innerText(),'다시 보기')
   await click('.playPreview');await ready()
  }
  await click('.showGif')
  await p.waitForFunction(()=>document.querySelector('.playback') instanceof HTMLImageElement&&document.querySelector('.playback').naturalWidth===480)
  assert.equal(await p.locator('video').count(),0)
  await shot('gif')
  if(width===390)await released()
  else await click('.playPreview')
  await released()
  await checkLarge()
  await close();await released()
  if(width===1280){
   // This transition test needs the two sample recordings to be adjacent.
   await p.selectOption('#sort','latest')
   method='slow';const seen=calls.length
   await Promise.all([p.waitForRequest(r=>r.url().endsWith('.mp4')),open(first)])
   method='normal';await click('[data-action="next"]');await ready()
   assert.equal(await p.locator('#gameTitle').innerText(),second.title)
   assert.equal(calls.length,seen+2);assert.ok(calls.at(-1).name.includes('8b2098a2-'))
   await close();await released()
   method='fail';await open(first)
   await p.waitForFunction(()=>document.querySelector('.playPreview')?.textContent==='다시 시도')
   await released();assert.ok(await p.locator('#detail .cover img.ok').count())
   await close()
  }
  assert.ok(calls.every(c=>!c.referrer&&!c.cookie))
  assert.deepEqual(errors,[])
  console.log(JSON.stringify({width,reduced,saveData,proof,requests:calls.length,files,errors,passed:true}))
  await p.close()
 }
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
