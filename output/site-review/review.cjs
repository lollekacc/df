const {chromium}=require('C:/Users/JOHNM/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const fs=require('node:fs');
const routes={'index':'Startsidan','mobilabonnemang':'Mobilabonnemang','familjabonnemang':'Familjabonnemang','5g-bredband':'Bredband','jamfor-tackning':'Jämför täckning','surfkalkyl':'Surfkalkyl','varukorg':'Varukorg','login':'Logga in','om-oss':'Om oss','foretag':'Företag','kontakt':'Kontakt','paket':'Paket','account':'Mina sidor','bestallning':'Beställning','villkor':'Villkor','integritetspolicy':'Integritetspolicy','angerratt':'Ångerrätt','demo-avtalssammanfattning':'Demoavtal'};
(async()=>{
const browser=await chromium.launch();
try {
for(const width of [1440,390]){
const pages=[];
for(const [slug,title] of Object.entries(routes)){
const page=await browser.newPage({viewport:{width,height:width===390?844:900},reducedMotion:'reduce'});
await page.addInitScript(()=>{sessionStorage.setItem('dealettChatAutoOpenedV2','true');sessionStorage.setItem('dealett_user',JSON.stringify({name:'Demo Kund',authMode:'demo'}));});
if(['bestallning','varukorg'].includes(slug)) await page.addInitScript(()=>{localStorage.setItem('dealettCart',JSON.stringify([{cartItemId:'review-demo',operator:'Telenor',title:'Obegränsat Plus',logo:'images/telenor.svg',data:'Obegränsad surf',price:629,monthlyPrice:629,persons:1,phoneLines:1,productType:'mobile',rewards:{'ICA Maxi':4000},rewardTotal:4000}]));});
await page.goto('http://127.0.0.1:41787/'+slug+'.html',{waitUntil:'domcontentloaded'});
await page.evaluate(()=>Promise.resolve(window.DEALETT_includesReady));
await page.evaluate(()=>document.fonts.ready);
if(slug==='varukorg')await page.locator('#cartDrawer .cart-summary-card').waitFor();
const info=await page.evaluate(()=>({path:location.pathname,overflow:document.documentElement.scrollWidth-innerWidth,heading:document.querySelector('h1')?.innerText,broken:[...document.images].filter(x=>x.complete&&!x.naturalWidth&&x.getBoundingClientRect().width>0).map(x=>x.getAttribute('src'))}));
if(info.overflow||info.broken.length||info.path!=='/'+slug+'.html')console.log(width,slug,JSON.stringify(info));
if (['account','paket','villkor','integritetspolicy','bestallning'].includes(slug)) await page.screenshot({path:'output/site-review/'+slug+'-'+width+'.jpg',type:'jpeg'});
const shot=await page.screenshot({type:'jpeg',quality:78});pages.push({title:slug==='account'||slug==='bestallning'||slug==='varukorg'?title+' (demo)':title,shot:shot.toString('base64')});await page.close();
}
const mobile=width===390, cols=mobile?6:3, card=mobile?188:420;
const sheet=await browser.newPage({viewport:{width:cols*(card+16)+32,height:900}});
await sheet.setContent('<meta charset=utf-8><style>*{box-sizing:border-box}body{margin:0;padding:20px 24px;background:#eeeae1;color:#27362e;font:16px Arial}h1{margin:0 0 18px;font-size:24px}main{display:grid;gap:16px;grid-template-columns:repeat('+cols+',1fr)}figure{margin:0}img{display:block;width:100%;height:auto;border:1px solid #cdcbbf}figcaption{margin:0 0 6px;font-weight:bold}</style><h1>Dealett · '+(mobile?'Mobil':'Desktop')+'</h1><main>'+pages.map(x=>'<figure><figcaption>'+x.title+'</figcaption><img src="data:image/jpeg;base64,'+x.shot+'"></figure>').join('')+'</main>');
await sheet.screenshot({path:'output/site-review/'+(mobile?'mobile':'desktop')+'.jpg',fullPage:true,quality:90});await sheet.close();
}
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
