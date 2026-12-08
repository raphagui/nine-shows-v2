// Na raiz: PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium node reviews/evidence/ux02a-r4-integrado/comparar.mjs
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from '../../../prototype/node_modules/playwright/index.mjs';
import axe from '../../../prototype/node_modules/axe-core/axe.js';
import {seed} from '../../../prototype/src/seed.mjs';
const out=fileURLToPath(new URL('.',import.meta.url));
const dir=await mkdtemp(join(tmpdir(),'nine-ux02a-'));
const study=execFileSync('git',['show','dddabbb8:docs/design/NINE_UX_STUDY_02_A_R4.html'],{encoding:'utf8'});
const html=await readFile('prototype/offline/nine-shows-p03-r1.html','utf8');
const data=seed();
data.deals=data.deals.filter(d=>d.shows.some(s=>s.id==='aurora'));
data.deals[0].shows[0].city='São Paulo, SP';
data.unavailability=[];
const buyer=data.clients.find(c=>c.id===data.deals[0].clientId);
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE});
const results=[];
try {
  for(const width of [320,390,1024,1440]) {
    for(const ref of [true,false]){
      const page=await browser.newPage({viewport:{width,height:width<500?844:900},locale:'pt-BR',offline:true});
      const url='http://ensaio.test/';
      await page.route(url,r=>r.fulfill({contentType:'text/html',body:ref?study:html}));
      if(!ref) await page.addInitScript(s=>{localStorage.setItem('nine-shows-p03-r1-state-v1',JSON.stringify(s));
        localStorage.setItem('nine-shows-p03-r1-role-v1','admin');},data);
      await page.goto(url+'#agenda');
      if(ref) await page.evaluate(({buyer,deal})=>{
        const source=state.shows[0],s=deal.shows[0];
        state.shows=[{...source,v:1,a:0,c:0,name:s.title,day:s.date,hour:s.time,extra:[],signal:null,total:s.price,fee:s.price,log:0,mode:'fee',status:'Confirmado'}];
        state.clients[0]={...state.clients[0],name:buyer.name,email:buyer.email,phone:buyer.telephone};
        state.blocks=[];pick('2026-12-02');
      },{buyer,deal:data.deals[0]});
      else await page.addScriptTag({content:axe.source});
      async function shot(key) {
        if (!ref) {
          const selectors={agenda:'.month-grid',semana:'.week-view',dia:'.day-panel',lista:'.agenda-list',comercial:'.commercial-list',ficha:'.detail-layout',edicao:'dialog.r4-editor[open]',novo:'#new-form'};
          await page.locator(selectors[key]).waitFor({state:'attached'});
        }
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),key+' em '+width);
        await page.screenshot({path:join(dir,(ref?'ref-':'lab-')+key+'-'+width+'.png'),animations:'disabled'});
        if(!ref){
          const result=await page.evaluate(async()=>{const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}});return r.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}));});
          results.push({key,width,violations:result});
          console.log(key,width,JSON.stringify(result));
        }
      }
      await shot('agenda');
      for(const [label,key] of [['Semana','semana'],['Dia','dia'],['Lista','lista']]){
        await page.getByRole('button',{name:label,exact:true}).click();await shot(key);
      }
      if(ref) await page.locator('[data-nav=commercial]').click();
      else await page.locator('.top-nav [href="#comercial"]').click();
      await shot('comercial');
      if(ref) await page.locator('main [onclick^="openShow"]').first().click();
      else await page.locator('.r4-record').first().click();
      await shot('ficha');
      if(ref) await page.locator('[id^=edit-section-]').first().click();
      else await page.locator('#edit-client').click();
      await shot('edicao');await page.keyboard.press('Escape');
      if(ref) await page.locator('[data-nav=new]').click();
      else await page.goto(url+'#novo');
      if(!ref) await page.addScriptTag({content:axe.source});
      await shot('novo');
      await page.close();
    }
    execFileSync('python',['-c',`from PIL import Image,ImageDraw,ImageFont
from pathlib import Path
import sys
source,out,width=Path(sys.argv[1]),Path(sys.argv[2]),sys.argv[3]
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',16)
for p in source.glob('ref-*-'+width+'.png'):
 n=p.name[4:];a,b=[Image.open(source/(tag+n)).convert('RGB') for tag in ('ref-','lab-')]
 im=Image.new('RGB',(a.width*2+12,a.height+40),'#f3f4ef');d=ImageDraw.Draw(im)
 for x,t,i in [(0,'Estudo UX-02A-R4',a),(a.width+12,'Laboratório integrado',b)]:
  d.text((x+8,8),t,fill='#202820',font=font);im.paste(i,(x,40))
 im.save(out/(n[:-4]+'.webp'),quality=88,method=5)`,dir,out,String(width)]);
  }
  assert.ok(results.every(r=>!r.violations.length),'Rever violações registradas por tela.');
} finally {await browser.close();await rm(dir,{recursive:true,force:true});}
