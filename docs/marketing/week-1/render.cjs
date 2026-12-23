const {chromium}=require('playwright'),fs=require('fs'),sharp=require('sharp')
process.chdir(__dirname)
const rows=[
['21-1',8,0,'WEEKEND GUIDE   /   1 OF 5','2 araw sa Bolinao','Isang gabi, apat na stop. Swipe para sa ruta.'],
['21-2',0,1,'DAY 1    /    UMAGA                                  2 OF 5','Cape Bolinao','Sa labas ng lighthouse muna para sa litrato.'],
['21-3',2,2,'DAY 1    /    HAPON                                  3 OF 5','Patar Beach','Pagkatapos mag-check in, tambay hanggang sunset.'],
['21-4',6,1,'DAY 2    /    UMAGA                                  4 OF 5','Bolinao Falls','Pumili ng isang falls. Check muna kung bukas.'],
['21-5',7,0,'DAY 2    /    TANGHALI                           5 OF 5','Balik sa bayan','Ikot sa Poblacion at kain bago bumiyahe pauwi.'],
['22',1,0,'STAY CHECKLIST','Kasya ba lahat?','Bago mag-book, bilangin ang kama at alamin ang bayad sa extra guest.'],
['23',2,2,'PATAR BEACH','Dito tayo sa dulo ng araw.','Sino ang gusto mong kasama sa sunset?'],
['24',3,1,'SAKAY SA BOLINAO','Magkano po lahat?','Linawin kung per head o buong tricycle ang presyo bago sumakay.'],
['25',4,2,'MULA SA KADAO','Maligayang Pasko!','Para sa mga nasa biyahe at sa mga naghihintay sa bahay.'],
['26',5,0,'KAIN SA BOLINAO','Extra rice, please.','Inihaw na isda, kalamansi, at kuwentuhan sa tabi ng dagat.'],
['27',6,1,'BOLINAO POLL','Dagat o falls?','Isang hapon lang ang libre mo. Saan ka pupunta?']
]
const data=(p,t='image/png')=>'data:'+t+';base64,'+fs.readFileSync(p).toString('base64')
;(async()=>{
const browser=await chromium.launch()
try{
const page=await browser.newPage({viewport:{width:1080,height:1350}})
const art=data('art.png'), logo=data('../../../apps/web/public/icon-192.png')
const font=w=>data('../../../node_modules/@expo-google-fonts/plus-jakarta-sans/'+w+'/PlusJakartaSans_'+w+'.ttf','font/ttf')
fs.mkdirSync('posts',{recursive:true})
const tiles=[]
for(const [id,n,c,label,title,body] of rows){
await page.setContent(`<style>@font-face{font-family:J;src:url(${font('800ExtraBold')});font-weight:800}@font-face{font-family:J;src:url(${font('500Medium')});font-weight:500}
body{margin:0;background:${['#FFF4F4','#EAF2FF','#FFD6E0'][c]};color:#111827;font:800 36px J}
section{height:865px;background:url(${art}) ${-5-n%3*1090}px ${-5-Math.floor(n/3)*1090-(n===0||n===7?0:115)}px/3270px 3270px}
header{display:flex;align-items:center;gap:14px;background:white;width:max-content;padding:10px 25px 10px 10px;border-radius:24px;position:absolute;left:48px;top:46px;letter-spacing:-2px;font-size:44px}
img{width:68px;border-radius:17px}main{padding:48px 60px}small{font-size:25px;letter-spacing:4px;color:#554398;white-space:pre}h1{margin:17px 0 23px;letter-spacing:-5px;font-size:104px;white-space:nowrap;line-height:1.15}p{font:500 40px/1.31 J;margin:0;letter-spacing:-1px}footer{position:absolute;bottom:40px;left:60px;right:60px;display:flex;align-items:center;justify-content:space-between;font-size:32px;letter-spacing:-1px}
</style><section></section><header><img src="${logo}">Kadao</header><main><small>${label}</small><h1>${title}</h1><p>${body}</p></main><footer><svg width="174" height="36"><path d="M4 18q20 -22 41 0t41 0t41 0t41 0" fill="none" stroke="#3A86FF" stroke-width="8" stroke-linecap="round"/></svg>kadao.app</footer>`)
await page.evaluate(async()=>{await document.fonts.ready;const h=document.querySelector('h1');let s=104;while(h.scrollWidth>960&&s>60)h.style.fontSize=--s+'px';if(document.querySelector('p').getBoundingClientRect().bottom>1250||document.body.scrollWidth>1080)throw Error(h.innerText)})
const i=tiles.length
tiles.push({input:await sharp(await page.screenshot({path:'posts/dec-'+id+'.png'})).resize(216).png().toBuffer(),left:i%4*220,top:Math.floor(i/4)*274})
}
await sharp({create:{width:880,height:822,channels:3,background:'#fff'}}).composite(tiles).png().toFile('preview.png')
}finally{await browser.close()}
})()
