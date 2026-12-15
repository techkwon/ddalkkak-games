// No external requests. Interact with the same DOM as the published site.
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
const source=fs.readFileSync('webapp/live/index.html','utf8').replace('<base','<meta name="viewport" content="width=device-width,initial-scale=1"><base');
const out=process.argv[2]||'test-output/motion';
const data={games:Array.from({length:45},(_,i)=>{
  const id=(10000+i).toString(16).padStart(32,'0');
  return {id,title:'별빛 퍼즐 '+(i+1),img:'test_cover_'+i,tier:'초급',share:'https://gemini.google.com/share/'+id,genre:'퍼즐',desc:'세 칸을 이어요.',prompt:'타일 퍼즐을 만들어 줘.'};
})};
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const b=await chromium.launch();
 try{
 for (const [width,height,reduced] of [[1280,800,false],[390,844,false],[320,640,true]]){
  const mobile=width<600, p=await b.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile,reducedMotion:reduced?'reduce':'no-preference'});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(6000);
  await p.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.host==='dk-motion.invalid')return r.fulfill({contentType:'text/html',body:source});
   if(u.host==='lh3.googleusercontent.com')return r.fulfill({contentType:'image/jpeg',path:'webapp/art/brand/techkwon-logo.jpg'});
   return r.abort()
  });
  await p.addInitScript(d=>{window.google={script:{run:{withFailureHandler(){return this},withSuccessHandler(fn){this.ok=fn;return this},getData(){this.ok(d)}}}}},data);
  await p.goto('https://dk-motion.invalid/');
  if(!reduced)await p.locator('#bootSkip').click();
  await p.locator('#boot').waitFor({state:'hidden'});
  await p.waitForSelector('.card img.ok');
  const tick=()=>p.evaluate(async()=>{for(let i=0;i<4;i++)await new Promise(requestAnimationFrame)});
  const click=async s=>p.locator(s).first()[mobile?'tap':'click']();
  const coins=()=>p.locator('.coinPop').count();
  const empty=async()=>mobile?p.touchscreen.tap(5,134):p.mouse.click(32,151);
  const stats=()=>p.evaluate(()=>({background:document.querySelector('.nightSky').getAnimations({subtree:true}).filter(a=>a.playState==='running').length,stars:getComputedStyle(document.querySelector('.scene .stars')).translate,overflow:document.documentElement.scrollWidth-innerWidth,shown:document.querySelectorAll('.card').length}));
  await tick();const initial=await stats();
  await empty();await tick();assert.equal(await coins(),reduced?0:1);
  if(!reduced){
   await p.evaluate(()=>{for(const a of document.querySelector('.coinPop').getAnimations({subtree:true})){a.pause();a.currentTime=210}});
   await p.screenshot({path:out+'/'+width+'-coin.png'});
   await p.evaluate(()=>{for(const a of document.querySelector('.coinPop').getAnimations({subtree:true}))a.play()});
   if(!mobile){for(let i=0;i<10;i++)await empty();assert.ok(await coins()<=6)}
   await p.waitForFunction(()=>!document.querySelector('.coinPop'));
  }
  await click('#query');assert.equal(await coins(),0);
  await p.evaluate(()=>scrollBy({top:166,behavior:'instant'}));await tick();
  const middle=await stats();assert.equal(middle.overflow,0);assert.equal(initial.background,reduced?0:2);
  if(!reduced)assert.notEqual(middle.stars,initial.stars);
  await p.evaluate(()=>{scrollTo({top:innerHeight*1.15,behavior:'instant'})});await tick();
  const entering=await p.evaluate(()=>document.getAnimations().filter(a=>a.effect?.target?.classList.contains('card')&&a.effect?.getKeyframes().some(k=>k.translate)).length);
  if(reduced)assert.equal(entering,0);else assert.ok(entering>0,'cards should enter on scroll');
  await p.evaluate(()=>scrollTo({top:0,behavior:'instant'}));await tick();
  await click('.cardOpen');await tick();assert.equal(await coins(),0);
  assert.equal((await stats()).background,0);
  await click('#detail .close');assert.equal(await coins(),0);
  await p.evaluate(()=>scrollTo({top:0,behavior:'instant'}));await tick();
  if(!reduced){await empty();await click('#motion');assert.equal(await coins(),0);assert.equal((await stats()).background,0);await empty();assert.equal(await coins(),0);await click('#motion');await empty();assert.equal(await coins(),1)}
  assert.deepEqual(errors,[]);console.log(JSON.stringify({width,initial,middle,entering,errors,passed:true}));await p.close();
 }
 } finally {await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
