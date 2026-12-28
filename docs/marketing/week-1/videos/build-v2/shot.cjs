const {chromium}=require("D:/Dev/Kadao/node_modules/playwright");
(async()=>{let b;try{b=await chromium.launch()}catch{b=await chromium.launch({channel:"chrome"})}
const c=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2.5,isMobile:true,hasTouch:true});
await Promise.all([["guide","/weekend-guide"],["read","/weekend-guide/read"],["restaurants","/restaurants"]].map(async([n,u])=>{const p=await c.newPage();
 try{const r=await p.goto("https://kadao.app"+u,{waitUntil:"load",timeout:40000});await p.waitForTimeout(3000);await p.getByText("Decline analytics").first().click({timeout:12000}).catch(e=>console.log("no banner",String(e).slice(0,120)));await p.waitForTimeout(500);
 for(let y=0;y<5000;y+=600){await p.evaluate(v=>scrollTo(0,v),y);await p.waitForTimeout(200)} await p.evaluate(()=>scrollTo(0,0));await p.waitForTimeout(500);
 const h=await p.evaluate(()=>document.body.scrollHeight);await p.screenshot({path:__dirname+"/screens/"+n+".png",fullPage:true});console.log(n,r.status(),p.url(),h)}catch(e){console.log(n,String(e).slice(0,200))}}));
await b.close()})()
