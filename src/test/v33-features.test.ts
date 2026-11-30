import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {describe,it,expect,vi} from 'vitest';
import worker from '../../worker/src/index.js';
const {JSDOM}=createRequire(import.meta.url)('jsdom');

async function bootFull(initial:Record<string,unknown>={},overrides:Record<string,unknown>={}){
 const dom=new JSDOM('<div id="hp-stem-demo"><div data-demo-app></div></div>',{url:'https://ckeyp8.github.io/hanzi-pocket-web/',runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window,doc=w.document;
 Object.assign(w,{structuredClone,confirm:()=>true});
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 w.HTMLDialogElement.prototype.close=function(){this.open=false;};
 const saved:any[]=[];
 const workerCalls:any[]=[];
 w.fetch=async(url:any,init?:any)=>{
  const href=String(url);
  if(href.includes('workers.dev')){
   const body=JSON.parse(init?.body||'{}');
   workerCalls.push({url:href,body});
   if(href.endsWith('/translate'))return {ok:true,status:200,json:async()=>({english:body.text||'I want hot tea.',chinese:'我想喝热茶。',pinyin:'Wǒ xiǎng hē rè chá.'})} as any;
   if(href.endsWith('/check-sentence'))return {ok:true,status:200,json:async()=>({standardStars:3,bonusStars:2,usedStandard:body.standardWords.map((x:any)=>x.hanzi),usedBonus:body.bonusWords.map((x:any)=>x.hanzi),ruleFollowed:true,verdict:'Outstanding · 5 Stars!',naturalChinese:body.sentence,naturalPinyin:'Wǒ zài túshūguǎn xuéxí.',englishMeaning:'I study in the library.',tip:'Great sentence and natural word order!'})} as any;
  }
  return {ok:true,json:async()=>JSON.parse(readFileSync('public/'+new URL(href).pathname.split('/').at(-1),'utf8'))} as any;
 };
 (w as any).HPAppConfig={
  production:true,version:'3.3.0',offlineReady:true,
  initialPayload:{format:'hanzi-pocket',version:3,state:{
   panel:'review',mode:'normal',
   saved:['hsk2026-3','hsk2026-5','hsk2026-1','hsk2026-2','hsk2026-4','hsk2026-6'],
   customWords:[],groups:[{id:'g1',name:'Daily Basics'}],
   memberships:{'hsk2026-3':['g1'],'hsk2026-5':['g1']},
   progress:{},queues:{},...initial
  }},
  save:async(value:any)=>{saved.push(structuredClone(value));},
  lookup:async(h:string)=>{
   const map:Record<string,{pinyin:string;meaning:string}[]>={
    '书':[{pinyin:'shū',meaning:'book; CL:本[ben3],冊|册[ce4],部[bu4]'}],
    '图书馆':[{pinyin:'túshūguǎn',meaning:'library; CL:家[jia1],個|个[ge4]'}],
    '学习':[{pinyin:'xuéxí',meaning:'to study; to learn'}],
    '我':[{pinyin:'wǒ',meaning:'I; me'}],
    '在':[{pinyin:'zài',meaning:'at; in'}]
   };
   return map[h]??[];
  },
  ...overrides
 };
 for(const file of ['pocket-quiz.js','pocket-linguistics.js','pocket-soup.js','pocket-app.js']){
  w.eval(readFileSync('public/'+file,'utf8'));
 }
 for(let i=0;i<100&&!doc.querySelector('.hp-nav,.hp-study');i++)await new Promise(r=>setTimeout(r,5));
 const click=(action:string)=>{
  const scope=doc.querySelector('dialog[open]')||doc;
  const el=scope.querySelector(`[data-action="${action}"]`) as HTMLElement;
  expect(el,action).not.toBeNull();
  el.click();
 };
 return {dom,w,doc,saved,workerCalls,click};
}

describe('Measure words on flashcards',()=>{
 it('parses simplified measure words with tone marks and displays them on revealed flashcards',async()=>{
  const {dom,w,doc,click}=await bootFull({panel:'hsk',deck:'hsk-1',study:true,revealed:false,queues:{'hsk-1:normal':['hsk2026-3']}});
  const ling=(w as any).HanziPocketLinguistics;
  expect(ling.parseCLFromMeaning('book; CL:本[ben3],冊|册[ce4],部[bu4]')).toEqual([{h:'本',p:'běn'},{h:'册',p:'cè'},{h:'部',p:'bù'}]);
  expect(ling.cleanMeaning('(coll.) father; dad; CL:位[wei4]')).toBe('(coll.) father; dad');
  expect(ling.syncMeasureWords('烧杯','beaker')).toEqual([{h:'个',p:'gè'},{h:'只',p:'zhī'}]);

  click('reveal');
  const pill=doc.querySelector('[data-measure-pill]');
  expect(pill).not.toBeNull();
  expect(pill?.textContent).toContain('位');
  expect(pill?.textContent).toContain('wèi');
  expect(doc.querySelector('.hp-meaning')?.textContent).not.toContain('CL:');
  dom.window.close();
 });
});

describe('Lateral side menu order & dark mode',()=>{
 it('keeps existing core modes at the top and puts new Sentence Studio modes at the bottom',async()=>{
  const {dom,doc,click}=await bootFull();
  click('menu-open');
  const items=[...doc.querySelectorAll('.hp-drawer-item')].map(el=>el.getAttribute('data-action'));
  expect(items).toEqual(['drawer-flashcards','drawer-dictation','quiz-open','nav-sentences','nav-soup']);
  expect(doc.querySelector('.hp-masthead')?.textContent).not.toContain('Tones');
  click('cycle-theme');
  expect(doc.documentElement.dataset.theme).toBe('dark');
  dom.window.close();
 });
});

describe('Daily Sentences & Sentence Pocket',()=>{
 it('adds sentences with online Qwen translation or offline auto-pinyin, reveals tappable words, and saves words to My Pocket',async()=>{
  const {dom,w,doc,click,saved,workerCalls}=await bootFull({aiUrl:'https://hanzi-pocket-ai.example.workers.dev'});
  click('nav-sentences');
  // Add a sentence using Qwen Worker online translation
  click('open-add-sentence');
  const form=doc.querySelector('form[data-form="sentence"]') as HTMLFormElement;
  (form.elements.namedItem('en') as HTMLTextAreaElement).value='I want hot tea.';
  click('sentence-translate');
  await vi.waitFor(()=>expect(workerCalls.length).toBe(1));
  await vi.waitFor(()=>expect((doc.querySelector('form[data-form="sentence"] [name="zh"]') as HTMLTextAreaElement).value).toBe('我想喝热茶。'));
  // User edits before saving
  (doc.querySelector('form[data-form="sentence"] [name="zh"]') as HTMLTextAreaElement).value='我在图书馆学习。';
  (doc.querySelector('form[data-form="sentence"] [name="pinyin"]') as HTMLInputElement).value='';
  doc.querySelector('form[data-form="sentence"]')!.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  await vi.waitFor(()=>expect(saved.at(-1)?.state.sentences).toHaveLength(1));
  expect(saved.at(-1).state.sentences[0].pinyin).toContain('túshūguǎn');

  // Practice English -> Tap to reveal Chinese + tappable words -> Save word
  click('sentence-reveal');
  await vi.waitFor(()=>expect(doc.querySelectorAll('.hp-token.is-word').length).toBeGreaterThan(0));
  const libIdx=[...doc.querySelectorAll('.hp-token.is-word')].findIndex(el=>el.textContent?.includes('图书馆'));
  expect(libIdx).toBeGreaterThanOrEqual(0);
  const libBtn=[...doc.querySelectorAll('.hp-token.is-word')][libIdx] as HTMLElement;
  libBtn.click();
  click('save-sentence-word');
  await vi.waitFor(()=>expect(doc.querySelector('.hp-toaster')?.textContent).toContain('图书馆'));

  // Switch deck cleanly via bottom sheet to STEM & HSK
  click('open-sentence-decks');
  click('pick-sdeck-auto-stem');
  expect(doc.querySelector('.hp-deck-picker')?.textContent).toContain('STEM');
  dom.window.close();
 });
});

describe('Word Soup (HSK 1-5, Difficulty 1-3, 3+2 stars, Offline Waiting Pool)',()=>{
 it('supports HSK 1-5 grammar, scales words across Difficulty 1-3, grades 3+2 stars online, and queues offline attempts',async()=>{
  const {dom,w,doc,click,saved}=await bootFull({aiUrl:'https://hanzi-pocket-ai.example.workers.dev'});
  const soup=(w as any).HanziPocketSoup;
  // Verify all HSK 1-5 grammar levels exist and include Pinyin
  for(const lv of [1,2,3,4,5]){
   expect(soup.GRAMMAR[lv].length).toBeGreaterThanOrEqual(6);
   for(const r of soup.GRAMMAR[lv])expect(r.pinyin.length).toBeGreaterThan(0);
  }
  expect(soup.GRAMMAR[2].some((r:any)=>r.title==='得'&&r.pinyin==='de')).toBe(true);
  expect(soup.GRAMMAR[5].some((r:any)=>r.title.includes('之所以'))).toBe(true);

  click('nav-soup');
  // Open setup sheet: pick HSK 5 and Difficulty 3
  click('open-soup-setup');
  click('soup-hsk-5');
  click('soup-diff-3');
  click('close-modal');
  expect(doc.querySelector('.hp-soup-setup-btn')?.textContent).toContain('HSK 5');
  expect(doc.querySelector('.hp-soup-setup-btn')?.textContent).toContain('Diff 3/3');
  expect(doc.querySelectorAll('.hp-soup-chip:not(.is-bonus)').length).toBe(4);
  expect(doc.querySelectorAll('.hp-soup-chip.is-bonus').length).toBe(2);

  // Typing is default; submit online -> 3 yellow + 2 blue stars
  const ta=doc.querySelector('[data-soup-input]') as HTMLTextAreaElement;
  expect(ta).not.toBeNull();
  ta.value='我在图书馆学习。';
  ta.dispatchEvent(new w.Event('input',{bubbles:true}));
  click('soup-submit');
  await vi.waitFor(()=>expect(doc.querySelector('.hp-soup-result')?.textContent).toContain('Standard: 3/3'));
  expect(doc.querySelector('.hp-soup-result')?.textContent).toContain('Bonus: +2/2');

  // Offline submission queues in Waiting Pool and checks when back online
  Object.defineProperty(w.navigator,'onLine',{configurable:true,get:()=>false});
  click('soup-next');
  const ta2=doc.querySelector('[data-soup-input]') as HTMLTextAreaElement;
  ta2.value='今天我在家看书。';
  ta2.dispatchEvent(new w.Event('input',{bubbles:true}));
  click('soup-submit');
  await vi.waitFor(()=>expect(doc.querySelector('[data-action="soup-check-pool"]')).not.toBeNull());
  expect(saved.at(-1)?.state.soupPool).toHaveLength(1);

  Object.defineProperty(w.navigator,'onLine',{configurable:true,get:()=>true});
  w.dispatchEvent(new w.Event('online'));
  await vi.waitFor(()=>expect((doc.querySelector('[data-action="soup-check-pool"]') as HTMLButtonElement).disabled).toBe(false));
  click('soup-check-pool');
  await vi.waitFor(()=>expect(saved.at(-1)?.state.soupPool).toHaveLength(0));
  dom.window.close();
 });
});

describe('Cloudflare Qwen Worker security & grading',()=>{
 const env={
  ALLOWED_ORIGINS:'https://ckeyp8.github.io',
  DAILY_LIMIT_PER_IP:'60',
  AI:{
   run:async(_model:string,input:any)=>{
    const text=input.messages[1].content;
    if(text.includes('Translate'))return {response:JSON.stringify({english:'Hello',chinese:'你好。',pinyin:'Nǐ hǎo.'})};
    return {response:JSON.stringify({standardStars:9,bonusStars:5,usedStandard:['图书馆'],usedBonus:['朋友'],ruleFollowed:true,verdict:'Great!',naturalChinese:'我和朋友在图书馆学习。',naturalPinyin:'Wǒ hé péngyou zài túshūguǎn xuéxí.',englishMeaning:'My friend and I study in the library.',tip:'Natural phrasing!'})};
   }
  }
 };

 it('rejects disallowed origins and oversized sentences, and clamps 3+2 star bounds',async()=>{
  const badOrigin=await worker.fetch(new Request('https://w.example/translate',{method:'POST',headers:{Origin:'https://evil.example','Content-Type':'application/json'},body:JSON.stringify({text:'hi'})}),env);
  expect(badOrigin.status).toBe(403);

  const tooLong=await worker.fetch(new Request('https://w.example/translate',{method:'POST',headers:{Origin:'https://ckeyp8.github.io','Content-Type':'application/json'},body:JSON.stringify({text:'a'.repeat(300)})}),env);
  expect(tooLong.status).toBe(400);

  const check=await worker.fetch(new Request('https://w.example/check-sentence',{method:'POST',headers:{Origin:'https://ckeyp8.github.io','Content-Type':'application/json'},body:JSON.stringify({sentence:'我和朋友在图书馆学习。',standardWords:[{hanzi:'图书馆',pinyin:'túshūguǎn',en:'library'}],bonusWords:[{hanzi:'朋友',pinyin:'péngyou',en:'friend'}],rule:{kind:'free'},hskLevel:2,difficulty:1})}),env);
  expect(check.status).toBe(200);
  const data=await check.json();
  expect(data.standardStars).toBe(3);
  expect(data.bonusStars).toBe(1); // capped to bonusWords.length (1) and <= 2
 });
});
