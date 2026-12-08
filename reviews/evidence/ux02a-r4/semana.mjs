// Executar na raiz da branch experimental.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {chromium} from '../../../prototype/node_modules/playwright/index.mjs';
import axe from '../../../prototype/node_modules/axe-core/axe.js';
import {seed} from '../../../prototype/src/seed.mjs';

const base=fileURLToPath(new URL('.',import.meta.url));
const reference=execFileSync('git',['show','1a3f5683:docs/design/NINE_UX_STUDY_02_A_R4.html'],{encoding:'utf8'});
const offline=await readFile('prototype/offline/nine-shows-p03-r1.html','utf8');
const state=seed();
state.deals=state.deals.filter(d=>d.shows.some(s=>s.id==='aurora'));
state.deals[0].shows[0].city='São Paulo, SP';
state.unavailability=[];
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE});
try {
  for (const width of [320,390,1024,1440]) {
    const context=await browser.newContext({viewport:{width,height:width<500?844:900},offline:true,locale:'pt-BR'});
    for(const study of [true,false]){
      const name=study?'r4':'laboratorio';
      const url='http://'+name+'.test/';
      await context.route(url,r=>r.fulfill({contentType:'text/html',body:study?reference:offline}));
      const page=await context.newPage();
      await page.goto(study ? url : url+'#agenda');
      if(study) await page.evaluate(()=>{
        state.shows=[{...state.shows[0],v:1,a:0,name:'Festival Aurora',day:'2026-12-02',hour:'22:00',extra:[]}];
        state.blocks=[]; pick('2026-12-02');
      });
      else {
        await page.evaluate(s=>{
          localStorage.setItem('nine-shows-p03-r1-state-v1',JSON.stringify(s));
          localStorage.setItem('nine-shows-p03-r1-role-v1','admin');
        },state);
        await page.reload();
      }
      await page.getByRole('button',{name:'Semana',exact:true}).click();
      await page.getByText('Festival Aurora',{exact:true}).waitFor();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      const panel=page.locator(study?'.compact-list':'.week-view');
      await panel.screenshot({path:base+name+'-'+width+'.png'});
      if(!study) {
        await page.addScriptTag({content:axe.source});
        const violations=await page.evaluate(async()=>(await axe.run('.week-view')).violations.map(v=>v.id));
        assert.deepEqual(violations,[]);
        await page.locator('.week-row').click();
        await page.getByRole('dialog').waitFor();
        await page.keyboard.press('Escape');
        assert.equal(await page.evaluate(()=>document.activeElement.classList.contains('week-row')),true);
        console.log(width+' px · sete datas, Festival Aurora, resumo e retorno ao foco; axe sem violações no painel.');
      }
      await page.close();
    }
    await context.close();
  }
} finally {await browser.close();}
