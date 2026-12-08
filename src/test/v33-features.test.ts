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
   if(href.endsWith('/check-sentence'))return {ok:true,status:200,json:async()=>({
    won:true,
    usedWords:(body.poolWords||[]).slice(0,body.minRequired||2).map((x:any)=>x.hanzi),
    minRequired:body.minRequired||2,
    poolSize:(body.poolWords||[]).length,
    ruleFollowed:true,
    userTranslation:'I study in the library today.',
    correctedChinese:'我今天在图书馆学习。',
    correctedPinyin:'Wǒ jīntiān zài túshūguǎn xuéxí.',
    correctedEnglish:'Today I study in the library.',
    advice:'Nice natural word order—placing 今天 before 在图书馆 sounds very smooth.'
   })} as any;
  }
  return {ok:true,json:async()=>JSON.parse(readFileSync('public/'+new URL(href).pathname.split('/').at(-1),'utf8'))} as any;
 };
 (w as any).HPAppConfig={
  production:true,version:'3.4.0',offlineReady:true,
  aiWorkerUrl:'https://hanzi-pocket-ai.example.workers.dev',
  initialPayload:{format:'hanzi-pocket',version:3,state:{
   panel:'review',mode:'normal',
   saved:['hsk2026-3','hsk2026-5','hsk2026-1','hsk2026-2','hsk2026-4','hsk2026-6','hsk2026-7','hsk2026-8'],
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
 for(const file of ['pocket-quiz.js','pocket-linguistics.js','pocket-soup.js','pocket-match.js','pocket-app.js']){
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

describe('v3.4 Clean 4-tab layout, STEM search, auto-dismissing New badges, and clean Settings',()=>{
 it('uses 4 bottom tabs (no Groups), declutters Review/Pocket, hides Worker URL in Settings, and dismisses New badges once opened',async()=>{
  const {dom,doc,click}=await bootFull();
  // 4 bottom nav buttons only
  const navActions=[...doc.querySelectorAll('.hp-nav button')].map(b=>b.getAttribute('data-action'));
  expect(navActions).toEqual(['nav-review','nav-hsk','nav-stem','nav-pocket']);
  // Review has no bulky mode switches
  expect(doc.querySelector('main .hp-switch[aria-label="Practice mode"]')).toBeNull();
  // Settings hides Cloudflare Worker URL input
  click('settings');
  expect(doc.querySelector('input[name="aiUrl"]')).toBeNull();
  click('close-modal');
  // Side menu shows New badges initially, then hides them permanently after visiting
  click('menu-open');
  expect(doc.querySelector('[data-action="nav-match"] .hp-new-tag')).not.toBeNull();
  click('nav-match');
  click('menu-open');
  expect(doc.querySelector('[data-action="nav-match"] .hp-new-tag')).toBeNull();
  expect(doc.querySelector('[data-action="nav-soup"] .hp-new-tag')).not.toBeNull();
  // My Pocket uses a single clean picker sheet (no sprawling switches or collection chips)
  click('nav-pocket');
  expect(doc.querySelector('main .hp-group-chips')).toBeNull();
  click('open-pocket-picker');
  expect(doc.querySelector('dialog')?.textContent).toContain('Daily Basics');
  click('close-modal');
  dom.window.close();
 });

 it('provides a general search bar on the STEM panel across all STEM entries',async()=>{
  const {dom,w,doc,click}=await bootFull();
  click('nav-stem');
  const input=doc.querySelector('[aria-label="Search all STEM entries"]') as HTMLInputElement;
  expect(input).not.toBeNull();
  input.value='向量';
  input.dispatchEvent(new w.Event('input',{bubbles:true}));
  expect(doc.querySelectorAll('.hp-word-tile').length).toBeGreaterThan(0);
  expect(doc.querySelector('.hp-word-tile')?.textContent).toContain('向量');
  dom.window.close();
 });
});

describe('Measure words on flashcards & improved English glosses',()=>{
 it('parses simplified measure words and produces cleaner, non-misleading Word Soup glosses',async()=>{
  const {dom,w,doc,click}=await bootFull({panel:'hsk',deck:'hsk-1',study:true,revealed:false,queues:{'hsk-1:normal':['hsk2026-3']}});
  const ling=(w as any).HanziPocketLinguistics;
  expect(ling.parseCLFromMeaning('book; CL:本[ben3],冊|册[ce4],部[bu4]')).toEqual([{h:'本',p:'běn'},{h:'册',p:'cè'},{h:'部',p:'bù'}]);
  expect(ling.shortEnglish('(coll.) father; dad; CL:位[wei4]')).toBe('father; dad');
  expect(ling.shortEnglish('surname Che; car; vehicle; CL:輛|辆[liang4]')).toBe('car; vehicle');

  click('reveal');
  const pill=doc.querySelector('[data-measure-pill]');
  expect(pill?.textContent).toContain('位');
  expect(pill?.textContent).toContain('wèi');
  expect(doc.querySelector('.hp-meaning')?.textContent).not.toContain('CL:');
  dom.window.close();
 });
});

describe('Daily Sentences: direct 1-tap Save sentence into Sentence Pocket',()=>{
 it('saves the currently practiced sentence directly into Sentence Pocket without re-translating',async()=>{
  const {dom,doc,click,saved}=await bootFull({sentenceDeck:'auto-stem'});
  click('nav-sentences');
  expect(doc.querySelector('[data-action="sentence-save-current"]')).not.toBeNull();
  click('sentence-save-current');
  await vi.waitFor(()=>expect(doc.querySelector('[data-demo-app]')?.hasAttribute('aria-busy')).toBe(false));
  expect(saved.at(-1)?.state.sentences).toHaveLength(1);
  expect((doc.querySelector('[data-action="sentence-save-current"]') as HTMLButtonElement).disabled).toBe(true);
  dom.window.close();
 });
});

describe('Word Soup v3.4: 5/6-word pool, W/L daily record, no Speaking mode, 4-part AI feedback',()=>{
 it('enforces Level 1-3 pool sizes (5/5/6) & min words (2/3/4), tracks daily W/L, and queues offline attempts',async()=>{
  const {dom,w,doc,click,saved}=await bootFull();
  click('nav-soup');
  // Speaking option removed
  expect(doc.querySelector('[data-action="soup-imode-speak"]')).toBeNull();
  // Level 1: 5 words, need at least 2
  expect(doc.querySelectorAll('.hp-soup-chip').length).toBe(5);
  expect(doc.body.textContent).toContain('Use at least 2 to Win');
  // Level 3: 6 words, need at least 4
  click('open-soup-setup');
  click('soup-hsk-5');
  click('soup-diff-3');
  click('close-modal');
  expect(doc.querySelectorAll('.hp-soup-chip').length).toBe(6);
  expect(doc.body.textContent).toContain('Use at least 4 to Win');

  // Online check -> records W in daily record + renders 4-part AI response
  const ta=doc.querySelector('[data-soup-input]') as HTMLTextAreaElement;
  ta.value='我今天在图书馆学习。';
  ta.dispatchEvent(new w.Event('input',{bubbles:true}));
  click('soup-submit');
  await vi.waitFor(()=>expect(doc.querySelector('.hp-soup-result')?.textContent).toContain('WIN (W)'));
  expect(doc.querySelector('.hp-soup-result')?.textContent).toContain('Your sentence means');
  expect(doc.querySelector('.hp-soup-result')?.textContent).toContain('Suggested correction');
  expect(doc.querySelector('.hp-soup-result')?.textContent).toContain('Advice');
  expect(doc.querySelector('.hp-wl-strip')?.textContent).toContain('1W');

  // Offline submission -> queues into Waiting Pool
  Object.defineProperty(w.navigator,'onLine',{configurable:true,get:()=>false});
  click('soup-next');
  const ta2=doc.querySelector('[data-soup-input]') as HTMLTextAreaElement;
  ta2.value='今天我在家看书。';
  ta2.dispatchEvent(new w.Event('input',{bubbles:true}));
  click('soup-submit');
  await vi.waitFor(()=>expect(doc.querySelector('[data-action="soup-check-pool"]')).not.toBeNull());
  expect(saved.at(-1)?.state.soupPool).toHaveLength(1);
  dom.window.close();
 });
});

describe('Pair Match Memory Game (Navy + Jade, same-category swap without move penalty)',()=>{
 it('swaps cards of the same category without counting a move, uses 4-tone SVG instead of "a", and matches pairs',async()=>{
  const {dom,w,doc,click}=await bootFull();
  const match=(w as any).HanziPocketMatch;
  const board=match.createBoard([
   {id:'1',h:'密度',p:'mì dù',m:'density'},
   {id:'2',h:'规律',p:'guī lǜ',m:'pattern'},
   {id:'3',h:'假设',p:'jiǎ shè',m:'hypothesis'},
   {id:'dup',h:'秘度',p:'mì dù',m:'duplicate pinyin should be skipped'}
  ],4);
  // Deduplicates homophones with identical pinyin
  expect(board.pairs).toHaveLength(3);
  const hanziCards=board.cards.filter((c:any)=>c.kind==='hanzi');
  const firstMatchPinyin=board.cards.find((c:any)=>c.kind==='pinyin'&&c.pairId===hanziCards[1].pairId);
  // Tap 1st Hanzi card -> flipped, 0 moves
  expect(match.tapCard(board,hanziCards[0].uid).status).toBe('flipped');
  expect(board.moves).toBe(0);
  // Tap 2nd Hanzi card (same category!) -> swaps without counting a move
  expect(match.tapCard(board,hanziCards[1].uid).status).toBe('switched');
  expect(board.flipped).toEqual([hanziCards[1].uid]);
  expect(board.moves).toBe(0);
  // Tap matching Pinyin card -> 1 move, matched!
  expect(match.tapCard(board,firstMatchPinyin.uid).status).toBe('matched');
  expect(board.moves).toBe(1);
  expect(board.matched).toContain(hanziCards[1].pairId);

  // Check UI renders 4-tone emblem (not letter "a")
  click('nav-match');
  expect(doc.querySelector('.hp-tone-emblem')).not.toBeNull();
  expect(doc.querySelector('.hp-mem-back.is-pinyin')?.textContent?.trim()).toBe('Pinyin');
  dom.window.close();
 });
});

describe('Cloudflare Qwen Worker v3.4 security & W/L grading',()=>{
 const env={
  ALLOWED_ORIGINS:'https://ckeyp8.github.io',
  DAILY_LIMIT_PER_IP:'60',
  AI:{
   run:async(_model:string,input:any)=>{
    const text=input.messages[1].content;
    if(text.includes('Translate'))return {response:JSON.stringify({english:'Hello',chinese:'你好。',pinyin:'Nǐ hǎo.'})};
    return {response:JSON.stringify({
     won:true,
     usedWords:['图书馆'],
     ruleFollowed:true,
     userTranslation:'I went to the library.',
     correctedChinese:'我去图书馆了。',
     correctedPinyin:'Wǒ qù túshūguǎn le.',
     correctedEnglish:'I went to the library.',
     advice:'Use at least 2 words from the pool to win Level 1.'
    })};
   }
  }
 };

 it('enforces server-side minRequired word count for W/L and blocks bad origins',async()=>{
  const badOrigin=await worker.fetch(new Request('https://w.example/translate',{method:'POST',headers:{Origin:'https://evil.example','Content-Type':'application/json'},body:JSON.stringify({text:'hi'})}),env);
  expect(badOrigin.status).toBe(403);

  // Model returned won:true with only 1 usedWord when minRequired=2 -> Worker enforces won:false (LOSS)
  const check=await worker.fetch(new Request('https://w.example/check-sentence',{method:'POST',headers:{Origin:'https://ckeyp8.github.io','Content-Type':'application/json'},body:JSON.stringify({
   sentence:'我去图书馆了。',
   poolWords:[{hanzi:'图书馆',pinyin:'túshūguǎn',en:'library'},{hanzi:'学习',pinyin:'xuéxí',en:'study'}],
   minRequired:2,rule:{kind:'free'},hskLevel:2,difficulty:1
  })}),env);
  expect(check.status).toBe(200);
  const data=await check.json();
  expect(data.won).toBe(false);
  expect(data.userTranslation).toBe('I went to the library.');
  expect(data.correctedChinese).toBe('我去图书馆了。');
  expect(data.advice).toContain('2 words');
 });
});

describe('v3.5.1 Unified Add Words Panel (Approach A Per-Word Tagging + Smart Filtering + Official Linking)',()=>{
 it('filters numbers/particles, lets each word pick its own collection, links official HSK/STEM cards, and saves in one tap',async()=>{
  const {dom,w,doc,saved,click}=await bootFull({
   groups:[{id:'g-chem',name:'Chemistry'},{id:'g-daily',name:'Everyday'}]
  });
  const ling=(w as any).HanziPocketLinguistics;
  expect(ling.isBasicOrNumber('20')).toBe(true);
  expect(ling.isBasicOrNumber('三个')).toBe(true);
  expect(ling.isBasicOrNumber('二十五')).toBe(true);
  expect(ling.isBasicOrNumber('我')).toBe(true);
  expect(ling.isBasicOrNumber('的')).toBe(true);
  expect(ling.isBasicOrNumber('实验')).toBe(false);

  // Open unified Add to My Pocket panel from My Pocket
  click('nav-pocket');
  click('new-word');
  const form=doc.querySelector('form[data-form="word"]') as HTMLFormElement;
  expect(form).not.toBeNull();
  // Initially single-word mode (preserves classic single-word form fields)
  expect(form.querySelector('input[name="pinyin"]')).not.toBeNull();

  // Paste a sentence with numbers (三个, 20), grammar particles (我们, 在, 的, 了), STEM words (实验, 密度), and HSK words (咖啡)
  const ta=form.querySelector('textarea[name="hanzi"]') as HTMLTextAreaElement;
  ta.value='我们在实验室做了三个实验，测了20次密度，然后去喝咖啡。';
  ta.dispatchEvent(new w.Event('input',{bubbles:true}));

  // Wait for bulk extraction to render checklist
  await vi.waitFor(()=>expect(doc.querySelector('.hp-bulk-list')).not.toBeNull());
  const rowsText=doc.querySelector('.hp-bulk-list')?.textContent??'';
  expect(rowsText).toContain('实验');
  expect(rowsText).toContain('密度');
  expect(rowsText).toContain('咖啡');
  // Numbers & basic particles hidden by default behind filter toggle
  expect(doc.querySelector('[data-action="bulk-toggle-filtered"]')?.textContent).toContain('basic');
  expect(rowsText).not.toContain('20');
  expect(rowsText).not.toContain('我们');

  // Approach A: Clear selection, check 实验, 密度, 咖啡
  click('bulk-select-none');
  const findCardByHanzi=(hz:string)=>[...doc.querySelectorAll('.hp-bulk-card')].find(el=>el.querySelector('.hp-bulk-zh')?.textContent===hz) as HTMLElement;
  (findCardByHanzi('实验').querySelector('.hp-bulk-main') as HTMLButtonElement).click();
  (findCardByHanzi('密度').querySelector('.hp-bulk-main') as HTMLButtonElement).click();
  (findCardByHanzi('咖啡').querySelector('.hp-bulk-main') as HTMLButtonElement).click();

  // Set default collection to Chemistry
  click('bulk-defcol-g-chem');
  expect(findCardByHanzi('实验').querySelector('.hp-bulk-col-pill')?.textContent).toContain('Chemistry');

  // Override ONLY 咖啡 -> switch from Chemistry to Everyday inline
  (findCardByHanzi('咖啡').querySelector('.hp-bulk-col-pill') as HTMLButtonElement).click();
  const tray=findCardByHanzi('咖啡').querySelector('.hp-bulk-tray') as HTMLElement;
  expect(tray).not.toBeNull();
  // Uncheck Chemistry and check Everyday for 咖啡
  (tray.querySelector('[data-action$=":g-chem"]') as HTMLButtonElement).click();
  (findCardByHanzi('咖啡').querySelector('.hp-bulk-tray [data-action$=":g-daily"]') as HTMLButtonElement).click();
  expect(findCardByHanzi('咖啡').querySelector('.hp-bulk-col-pill.is-override')?.textContent).toContain('Everyday');

  // Also save this sentence to Sentence Pocket
  const sentCheck=doc.querySelector('[data-bulk-also-sent]') as HTMLInputElement;
  sentCheck.checked=true;
  sentCheck.dispatchEvent(new w.Event('change',{bubbles:true}));
  const sentEnInput=doc.querySelector('input[name="sentenceEn"]') as HTMLInputElement;
  sentEnInput.value='We ran three experiments in the lab, measured density 20 times, then got coffee.';
  sentEnInput.dispatchEvent(new w.Event('input',{bubbles:true}));

  // Single-tap Save closes modal and saves each word into its own collection!
  doc.querySelector('form[data-form="word"]')?.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  await vi.waitFor(()=>expect(doc.querySelector('[data-demo-app]')?.getAttribute('aria-busy')).toBeNull());
  await vi.waitFor(()=>expect(doc.querySelector('dialog[open]')).toBeNull());

  const finalState=saved.at(-1)?.state;
  expect(finalState.sentences.some((s:any)=>s.zh.includes('20次密度'))).toBe(true);
  // Linked existing official cards — zero duplicate custom words created for 实验, 密度, 咖啡
  expect(finalState.customWords.some((cw:any)=>['实验','密度','咖啡'].includes(cw.h))).toBe(false);
  // Distinct memberships: 实验 + 密度 in Chemistry, 咖啡 ONLY in Everyday
  const chemMembers=Object.entries(finalState.memberships).filter(([,g]:any)=>g.includes('g-chem')).map(([id])=>id);
  const dailyMembers=Object.entries(finalState.memberships).filter(([,g]:any)=>g.includes('g-daily')).map(([id])=>id);
  expect(chemMembers).toHaveLength(2);
  expect(dailyMembers).toHaveLength(1);
  expect(chemMembers.some(id=>dailyMembers.includes(id))).toBe(false);
  dom.window.close();
 });

 it('shows existing collections for saved words (across HSK/CSCA/Personal) and lets you add or remove them inline',async()=>{
  // Save 材料 under its HSK 4 ID (hsk2026-1061) in Chemistry, even though CSCA STEM also has 材料 under csca-stem-8c9d10d7332b!
  const {dom,w,doc,saved,click}=await bootFull({
   saved:['hsk2026-1061','personal-custom-1'],
   customWords:[{id:'personal-custom-1',h:'咖啡',p:'kā fēi',m:'coffee',zh:'',en:'',source:'personal'}],
   groups:[{id:'g-chem',name:'Chemistry'},{id:'g-lab',name:'Lab'}],
   memberships:{'hsk2026-1061':['g-chem']}
  });
  click('nav-pocket');
  click('new-word');
  const ta=doc.querySelector('form[data-form="word"] textarea[name="hanzi"]') as HTMLTextAreaElement;
  ta.value='我们需要新的材料，然后去喝咖啡。';
  ta.dispatchEvent(new w.Event('input',{bubbles:true}));

  await vi.waitFor(()=>expect(doc.querySelector('.hp-bulk-list')).not.toBeNull());
  const findCard=(hz:string)=>[...doc.querySelectorAll('.hp-bulk-card')].find(el=>el.querySelector('.hp-bulk-zh')?.textContent===hz) as HTMLElement;

  // 材料 shows its exact existing collection (✓ Chemistry) & 咖啡 shows ✓ Pocket — both unchecked initially
  expect(findCard('材料').classList.contains('is-checked')).toBe(false);
  expect(findCard('材料').querySelector('.hp-bulk-col-pill')?.textContent).toContain('✓ Chemistry');
  expect(findCard('咖啡').classList.contains('is-checked')).toBe(false);
  expect(findCard('咖啡').querySelector('.hp-bulk-col-pill')?.textContent).toContain('✓ Pocket');

  // Tap 材料's pill -> opens tray showing Chemistry already checked; tap Chemistry to REMOVE it & tap Lab to ADD it!
  click('bulk-select-none');
  (findCard('材料').querySelector('.hp-bulk-col-pill') as HTMLButtonElement).click();
  const tray=findCard('材料').querySelector('.hp-bulk-tray') as HTMLElement;
  expect(tray).not.toBeNull();
  expect(tray.querySelector('[data-action$=":g-chem"]')?.getAttribute('aria-pressed')).toBe('true');
  expect(tray.querySelector('[data-action$=":g-lab"]')?.getAttribute('aria-pressed')).toBe('false');
  (tray.querySelector('[data-action$=":g-chem"]') as HTMLButtonElement).click();
  (findCard('材料').querySelector('.hp-bulk-tray [data-action$=":g-lab"]') as HTMLButtonElement).click();

  doc.querySelector('form[data-form="word"]')?.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  await vi.waitFor(()=>expect(doc.querySelector('dialog[open]')).toBeNull());

  const finalState=saved.at(-1)?.state;
  expect(finalState.saved).toEqual(['hsk2026-1061','personal-custom-1']);
  expect(finalState.memberships['hsk2026-1061']).toEqual(['g-lab']);
  dom.window.close();
 });
});
