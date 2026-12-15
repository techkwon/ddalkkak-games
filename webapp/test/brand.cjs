// Offline test of the production HTML with the project logo and a held catalog.
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
const source=fs.readFileSync('webapp/live/index.html','utf8').replace('<base','<meta name="viewport" content="width=device-width,initial-scale=1"><base');
const logo=fs.readFileSync('webapp/art/brand/techkwon-logo.jpg').toString('base64');
const out=process.argv[2];
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const b=await chromium.launch();
 try{
  for(const [width,height,reduced] of [[1280,800],[375,740],[320,640],[740,360],[320,480],[390,765],[320,560,true],[568,277],[1024,600]]){
   const p=await b.newPage({viewport:{width,height},hasTouch:width<800,isMobile:width<800,reducedMotion:reduced?'reduce':'no-preference'});
   const e=[];p.on('pageerror',err=>e.push(err.message));
   await p.route('**/*',r=>r.request().url()==='https://boot.test/'?r.fulfill({contentType:'text/html',body:source}):r.abort());
   await p.addInitScript(()=>{window.google={script:{run:{withFailureHandler(){return this},withSuccessHandler(){return this},getData(){window.holdReady=true}}}}});
   await p.goto('https://boot.test/');await p.waitForFunction(()=>window.holdReady);
   const info=await p.evaluate(async()=>{
    const card=document.querySelector('.tkSeal img');await card.decode();
    const boot=document.querySelector('#boot'),a=boot.getAnimations({subtree:true});
    for(const t of a){t.pause();t.currentTime=1650}
    const box=q=>{const r=boot.querySelector(q).getBoundingClientRect();return [r.x,r.y,r.right,r.bottom].map(Math.round)};
    return {logo:[card.naturalWidth,card.naturalHeight],animations:a.length,stars:document.querySelectorAll('.tkSeal .sparkle').length,logoBox:box('.tkSeal img'),title:box('.bootTitle'),console:box('.bootConsole'),skip:box('#bootSkip'),overflow:Math.max(boot.scrollHeight-innerHeight,boot.scrollWidth-innerWidth)};
   });
   assert.equal(await p.evaluate(()=>document.querySelector('.tkSeal img').src.split(',')[1]),logo);
   const id=width+'x'+height;
   await p.screenshot({path:out+'/'+id+'.png'});
   const ok=!e.length&&info.logo[0]===460&&info.skip[3]<=height+1&&info.overflow<=1&&info.logoBox[1]>=0&&info.logoBox[0]>0&&(reduced?info.animations===0:info.stars===8);
   console.log(JSON.stringify({id,ok,...info,e}));
   if(!ok)process.exitCode=1;
   await p.close()
  }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
