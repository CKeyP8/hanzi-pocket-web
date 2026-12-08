(async()=>{
 'use strict';
 const config=window.HPAppConfig??{};
 const app=document.querySelector('[data-demo-app]'),storageKey=config.storageKey??'hanzi-pocket-preview-state-v2';
 const ling=window.HanziPocketLinguistics,soupMod=window.HanziPocketSoup,matchMod=window.HanziPocketMatch;
 const [catalog,earlierStem,csca]=await Promise.all(['hsk-catalog.json','stem-data.json','csca-catalog.json'].map(async file=>{const r=await fetch(new URL(file,document.baseURI));if(!r.ok)throw new Error('Reconnect and reload to finish loading the vocabulary.');return r.json();}));
 const words=[...csca.words,...earlierStem.filter(w=>!csca.legacyIds[w.id]).map(w=>({...w,legacy:true})),...catalog.map(w=>({id:w.id,h:w.hanzi,p:w.pinyin,m:w.meaning,zh:'',en:'',source:'hsk',level:w.level}))],byId=new Map(words.map(w=>[w.id,w]));
 const byHanzi=new Map();for(const w of words)if(!byHanzi.has(w.h))byHanzi.set(w.h,w);
 const stages=[['beginner','Beginner','初'],['intermediate','Intermediate','中'],['advanced','Advanced','高']];
 const officialDecks=['stem','foundation'].flatMap(track=>[['all','All '+(track==='stem'?'STEM vocabulary':'foundation vocabulary'),'全'],...stages].map(([stage,name,zh])=>({id:track+'-'+stage,name,zh,track,kind:track==='stem'?'CSCA · STEM Chinese':'CSCA · Foundation Chinese',desc:stage==='all'?'Every vocabulary entry in the official '+(track==='stem'?'STEM':'foundation')+' list, with identical character/pronunciation entries combined.':name+' vocabulary from the official CSCA list.',ids:csca.words.filter(w=>w.track===track&&(stage==='all'||w.officialRefs.some(r=>r.stage===stage))).map(w=>w.id)})));
 const hsk=[1,2,3,4,5].map(level=>({id:'hsk-'+level,name:'HSK '+level,kind:'General Chinese',level,zh:['初','知','进','远','深'][level-1],ids:catalog.filter(w=>w.level===level).map(w=>w.id)}));
 const subjectDecks=csca.subjects.map(subject=>({id:'stem-subject-'+subject.id,subject:subject.id,name:subject.name,zh:subject.zh,kind:'CSCA · STEM Chinese',desc:subject.desc,ids:csca.words.filter(w=>w.track==='stem'&&w.subjects.includes(subject.id)).map(w=>w.id)}));
 const decks=[...officialDecks,...subjectDecks,...hsk];
 const legacy={h1a:'hsk2026-1',h1b:'hsk2026-2',h2a:'hsk2026-302',h2b:'hsk2026-301',h3a:'hsk2026-501',h3b:'hsk2026-502',h4a:'hsk2026-1002',h4b:'hsk2026-1001',h5a:'hsk2026-2001',h5b:'hsk2026-2002',...csca.legacyIds};
 const quizDefaults=()=>({topic:'everyday',question:null,picked:null,recent:[],totals:{everyday:{total:0,correct:0},stem:{total:0,correct:0}}});
 function todayKey(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
 const defaults=()=>({
  panel:config.production?'review':'stem',stemTab:'subjects',stemLevel:'all',deck:null,
  mode:config.production?'normal':'dictation',flashcardMode:'normal',study:false,revealed:false,hint:false,
  saved:[],customWords:[],groups:[],memberships:{},activeGroup:null,progress:{},queues:{},
  pocketFilter:'all',pocketView:'grid',lastHskLevel:1,quiz:quizDefaults(),history:[],
  theme:'light',seenFeatures:[],
  sentences:[],sentenceGroups:[],sentenceDeck:'my-all',sentenceRecent:[],
  soupHsk:2,soupDiff:1,soupSource:'pocket',soupPool:[],soupDaily:{date:todayKey(),results:[]},
  matchSource:'pocket',matchPairs:6
 });
 let state=defaults(),modal=null,detailId=null,editingWord=null,pendingIds=[],editingGroup=null,editingSentence=null,query='',limit=60,selecting=false,selected=new Set(),message='',audioStatus='',voiceRequest=0,drag=null,blockedUntil=0,preparing=false,practiceRequest=0,drawerOpen=false;
 // Volatile session state
 let curSentence=null,sentenceRevealed=false,sentenceTokens=[],selectedTokenIdx=null,sentenceView='practice',sentenceIndex=0,translating=false;
 let curSoup=null,soupRoundIdx=0,soupDraft='',soupPeeked=new Set(),soupShowEx=false,soupChecking=false,soupResult=null;
 let curBoard=null,matchLocked=false,matchTimer=null;
 // Unified Add Words (Single + Approach A Per-Word Collection Tagging) state
 let addInputText='',bulkCandidates=[],bulkSelected=new Set(),bulkGroups=[],bulkOverrides={},bulkExpanded=null,bulkShowFiltered=false,bulkAlsoSentence=false,bulkSentenceEn='',bulkSeq=0,bulkLoading=false,returnToAddAfterGroup=false;

 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function hanziVariants(text){
  const s=String(text??'').normalize('NFKC').trim();
  if(!s)return [];
  const out=new Set([s]);
  for(const part of s.split(/[\/／]/)){
   const p=part.trim();if(!p)continue;
   out.add(p);
   if(/[（(]/.test(p)){
    out.add(p.replace(/[（(][^）)]*[）)]/g,'').trim());
    out.add(p.replace(/[（()）]/g,'').trim());
   }
  }
  out.delete('');
  return [...out];
 }
 function findSavedByHanzi(h){
  const target=String(h??'').normalize('NFKC').trim();
  if(!target)return null;
  for(const id of state.saved){
   const w=byId.get(id);
   if(w&&(w.h===target||hanziVariants(w.h).includes(target)))return w;
  }
  return null;
 }
 const icon=name=>`<i data-lucide="${name}" aria-hidden="true"></i>`;
 const btn=(text,action,cls='hp-primary',attrs='')=>`<button type="button" class="${cls}" data-action="${esc(action)}" ${attrs}>${text}</button>`;
 const object=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
 const sourceName=w=>w.source==='hsk'?'HSK':w.track==='foundation'?'CSCA foundation':w.source==='stem'?'STEM':'Personal';
 const mapId=id=>legacy[id]??id;
 const isOnline=()=>typeof navigator==='undefined'||navigator.onLine!==false;
 const activeAiUrl=()=>String(config.aiWorkerUrl||'').trim().replace(/\/+$/,'');
 const cleanM=m=>ling?ling.cleanMeaning(m):String(m??'');

 // Minimalist 4-tone contour SVG emblem for Pinyin card backs (no letter "a")
 const TONE_EMBLEM_SVG='<svg class="hp-tone-emblem" viewBox="0 0 64 28" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" y1="8" x2="15" y2="8"/><line x1="20" y1="20" x2="30" y2="7"/><polyline points="35,11 41,21 47,9"/><line x1="52" y1="7" x2="61" y2="21"/></svg>';

 function applyTheme(){
  if(typeof document==='undefined'||!document?.documentElement)return;
  const prefersDark=typeof window.matchMedia==='function'&&window.matchMedia('(prefers-color-scheme: dark)').matches;
  const resolved=state.theme==='dark'||(state.theme==='system'&&prefersDark)?'dark':'light';
  document.documentElement.dataset.theme=resolved;
  const meta=document.querySelector('meta[name="theme-color"]');
  if(meta)meta.setAttribute('content',resolved==='dark'?'#121720':'#F6F1E8');
 }

 function ensureTodaySoupRecord(s=state){
  const today=todayKey();
  if(!s.soupDaily||s.soupDaily.date!==today)s.soupDaily={date:today,results:[]};
  if(!Array.isArray(s.soupDaily.results))s.soupDaily.results=[];
  return s.soupDaily;
 }
 function markFeatureSeen(id){
  if(!state.seenFeatures.includes(id))state.seenFeatures=[...state.seenFeatures,id];
 }

 const characterId=h=>'character-'+h;
 function characterIds(ids){const result=new Set();for(const id of ids){const word=byId.get(id);if(!word)continue;for(const h of word.h){if(!/\p{Script=Han}/u.test(h))continue;const cid=characterId(h);if(!byId.has(cid))byId.set(cid,{id:cid,h,p:'',m:'',source:'character'});result.add(cid);}}return [...result];}
 const practiceIds=d=>state.mode==='characters'?characterIds(d.ids):d.ids;
 const modeName=()=>state.mode==='dictation'?'Dictation':state.mode==='characters'?'Character flashcards':'Flashcards';
 const sourceWord=w=>w?.source==='character'?deck()?.ids.map(id=>byId.get(id)).find(word=>word.h.includes(w.h)):w;
 async function prepareCharacters(){
  const ids=characterIds(words.map(w=>w.id));
  if(!config.lookup)throw new Error('The character dictionary is unavailable. Reconnect and reload the app, then try again.');
  await Promise.all(ids.map(async id=>{const card=byId.get(id);if(card.ready)return;const entries=await config.lookup(card.h);card.p=[...new Set(entries.map(e=>e.pinyin))].join(' / ')||'Pronunciation unavailable';card.m=entries.length?entries.map(e=>entries.length>1?e.pinyin+': '+e.meaning:e.meaning).join(' · '):'No standalone dictionary entry. Open full details to see the source word.';card.ready=true;}));
 }

 function cleanQuiz(raw){const q={...quizDefaults(),...object(raw)};q.topic=q.topic==='stem'?'stem':'everyday';q.recent=(Array.isArray(q.recent)?q.recent:[]).filter(v=>typeof v==='string').slice(-100);q.totals={...quizDefaults().totals,...object(q.totals)};for(const topic of ['everyday','stem']){const s=object(q.totals[topic]),total=Math.max(0,Math.floor(Number(s.total)||0));q.totals[topic]={total,correct:Math.max(0,Math.min(total,Math.floor(Number(s.correct)||0)))};}const item=q.question;if(!item||typeof item.text!=='string'||typeof item.pinyin!=='string'||typeof item.answer!=='string'||!Array.isArray(item.choices)||item.choices.length!==4||!item.choices.every(c=>typeof c==='string')||!item.choices.includes(item.answer)||item.topic!==q.topic){q.question=null;q.picked=null;}else q.picked=Number.isInteger(q.picked)&&q.picked>=0&&q.picked<4?q.picked:null;return q;}

 function restore(){
  let raw;try{raw=config.initialPayload??JSON.parse(localStorage.getItem(storageKey)||'null');if(!raw&&!config.production)raw=JSON.parse(localStorage.getItem('codex:visualization-widget-state-v2:'+JSON.stringify(['/hanzi-pocket-preview/','']))||'null');}catch{message='Saved data could not be read. Nothing was deleted.';return;}
  const old=raw?.privateContent?.stemDemo?.state??raw?.state;if(!old)return;
  const s={...defaults(),...old};
  for(const w of Array.isArray(s.customWords)?s.customWords:[]){if(w&&typeof w.id==='string'&&typeof w.h==='string'&&typeof w.p==='string'&&typeof w.m==='string'&&!byId.has(w.id)){const item={...w,source:'personal'};words.push(item);byId.set(item.id,item);if(!byHanzi.has(item.h))byHanzi.set(item.h,item);}}
  characterIds(words.map(w=>w.id));
  s.customWords=words.filter(w=>w.source==='personal');s.saved=[...new Set((Array.isArray(s.saved)?s.saved:[]).map(mapId).filter(id=>byId.has(id)))];
  s.groups=(Array.isArray(s.groups)?s.groups:[]).filter(g=>g&&typeof g.id==='string'&&typeof g.name==='string');
  const memberships={};for(const [id,ids]of Object.entries(object(s.memberships))){const mapped=mapId(id);if(byId.has(mapped)&&Array.isArray(ids))memberships[mapped]=[...new Set([...(memberships[mapped]??[]),...ids.filter(g=>s.groups.some(v=>v.id===g))])];}s.memberships=memberships;
  s.progress=Object.fromEntries(Object.entries(object(s.progress)).map(([k,p])=>{const bits=k.split(':');bits[bits.length-1]=mapId(bits.at(-1));return [bits.join(':'),p];}));
  s.queues=Object.fromEntries(Object.entries(object(s.queues)).filter(([,q])=>Array.isArray(q)).map(([k,q])=>[k,[...new Set(q.map(mapId).filter(id=>byId.has(id)))]]));
  s.quiz=cleanQuiz(s.quiz);
  s.stemTab=s.stemTab==='csca'?'csca':'subjects';s.stemLevel=['all',...stages.map(st=>st[0])].includes(s.stemLevel)?s.stemLevel:'all';
  s.history=[];
  if(s.panel==='groups')s.panel='pocket';
  s.panel=['review','hsk','stem','pocket','quiz','sentences','soup','match'].includes(s.panel)?s.panel:'stem';
  s.mode=['normal','characters','dictation'].includes(s.mode)?s.mode:'normal';
  s.flashcardMode=s.mode==='characters'||s.flashcardMode==='characters'?'characters':'normal';
  s.pocketFilter=['all','hsk','stem','personal'].includes(s.pocketFilter)?s.pocketFilter:'all';
  s.pocketView=s.pocketView==='list'?'list':'grid';
  s.activeGroup=s.groups.some(g=>g.id===s.activeGroup)?s.activeGroup:null;
  s.theme=['light','dark','system'].includes(s.theme)?s.theme:'light';
  s.seenFeatures=Array.isArray(s.seenFeatures)?s.seenFeatures.filter(v=>typeof v==='string'):[];
  s.sentenceGroups=(Array.isArray(s.sentenceGroups)?s.sentenceGroups:[]).filter(g=>g&&typeof g.id==='string'&&typeof g.name==='string');
  s.sentences=(Array.isArray(s.sentences)?s.sentences:[]).filter(it=>it&&typeof it.id==='string'&&typeof it.en==='string'&&typeof it.zh==='string').map(it=>({...it,pinyin:String(it.pinyin||''),groupIds:Array.isArray(it.groupIds)?it.groupIds.filter(id=>s.sentenceGroups.some(g=>g.id===id)):[]}));
  s.sentenceDeck=typeof s.sentenceDeck==='string'?s.sentenceDeck:'my-all';
  s.sentenceRecent=Array.isArray(s.sentenceRecent)?s.sentenceRecent.filter(v=>typeof v==='string').slice(-60):[];
  s.soupHsk=Math.max(1,Math.min(5,Number(s.soupHsk)||2));
  s.soupDiff=Math.max(1,Math.min(3,Number(s.soupDiff)||1));
  s.soupSource=typeof s.soupSource==='string'?s.soupSource:'pocket';
  s.soupPool=Array.isArray(s.soupPool)?s.soupPool.filter(it=>it&&typeof it.id==='string'&&typeof it.sentence==='string'&&it.round):[];
  const sd=object(s.soupDaily);
  s.soupDaily=sd.date===todayKey()&&Array.isArray(sd.results)?{date:sd.date,results:sd.results.filter(v=>v==='W'||v==='L')}:{date:todayKey(),results:[]};
  s.matchSource=typeof s.matchSource==='string'?s.matchSource:'pocket';
  s.matchPairs=Number(s.matchPairs)===8?8:6;
  if(['math','physics','chemistry','computing','biology','engineering','csca-terms','csca-formulas','csca-lab','csca-data'].includes(s.deck)){s.deck='stem-all';s.panel='stem';s.stemTab='subjects';s.study=false;}
  state=s;if(!deck()){state.deck=null;state.study=false;}
 }

 let saving=false,updating=false,updateDismissed=false;
 function persistable(value=state){return {...value,history:[]};}
 async function persist(value=state){const payload={format:config.production?'hanzi-pocket':'hanzi-pocket-preview',version:config.production?3:2,state:persistable(value)};if(config.save){await config.save(payload);return;}try{localStorage.setItem(storageKey,JSON.stringify(payload));}catch{throw new Error('Storage is full or unavailable. Export a backup before closing.');}}
 const selectedGroups=form=>new FormData(form).getAll('groups').map(String).filter(id=>state.groups.some(g=>g.id===id));
 async function commit(next,done){
  if(saving||updating)return false;saving=true;cancelDrag();const controls=new Map([...app.querySelectorAll('button,input,textarea,select')].map(control=>[control,control.disabled]));
  app.setAttribute('aria-busy','true');for(const control of controls.keys())control.disabled=true;
  const form=app.querySelector('form[data-form]'),errorBox=form?.querySelector('[data-form-error]');if(errorBox)errorBox.textContent='Saving…';
  let failure=null;
  try{await persist(next);state=next;done();return true;}
  catch(error){failure=error instanceof Error?error.message:String(error);return false;}
  finally{saving=false;app.removeAttribute('aria-busy');for(const [control,disabled]of controls)control.disabled=disabled;if(failure&&errorBox?.isConnected){errorBox.textContent=failure+' Your changes are still here. Try saving again.';}else{if(failure)message=failure;render();}}
 }

 function updateNotice(){return config.needsUpdate&&!updateDismissed&&!modal&&!state.study?`<section class="hp-update-notice" data-update-notice aria-label="App update" role="status"><strong>An update is available</strong><p>Your words and progress will be kept.</p><div>${btn(updating?'Installing…':'Update now','install-update','hp-primary',updating?'disabled':'')}${btn('Later','update-later','hp-text',updating?'disabled':'')}</div></section>`:'';}
 function syncUpdateNotice(){app.querySelector('[data-update-notice]')?.remove();const notice=updateNotice();if(notice)app.querySelector('.hp-main')?.insertAdjacentHTML('afterbegin',notice);}
 const keyFor=id=>byId.get(id).source+':'+state.mode+':'+id;
 function savedIds(){return state.saved.filter(id=>(state.pocketFilter==='all'||byId.get(id).source===state.pocketFilter)&&(!state.activeGroup||(state.memberships[id]??[]).includes(state.activeGroup)));}
 function deck(){if(state.deck==='pocket')return {id:'pocket',name:'My Pocket',kind:'Personal collection',ids:savedIds()};if(state.deck?.startsWith('group:')){const g=state.groups.find(g=>g.id===state.deck.slice(6));return g?{id:state.deck,name:g.name,kind:'Your collection',ids:state.saved.filter(id=>(state.memberships[id]??[]).includes(g.id))}:null;}const d=decks.find(d=>d.id===state.deck);return d?.subject&&state.stemLevel!=='all'?{...d,ids:d.ids.filter(id=>byId.get(id).officialRefs.some(r=>r.stage===state.stemLevel))}:d;}
 function stats(d){const p=practiceIds(d).map(id=>state.progress[keyFor(id)]);return {seen:p.filter(Boolean).length,fresh:p.filter(v=>!v).length,missed:p.filter(v=>v&&!v.correct).length};}
 const shuffled=ids=>{const q=[...ids];for(let i=q.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[q[i],q[j]]=[q[j],q[i]];}return q;};
 const queueKey=()=>state.deck+':'+state.mode+(state.deck==='pocket'?':'+state.pocketFilter+':'+(state.activeGroup??'all'):deck()?.subject?':'+state.stemLevel:'');
 function round(d,last){const ids=practiceIds(d),fresh=ids.filter(id=>!state.progress[keyFor(id)]),missed=ids.filter(id=>state.progress[keyFor(id)]&&!state.progress[keyFor(id)].correct),known=ids.filter(id=>state.progress[keyFor(id)]?.correct);const personal=d.id==='pocket'||d.id.startsWith('group:');const q=personal?shuffled(ids):[...shuffled(fresh),...shuffled(missed),...(!fresh.length?shuffled(known):[])];if(q.length>1&&q[0]===last)q.splice(Math.min(12,q.length-1),0,q.shift());return q;}
 function ensureQueue(last){const d=deck();if(!d)return [];const k=queueKey(),scope=practiceIds(d),allowed=new Set(scope);let q=Array.isArray(state.queues[k])?[...new Set(state.queues[k].filter(id=>allowed.has(id)))]:[];if(q.length){const ids=new Set(q);q.push(...shuffled(scope.filter(id=>!state.progress[keyFor(id)]&&!ids.has(id))));}else q=round(d,last);state.queues[k]=q;return q;}

 function measurePillHtml(items){
  if(!items||!items.length)return '';
  return `<div class="hp-measure-pill" data-measure-pill><small>Measure word</small>${items.map(it=>`<span><b lang="zh-Hans">${esc(it.h)}</b> <em>${esc(it.p)}</em></span>`).join('<span>·</span>')}</div>`;
 }
 function hydrateMeasureWords(hanzi,meaning){
  if(!ling||!config.lookup)return;
  if(ling.syncMeasureWords(hanzi,meaning).length)return;
  void ling.resolveMeasureWords(hanzi,meaning,config.lookup).then(found=>{
   if(!found.length)return;
   for(const slot of app.querySelectorAll(`[data-measure-slot="${CSS.escape(hanzi)}"]`)){
    if(!slot.querySelector('[data-measure-pill]'))slot.innerHTML=measurePillHtml(found);
   }
  });
 }

 const modePicker=()=>`<div class="hp-switch" role="group" aria-label="Practice mode">${btn('Flashcards','mode-normal','',`aria-pressed="${state.mode!=='dictation'}"`)}${btn('Dictation','mode-dictation','',`aria-pressed="${state.mode==='dictation'}"`)}</div>${state.mode!=='dictation'?`<div class="hp-switch hp-flashcard-modes" role="group" aria-label="Flashcard mode">${btn('Classic · words','flashcards-classic','',`aria-pressed="${state.mode==='normal'}"`)}${btn('Characters','flashcards-characters','',`aria-pressed="${state.mode==='characters'}"`)}</div>${state.mode==='characters'?'<p class="hp-note">Individual Chinese characters from this category, shuffled independently. Repeated characters share one card.</p>':''}`:''}${preparing?'<p class="hp-note" role="status">Preparing character flashcards…</p>':''}`;

 function activeModeLabel(){
  if(state.panel==='sentences')return 'Daily Sentences';
  if(state.panel==='soup')return 'Word Soup';
  if(state.panel==='match')return 'Pair Match';
  if(state.panel==='quiz')return 'Listening Quiz';
  if(state.mode==='dictation')return 'Dictation';
  return state.mode==='characters'?'Characters':'Flashcards';
 }

 // Lateral Side Menu: Existing Core Practice at TOP, New Features at BOTTOM (New tags auto-dismiss once opened!)
 function sideDrawer(){
  const isCore=p=>!['quiz','sentences','soup','match'].includes(p);
  const newTag=id=>state.seenFeatures.includes(id)?'':'<span class="hp-new-tag">New</span>';
  return `<div class="hp-drawer-backdrop ${drawerOpen?'is-open':''}" data-drawer-backdrop aria-hidden="${!drawerOpen}">
   <aside class="hp-drawer" aria-label="Practice modes menu">
    <div>
     <div class="hp-row">
      <div><span class="hp-eyebrow">Hanzi Pocket</span><h2 style="margin-top:2px">Practice Modes</h2></div>
      ${btn(icon('x'),'menu-close','hp-icon','aria-label="Close menu"')}
     </div>
     <div class="hp-drawer-group">
      <span class="hp-drawer-label">Core Practice</span>
      <button type="button" class="hp-drawer-item" data-action="mode-normal" ${isCore(state.panel)&&state.mode!=='dictation'?'aria-current="page"':''}>
       ${icon('layers')}<span><strong>Flashcards</strong><small>Classic words &amp; single characters</small></span>
      </button>
      ${state.mode!=='dictation'?`<div class="hp-drawer-sub" role="group" aria-label="Flashcard mode">
       ${btn('Words','flashcards-classic','',`aria-pressed="${state.mode==='normal'}"`)}
       ${btn('Characters','flashcards-characters','',`aria-pressed="${state.mode==='characters'}"`)}
      </div>`:''}
      <button type="button" class="hp-drawer-item" data-action="mode-dictation" ${isCore(state.panel)&&state.mode==='dictation'?'aria-current="page"':''}>
       ${icon('pen-line')}<span><strong>Dictation</strong><small>Listen &amp; recall characters</small></span>
      </button>
      <button type="button" class="hp-drawer-item" data-action="quiz-open" ${state.panel==='quiz'?'aria-current="page"':''}>
       ${icon('headphones')}<span><strong>Listening Quiz</strong><small>Hear a sentence &amp; pick meaning</small></span>
      </button>
     </div>
     <div class="hp-drawer-group is-new">
      <span class="hp-drawer-label">Practice Studio</span>
      <button type="button" class="hp-drawer-item" data-action="nav-sentences" ${state.panel==='sentences'?'aria-current="page"':''}>
       ${icon('book-open')}<span><strong>Daily Sentences ${newTag('sentences')}</strong><small>Your Sentence Pocket · HSK · STEM</small></span>
      </button>
      <button type="button" class="hp-drawer-item" data-action="nav-soup" ${state.panel==='soup'?'aria-current="page"':''}>
       ${icon('sparkles')}<span><strong>Word Soup ${newTag('soup')}</strong><small>5–6 word challenge · Daily W/L</small></span>
      </button>
      <button type="button" class="hp-drawer-item" data-action="nav-match" ${state.panel==='match'?'aria-current="page"':''}>
       ${icon('grid-2x2')}<span><strong>Pair Match ${newTag('match')}</strong><small>Flip &amp; match Hanzi with Pinyin</small></span>
      </button>
     </div>
    </div>
    <div class="hp-drawer-footer">
     <button type="button" class="hp-drawer-util" data-action="cycle-theme">
      <span>Theme</span><span class="hp-small">${state.theme==='dark'?'Dark':state.theme==='system'?'System':'Light'}</span>
     </button>
     <button type="button" class="hp-drawer-util" data-action="settings">
      <span>Settings &amp; Backups</span><span class="hp-small">${config.offlineReady?'Offline OK':'Preparing…'}</span>
     </button>
    </div>
   </aside>
   <div class="hp-drawer-outside" data-action="menu-close"></div>
  </div>`;
 }

 // Clean 4-Tab Bottom Navigation (Groups folded into My Pocket!)
 const nav=()=>`<nav class="hp-nav" aria-label="Main navigation">${[['review','layers','Review'],['hsk','compass','HSK'],['stem','flask-conical','STEM'],['pocket','grid-2x2','My Pocket']].map(([id,i,t])=>btn(icon(i)+t,'nav-'+id,'',state.panel===id?'aria-current="page"':'')).join('')}</nav>`;

 // --- STEM & HSK WITH GLOBAL SEARCH ---
 function stemHome(){
  const track=state.stemTab==='csca'?'foundation':'stem',coverage=csca.coverage[track],all=decks.find(d=>d.id===track+'-all');
  const fields=track==='stem'?`<div class="hp-row hp-section-heading"><h2>Choose a field</h2><span class="hp-small">Your study subjects</span></div><div class="hp-grid hp-subject-grid">${csca.subjects.map(subject=>{const d=subjectDecks.find(d=>d.subject===subject.id),s=stats(d),pct=d.ids.length?Math.round(s.seen/d.ids.length*100):0;return `<button type="button" class="hp-subject" data-action="deck-${d.id}"><span class="hp-subject-top"><span class="hp-subject-zh" lang="zh-Hans">${esc(subject.zh)}</span><span class="hp-small">${pct}%</span></span><h3>${esc(subject.name)}</h3><small>${d.ids.length} words · ${s.seen} seen</small><div class="hp-meter"><span style="width:${pct}%"></span></div></button>`;}).join('')}</div><p class="hp-note">Subject categories by Hanzi Pocket. A word can belong to several fields; your learning progress is shared.</p>`:'';
  return `<span class="hp-zh-label" lang="zh-Hans">${track==='stem'?'理科中文':'基础中文'}</span><h1>${track==='stem'?'A language<br>for discovery.':'Build your<br>Chinese foundation.'}</h1><p class="hp-lead">${track==='stem'?'The complete CSCA word list, organised by the subjects you study.':'General and academic Chinese, separate from your science subjects.'}</p><div class="hp-switch" role="group" aria-label="STEM section">${btn('STEM Chinese','tab-subjects','',`aria-pressed="${state.stemTab==='subjects'}"`)}${btn('CSCA foundation','tab-csca','',`aria-pressed="${state.stemTab==='csca'}"`)}</div>${gallery()}${fields}<div class="hp-feature hp-curriculum"><span class="hp-eyebrow">Official vocabulary · ${track==='stem'?'STEM Chinese':'Foundation Chinese'}</span><h2>${coverage.entries.toLocaleString()} source entries.</h2><p class="hp-small">${coverage.terms.toLocaleString()} distinct cards. Every official vocabulary row is included; identical character/pronunciation entries share one card.</p>${btn(icon('grid-2x2')+'Browse all words','deck-'+all.id)}</div><div class="hp-row hp-section-heading"><h2>${track==='stem'?'Browse by difficulty':'Choose a level'}</h2><span class="hp-small">All entries included</span></div>${stages.map(([stage,name,zh])=>{const d=decks.find(v=>v.id===track+'-'+stage),s=stats(d),pct=d.ids.length?Math.round(s.seen/d.ids.length*100):0;return `<button class="hp-path" data-action="deck-${d.id}"><span class="hp-subject-zh" lang="zh-Hans">${zh}</span><span class="hp-path-copy"><h3>${name}</h3><p>${coverage.stages[stage].entries.toLocaleString()} source entries · ${d.ids.length.toLocaleString()} cards · ${s.seen} seen</p><div class="hp-meter"><span style="width:${pct}%"></span></div></span>${icon('arrow-up-right')}</button>`;}).join('')}${btn(icon('headphones')+'Scientific listening quiz','quiz-open-stem','hp-secondary','style="margin-top:16px"')}<p class="hp-note">Source checked 9 Nov 2026. Latest syllabus located: ${esc(csca.syllabusEdition)} edition. <a href="./CSCA-SOURCES.txt">Coverage &amp; official sources</a>.</p>`;
 }

 function hskHome(){return `<span class="hp-eyebrow">General Chinese · complete library</span><h1 style="margin-top:8px">A world of words.</h1><p class="hp-lead">All 3,600 HSK entries. New words first, with spaced revisits.</p>${gallery()}<div class="hp-row hp-section-heading"><h2>Browse by level</h2></div>${hsk.map(d=>{const s=stats(d),pct=d.ids.length?Math.round(s.seen/d.ids.length*100):0;return `<button class="hp-path" data-action="deck-${d.id}"><span class="hp-subject-zh" lang="zh-Hans">${d.zh}</span><span class="hp-path-copy"><h3>${d.name}</h3><p>${d.ids.length} entries · ${s.seen} seen in ${modeName().toLowerCase()}</p><div class="hp-meter"><span style="width:${pct}%"></span></div></span>${icon('arrow-up-right')}</button>`;}).join('')}`;}

 function stemResultBadge(w){
  if(w.track==='foundation'){
   const st=w.officialRefs?.[0]?.stage;
   return st?stages.find(x=>x[0]===st)?.[1]||'CSCA':'CSCA';
  }
  const sid=w.subjects?.[0];
  const subj=csca.subjects.find(s=>s.id===sid);
  return subj?subj.name.split(' ')[0]:'STEM';
 }
 function galleryIds(){
  if(state.panel==='pocket')return savedIds();
  if(state.panel==='hsk'&&!state.deck)return catalog.map(w=>w.id);
  if(state.panel==='stem'&&!state.deck){
   const track=state.stemTab==='csca'?'foundation':'stem';
   return csca.words.filter(w=>w.track===track).map(w=>w.id);
  }
  return deck()?.ids??[];
 }
 const searchKey=s=>String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\s]/g,'');
 function wordStatusDot(id){const p=state.progress[keyFor(id)];if(!p)return '';return `<span class="hp-tile-dot ${p.correct?'is-known':'is-missed'}" aria-hidden="true"></span>`;}
 function galleryContent(){
  const allHsk=state.panel==='hsk'&&!state.deck;
  const allStem=state.panel==='stem'&&!state.deck;
  const globalSearch=allHsk||allStem;
  if(globalSearch&&!query.trim()){
   return `<p class="hp-note">${allHsk?'Search all HSK levels by characters, pinyin or English meaning.':'Search all '+(state.stemTab==='csca'?'CSCA foundation':'STEM')+' entries by characters, pinyin or English meaning.'}</p>`;
  }
  const n=searchKey(query),ids=galleryIds().filter(id=>{const w=byId.get(id);return searchKey(w.h+' '+w.p+' '+w.m).includes(n);});
  const showList=state.panel==='pocket'&&state.pocketView==='list'&&!selecting;
  const viewToggle=state.panel==='pocket'&&!selecting?btn(state.pocketView==='list'?'Grid':'List','toggle-pocket-view','hp-text'):'';
  const itemsHtml=showList
   ?`<div class="hp-word-list">${ids.slice(0,limit).map(id=>{const w=byId.get(id),p=state.progress[keyFor(id)];return `<button class="hp-word-row" data-action="word-${esc(id)}"><span class="hp-word-row-left"><span class="hp-word-row-zh" lang="zh-Hans">${esc(w.h)}</span><span class="hp-word-row-meta"><strong>${esc(w.p)}</strong><small>${esc(cleanM(w.m))}</small></span></span>${p?`<span class="hp-tile-dot ${p.correct?'is-known':'is-missed'}" style="position:static"></span>`:''}</button>`;}).join('')}</div>`
   :`<div class="hp-word-grid">${ids.slice(0,limit).map(id=>{const w=byId.get(id);const badge=allHsk?'HSK '+w.level:allStem?stemResultBadge(w):'';return `<button class="hp-word-tile ${globalSearch?'hp-hsk-result':''} ${selected.has(id)?'selected':''} ${[...w.h].length>3?'hp-long-word':''}" data-action="word-${esc(id)}" aria-label="${selecting?'Select ':'Open '}${esc(w.h)}${badge?', '+badge:''}" ${selecting?`aria-pressed="${selected.has(id)}"`:''}><span lang="zh-Hans">${esc(w.h)}</span>${!selecting&&!globalSearch?wordStatusDot(id):''}${badge?'<small class="hp-tile-level">'+esc(badge)+'</small>':''}${selecting?`<span class="hp-select-mark">${selected.has(id)?'✓':''}</span>`:''}</button>`;}).join('')}</div>`;
  return `<div class="hp-row hp-gallery-tools"><span class="hp-small" role="status">${ids.length} words${allHsk?' across all HSK levels':allStem?' across '+(state.stemTab==='csca'?'CSCA foundation':'all STEM fields'):''}${selecting?' · '+selected.size+' selected':''}</span><div style="display:flex;gap:12px">${viewToggle}${btn(selecting?'Done':'Select','select','hp-text')}</div></div>${selecting?btn('Add '+selected.size+' to collections','organize','hp-secondary',selected.size?'':'disabled'):''}${itemsHtml}${!ids.length?'<p class="hp-note">'+(query.trim()?'No words match your search. Try different characters, pinyin or a meaning.':'No words here yet. Save a word or add your own.')+'</p>':''}${ids.length>limit?btn('Show more words','more','hp-secondary','style="margin-top:14px"'):''}`;
 }
 const gallery=()=>{
  const allHsk=state.panel==='hsk'&&!state.deck,allStem=state.panel==='stem'&&!state.deck;
  const aria=allHsk?'Search all HSK levels':allStem?'Search all STEM entries':'Search vocabulary';
  const ph=allHsk?'Search all HSK levels':allStem?'Search all '+(state.stemTab==='csca'?'CSCA foundation':'STEM')+' words':'Characters, pinyin, meaning';
  return `<label class="hp-search">${icon('search')}<input type="search" aria-label="${aria}" placeholder="${ph}" value="${esc(query)}"></label><div data-gallery>${galleryContent()}</div>`;
 };

 function subjectLevels(d){if(!d.subject)return '';const full=subjectDecks.find(v=>v.id===d.id);return `<div class="hp-level-filter"><label for="hp-stem-level">Difficulty</label><select id="hp-stem-level" data-stem-level>${[['all','All levels'],...stages].map(([stage,name])=>{const count=full.ids.filter(id=>stage==='all'||byId.get(id).officialRefs.some(r=>r.stage===stage)).length;return `<option value="${stage}" ${state.stemLevel===stage?'selected':''}>${name} · ${count} words</option>`;}).join('')}</select></div>`;}
 function selectedDeck(){const d=deck(),s=stats(d);return `${btn(icon('arrow-left')+(state.panel==='hsk'?'All HSK levels':'Back to '+(state.stemTab==='csca'?'CSCA foundation':'STEM Chinese')),'close-deck','hp-text hp-back')}<span class="hp-eyebrow">${esc(d.kind)}</span><h1 style="margin-top:8px">${esc(d.name)}</h1>${d.desc?`<p class="hp-lead">${esc(d.desc)}</p>`:''}${subjectLevels(d)}${modePicker()}<div class="hp-counts"><div><strong>${s.fresh}</strong><span>New</span></div><div><strong>${s.missed}</strong><span>To revisit</span></div><div><strong>${s.seen}</strong><span>Seen in this mode</span></div></div>${btn(icon('play')+(s.seen?'Continue ':'Start ')+(state.mode==='dictation'?'dictation':state.mode==='characters'?'character flashcards':'flashcards'),'start','hp-primary','style="margin-top:16px" '+(d.ids.length?'':'disabled'))}<div class="hp-row hp-section-heading"><h2>The character gallery</h2><span class="hp-small">${d.ids.length} entries</span></div>${gallery()}`;}

 // --- CLEAN MY POCKET (No mode switches, no sprawling collection chips — single Picker sheet!) ---
 function pocketFilterLabel(){
  const g=state.groups.find(v=>v.id===state.activeGroup);
  if(g)return g.name;
  const src={all:'All Saved',hsk:'HSK Saved',stem:'STEM Saved',personal:'Personal Words'}[state.pocketFilter]||'All Saved';
  return src;
 }
 function pocket(){
  const g=state.groups.find(v=>v.id===state.activeGroup),ids=savedIds();
  return `<div class="hp-row" style="margin-bottom:12px"><h1>My Pocket.</h1>${btn(icon('plus'),'new-word','hp-icon','aria-label="Add your own word"')}</div>
   <div class="hp-deck-bar">
    <button type="button" class="hp-deck-picker" data-action="open-pocket-picker">
     <div><small>${g?'Collection':'Filter &amp; Collections'}</small><strong>${esc(pocketFilterLabel())} (${ids.length})</strong></div>
     ${icon('chevron-down')}
    </button>
    <button type="button" class="hp-add-pill" data-action="${g?'start-group-'+g.id:'start-pocket'}" ${ids.length?'':'disabled'}>${icon('play')}Practise</button>
   </div>
   ${g?`<div class="hp-row" style="margin:-4px 0 6px">${btn('Add words to collection','add-group-words-'+g.id,'hp-text')}${btn('Edit collection','edit-group-'+g.id,'hp-text')}</div>`:''}
   ${preparing?'<p class="hp-note" role="status">Preparing character flashcards…</p>':''}
   ${gallery()}`;
 }

 // --- LISTENING QUIZ ---
 function listeningQuiz(){
  const q=state.quiz,s=q.totals[q.topic],item=q.question,answered=q.picked!==null;
  const picker=`<div class="hp-switch" role="group" aria-label="Listening topic">${btn('Everyday Chinese','quiz-topic-everyday','',`aria-pressed="${q.topic==='everyday'}"`)}${btn('Scientific Chinese','quiz-topic-stem','',`aria-pressed="${q.topic==='stem'}"`)}</div>`;
  const top=`${btn(icon('arrow-left')+'Back to Review','nav-review','hp-text hp-back')}<span class="hp-eyebrow">Listening practice</span><h1 style="margin-top:8px">${item?'Listen &amp; choose.':'Listen. Imagine.<br>Understand.'}</h1>${item?'':'<p class="hp-lead">Changing sentences, one clear idea at a time.</p>'}${picker}`;
  if(!item)return top+`<div class="hp-feature"><span class="hp-eyebrow">Fresh combinations, on your device</span><h2>More than a word.</h2><p class="hp-small">Listen to a sentence and choose its meaning. Characters and pinyin appear after you answer.</p>${btn(icon('headphones')+'Start listening','quiz-start')}</div><p class="hp-note">Values, people, actions and contexts change. The last 100 sentences are kept out of the next draw.</p>${s.total?`<p class="hp-note">${s.correct} correct out of ${s.total} in this topic.</p>`:''}`;
  return top+`<section class="hp-listening" aria-label="Sentence listening quiz"><div class="hp-row"><span class="hp-eyebrow">Choose the meaning</span><span class="hp-small">${s.correct} / ${s.total} correct</span></div><div class="hp-quiz-audio">${btn(icon('volume-2')+'Play sentence','quiz-play','hp-primary')}${btn(icon('turtle')+'Slow','quiz-slow','hp-secondary')}</div>${audioStatus?`<p class="hp-audio-status" role="status">${esc(audioStatus)}</p>`:''}<div class="hp-quiz-choices" aria-label="Answer choices">${item.choices.map((choice,i)=>{const right=answered&&choice===item.answer,wrong=answered&&q.picked===i&&!right;return btn(`<span class="hp-choice-letter">${String.fromCharCode(65+i)}</span><span>${esc(choice)}${right?'<strong>Correct answer</strong>':wrong?'<strong>Your answer</strong>':''}</span>`,'quiz-choice-'+i,'hp-quiz-choice'+(right?' is-correct':wrong?' is-incorrect':''),answered?'disabled':'');}).join('')}</div>${answered?`<div class="hp-quiz-feedback" role="status"><h2>${item.choices[q.picked]===item.answer?'You heard it.':'Listen once more.'}</h2><p class="hp-quiz-chinese" lang="zh-Hans">${esc(item.text)}</p><p class="hp-small">${esc(item.pinyin)}</p><p>${esc(item.answer)}</p></div>${btn('Next sentence'+icon('arrow-right'),'quiz-next','hp-primary')}`:'<p class="hp-note">Replay as often as you like. Choose an answer to reveal the sentence.</p>'}</section>`;
 }
 function openQuiz(topic){stopAudio();state.panel='quiz';state.study=false;state.deck=null;state.history=[];modal=null;drawerOpen=false;audioStatus='';resetView();if(topic&&state.quiz.topic!==topic){state.quiz.topic=topic;state.quiz.question=null;state.quiz.picked=null;}finish();}
 function nextQuiz(){try{stopAudio();const q=state.quiz;q.question=window.HPListening.generate(q.topic,q.recent);q.recent=[...q.recent,q.question.id].slice(-100);q.picked=null;audioStatus='';finish();app.querySelector('.hp-listening')?.scrollIntoView?.({block:'start',behavior:'instant'});void speakQuiz();}catch(e){message=e.message;render();}}
 function speakQuiz(slow=false){const item=state.quiz.question;if(item)return speakText(item.text,()=>state.panel==='quiz'&&state.quiz.question?.id===item.id,slow);}

 // --- DAILY SENTENCES + 1-TAP SAVE SENTENCE ---
 function sentenceDeckMeta(){
  if(state.sentenceDeck==='my-all')return {id:'my-all',name:'All My Sentences',desc:'Your personal Sentence Pocket'};
  if(state.sentenceDeck==='auto-hsk')return {id:'auto-hsk',name:'HSK Everyday',desc:'Unlimited auto-generated HSK sentences'};
  if(state.sentenceDeck==='auto-stem')return {id:'auto-stem',name:'STEM & CSCA',desc:'Unlimited auto-generated science sentences'};
  if(state.sentenceDeck==='auto-mix')return {id:'auto-mix',name:'Mix Everything',desc:'My Sentences + HSK + STEM'};
  if(state.sentenceDeck.startsWith('sgroup:')){
   const g=state.sentenceGroups.find(v=>v.id===state.sentenceDeck.slice(7));
   if(g)return {id:state.sentenceDeck,name:g.name,desc:'Sentence collection'};
  }
  state.sentenceDeck='my-all';
  return {id:'my-all',name:'All My Sentences',desc:'Your personal Sentence Pocket'};
 }
 function personalSentencePool(){
  if(state.sentenceDeck.startsWith('sgroup:')){
   const gid=state.sentenceDeck.slice(7);
   return state.sentences.filter(s=>(s.groupIds||[]).includes(gid));
  }
  return state.sentences;
 }
 function loadNextSentence(){
  stopAudio();sentenceRevealed=false;sentenceTokens=[];selectedTokenIdx=null;audioStatus='';
  const id=state.sentenceDeck;
  if(id==='my-all'||id.startsWith('sgroup:')){
   const pool=personalSentencePool();
   if(!pool.length){curSentence=null;return;}
   curSentence={...pool[sentenceIndex%pool.length],tag:sentenceDeckMeta().name};
   sentenceIndex++;
  }else if(id==='auto-mix'){
   const pool=state.sentences;
   if(pool.length&&Math.random()<0.45){
    curSentence={...pool[Math.floor(Math.random()*pool.length)],tag:'My Sentence'};
   }else{
    curSentence=soupMod?soupMod.generateDailySentence(Math.random()<0.5?'hsk':'stem',state.sentenceRecent):null;
   }
  }else{
   const topic=id==='auto-stem'?'stem':'hsk';
   curSentence=soupMod?soupMod.generateDailySentence(topic,state.sentenceRecent):null;
  }
  if(curSentence?.zh)state.sentenceRecent=[...state.sentenceRecent,curSentence.zh].slice(-60);
 }
 async function revealSentence(){
  if(!curSentence||sentenceRevealed)return;
  sentenceRevealed=true;
  if(ling){
   sentenceTokens=await ling.segmentSentence(curSentence.zh,byHanzi,config.lookup);
   if(!curSentence.pinyin)curSentence.pinyin=sentenceTokens.map(t=>t.plain?t.h:(t.p||t.h)).join(' ').replace(/\s+([，。！？、；：,.!?;:])/g,'$1');
  }else{
   sentenceTokens=[{h:curSentence.zh,p:curSentence.pinyin||'',m:curSentence.en,plain:false}];
  }
  render();
 }
 function sentencesPanel(){
  const meta=sentenceDeckMeta();
  if(sentenceView==='practice'&&!curSentence)loadNextSentence();
  const top=`
   <div class="hp-deck-bar">
    <button type="button" class="hp-deck-picker" data-action="open-sentence-decks">
     <div><small>Practicing Deck</small><strong>${esc(meta.name)}</strong></div>
     ${icon('chevron-down')}
    </button>
    <button type="button" class="hp-add-pill" data-action="open-add-sentence">${icon('plus')}Add</button>
   </div>
   <div class="hp-switch" style="margin:0 0 14px" role="group" aria-label="Sentence view">
    ${btn('Practice','sentence-view-practice','',`aria-pressed="${sentenceView==='practice'}"`)}
    ${btn(`Sentence Pocket (${state.sentences.length})`,'sentence-view-manage','',`aria-pressed="${sentenceView==='manage'}"`)}
   </div>`;

  if(sentenceView==='manage'){
   return top+(state.sentences.length
    ?`<div class="hp-row" style="margin-bottom:10px"><span class="hp-small">Stored on device &amp; included in backups</span>${btn(icon('plus')+'New collection','new-sgroup','hp-text')}</div>`
     +state.sentences.map(s=>`<article class="hp-sentence-item"><div class="hp-row"><strong style="font-size:13px">${esc(s.en)}</strong><div style="display:flex;gap:4px">${btn(icon('pencil'),'edit-sentence-'+s.id,'hp-icon','aria-label="Edit sentence"')}${btn(icon('trash-2'),'delete-sentence-'+s.id,'hp-icon hp-danger','aria-label="Delete sentence"')}</div></div><div class="hp-zh" lang="zh-Hans">${esc(s.zh)}</div>${s.pinyin?`<div class="hp-small">${esc(s.pinyin)}</div>`:''}</article>`).join('')
    :`<div class="hp-empty"><span lang="zh-Hans">句</span><h2>Your Sentence Pocket is empty.</h2><p>Add sentences in English or Chinese—translate online when connected, edit freely, and practice offline anytime.</p>${btn(icon('plus')+'Add your first sentence','open-add-sentence')}</div>`);
  }

  if(!curSentence){
   return top+`<div class="hp-empty"><span lang="zh-Hans">句</span><h2>No sentences in ${esc(meta.name)} yet.</h2><p>Add your own sentence, or pick an auto-generated HSK / STEM deck from the menu above.</p>${btn(icon('plus')+'Add a sentence','open-add-sentence')}${btn('Practice HSK Everyday instead','pick-sdeck-auto-hsk','hp-secondary','style="margin-top:10px"')}</div>`;
  }

  const alreadySaved=state.sentences.some(s=>s.zh.trim()===curSentence.zh.trim());
  const selTok=selectedTokenIdx!==null?sentenceTokens[selectedTokenIdx]:null;
  const tokSaved=Boolean(selTok&&findSavedByHanzi(selTok.h));

  return top+`
   <section class="hp-sentence-card" data-sentence-card aria-label="Sentence flashcard">
    <div class="hp-row">
     <span class="hp-eyebrow">${esc(curSentence.tag||meta.name)}</span>
     <button type="button" class="hp-sent-save-btn ${alreadySaved?'is-saved':''}" data-action="sentence-save-current" ${alreadySaved?'disabled':''}>${icon(alreadySaved?'bookmark-check':'bookmark')}${alreadySaved?'In Pocket':'Save sentence'}</button>
    </div>
    <div data-action="sentence-reveal" style="cursor:pointer;padding:12px 0">
     <p class="hp-sentence-en">“${esc(curSentence.en)}”</p>
     ${sentenceRevealed?`
      <div class="hp-sentence-reveal">
       <div class="hp-token-flow">${sentenceTokens.map((t,i)=>t.plain
        ?`<span class="hp-token"><small>&nbsp;</small><span lang="zh-Hans">${esc(t.h)}</span></span>`
        :`<button type="button" class="hp-token is-word ${selectedTokenIdx===i?'is-selected':''}" data-action="sentence-token-${i}"><small>${esc(t.p||'')}</small><span lang="zh-Hans">${esc(t.h)}</span></button>`).join('')}</div>
      </div>`
      :`<p class="hp-small" style="text-align:center;margin-top:16px">Guess the Chinese first, then tap anywhere to reveal characters and pinyin.</p>`}
    </div>
    ${audioStatus?`<p class="hp-audio-status" role="status">${esc(audioStatus)}</p>`:''}
    <div class="hp-row" style="border-top:1px solid var(--hp-line);padding-top:12px">
     <div style="display:flex;gap:8px">${btn(icon('volume-2')+'Listen','sentence-listen','hp-text')}${btn('Slow','sentence-slow','hp-text')}</div>
     ${btn('Next sentence'+icon('arrow-right'),'sentence-next','hp-primary','style="width:auto;min-height:42px;padding:8px 16px"')}
    </div>
   </section>
   ${sentenceRevealed&&selTok?`<div class="hp-token-inspector"><div><div style="display:flex;align-items:baseline;gap:8px"><strong style="font:22px var(--hp-hanzi)" lang="zh-Hans">${esc(selTok.h)}</strong><span class="hp-small" style="color:var(--hp-navy);font-weight:600">${esc(selTok.p||'')}</span></div><p class="hp-small" style="margin-top:2px">${esc(selTok.m||'')}</p></div>${btn(tokSaved?'✓ Saved':'+ My Pocket','save-sentence-word','hp-secondary','style="width:auto;min-height:38px;padding:6px 12px" '+(tokSaved?'disabled':''))}</div>`:''}`;
 }

 // --- WORD SOUP v3.4 (5/6-Word Pool · W/L Daily Record · 4-Part AI Feedback · Typing Only) ---
 function soupSourcePool(){
  if(state.soupSource.startsWith('group:')){
   const gid=state.soupSource.slice(6);
   const ids=state.saved.filter(id=>(state.memberships[id]??[]).includes(gid));
   if(ids.length)return ids.map(id=>byId.get(id)).filter(Boolean);
  }
  if(state.soupSource==='pocket'&&state.saved.length){
   return state.saved.map(id=>byId.get(id)).filter(Boolean);
  }
  return catalog.filter(w=>w.level<=state.soupHsk).map(w=>byId.get(w.id)).filter(Boolean);
 }
 function soupSourceLabel(){
  if(state.soupSource.startsWith('group:')){
   const g=state.groups.find(v=>v.id===state.soupSource.slice(6));
   if(g)return g.name;
  }
  if(state.soupSource==='pocket'&&state.saved.length)return 'My Pocket';
  return 'HSK 1–'+state.soupHsk;
 }
 function nextSoupRound(){
  if(!soupMod)return;
  soupRoundIdx++;
  curSoup=soupMod.generateRound({pool:soupSourcePool(),hskLevel:state.soupHsk,difficulty:state.soupDiff,roundIndex:soupRoundIdx,memberships:state.memberships});
  soupDraft='';soupPeeked=new Set();soupShowEx=false;soupResult=null;
 }
 function soupPanel(){
  if(!curSoup)nextSoupRound();
  const r=curSoup,daily=ensureTodaySoupRecord();
  const wins=daily.results.filter(v=>v==='W').length,losses=daily.results.filter(v=>v==='L').length;
  const poolBanner=state.soupPool.length?`<div class="hp-pool-banner"><div><strong>${state.soupPool.length} sentence${state.soupPool.length>1?'s':''} in Offline Waiting Pool</strong><span class="hp-small">${isOnline()?'Back online — ready to check':'Will check once you are back online'}</span></div><button type="button" data-action="soup-check-pool" ${!isOnline()||soupChecking?'disabled':''}>${soupChecking?'Checking…':'Check now'}</button></div>`:'';

  if(!r)return `<div class="hp-empty"><span lang="zh-Hans">汤</span><h2>Add some words to start Word Soup.</h2><p>Save words into My Pocket or switch your Word Soup source to HSK.</p>${btn('Word Soup settings','open-soup-setup')}</div>`;

  const rule=r.rule||{kind:'free'};
  return `
   <div class="hp-wl-strip" aria-label="Daily Word Soup record">
    <div>
     <span class="hp-eyebrow">Today’s Record</span>
     <div class="hp-wl-counts"><span class="is-w">${wins}W</span> · <span class="is-l">${losses}L</span></div>
    </div>
    <div class="hp-wl-pills">${daily.results.length?daily.results.slice(-10).map(v=>`<span class="hp-wl-pill ${v==='W'?'is-w':'is-l'}">${v}</span>`).join(''):'<span class="hp-small">No rounds yet today</span>'}</div>
   </div>
   <button type="button" class="hp-soup-setup-btn" data-action="open-soup-setup">
    <span>HSK ${state.soupHsk} · Level ${state.soupDiff}/3 · ${esc(soupSourceLabel())}</span>
    ${icon('chevron-down')}
   </button>
   <div class="hp-row" style="margin-bottom:10px"><span class="hp-small">${esc(r.diffLabel||'')}</span>${btn('New pool'+icon('arrow-right'),'soup-next','hp-text','style="min-height:32px;padding:4px 0"')}</div>
   ${poolBanner}
   <section class="hp-card" aria-label="Word Soup challenge">
    <div class="hp-soup-section-head">
     <span class="hp-eyebrow">Word Pool (${r.poolWords.length})</span>
     <span class="hp-goal-pill">Use at least ${r.minRequired} to Win</span>
    </div>
    <div class="hp-soup-chips">${r.poolWords.map((w,i)=>{const pk=soupPeeked.has('w'+i);return `<button type="button" class="hp-soup-chip" data-action="soup-peek-w${i}">${pk?`<span class="hp-peek-zh" lang="zh-Hans">${esc(w.hanzi)}</span><span class="hp-small">${esc(w.pinyin)}</span>`:esc(w.en)}</button>`;}).join('')}</div>
    <p class="hp-small" style="margin-top:8px">Tap any word to peek at its Chinese characters &amp; pinyin.</p>
    ${rule.kind!=='free'?`<div class="hp-soup-rule">
     <div class="hp-row">
      <div><span class="hp-eyebrow">HSK ${r.hskLevel} · ${rule.kind==='connector'?'Include Connector':'Use Structure'}</span><div class="hp-rule-head"><span class="hp-rule-zh" lang="zh-Hans">${esc(rule.title)}</span><span class="hp-rule-py">${esc(rule.pinyin)}</span></div></div>
      ${btn(soupShowEx?'Hide':'Example','soup-toggle-ex','hp-text','style="min-height:34px;padding:4px 8px"')}
     </div>
     <p class="hp-small" style="margin-top:4px">${esc(rule.meaning)}</p>
     ${soupShowEx?`<p class="hp-small" style="margin-top:8px;padding-top:8px;border-top:1px solid var(--hp-line);color:var(--hp-ink)">${esc(rule.example)}</p>`:''}
    </div>`:`<div class="hp-soup-rule is-free"><p class="hp-small"><strong>Open round:</strong> No grammar rule required this round—just weave at least ${r.minRequired} pool words into a natural Chinese sentence.</p></div>`}
   </section>
   <textarea class="hp-soup-textarea" data-soup-input rows="3" maxlength="240" placeholder="Type your Chinese sentence here…">${esc(soupDraft)}</textarea>
   ${btn(soupChecking?'Checking sentence…':isOnline()&&activeAiUrl()?'Check Sentence':'Save to Offline Waiting Pool','soup-submit','hp-primary',soupChecking?'disabled':'')}
   ${soupResult?`<section class="hp-soup-result" role="status">
    <div class="hp-row">
     <span class="hp-result-badge ${soupResult.won?'is-w':'is-l'}">${soupResult.won?'WIN (W)':'LOSS (L)'}</span>
     <span class="hp-small">${soupResult.usedWords.length} / ${soupResult.poolSize||r.poolWords.length} words used · need ${soupResult.minRequired||r.minRequired}</span>
    </div>
    ${soupResult.userTranslation?`<div class="hp-ai-block"><span class="hp-eyebrow">Your sentence means</span><p style="font-size:13px">${esc(soupResult.userTranslation)}</p></div>`:''}
    <div class="hp-ai-block">
     <span class="hp-eyebrow">Suggested correction</span>
     <div style="font:19px/1.4 var(--hp-hanzi);color:var(--hp-navy)" lang="zh-Hans">${esc(soupResult.correctedChinese)}</div>
     ${soupResult.correctedPinyin?`<div class="hp-small" style="margin-top:2px">${esc(soupResult.correctedPinyin)}</div>`:''}
     ${soupResult.correctedEnglish?`<p style="font-size:12px;margin-top:6px">${esc(soupResult.correctedEnglish)}</p>`:''}
    </div>
    <div class="hp-ai-block"><span class="hp-eyebrow">Advice</span><p style="font-size:12px;line-height:1.55">${esc(soupResult.advice)}</p></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">${btn('+ Sentence Pocket','soup-save-sentence','hp-secondary')}${btn('Next Round'+icon('arrow-right'),'soup-next','hp-primary')}</div>
   </section>`:''}`;
 }

 // --- PAIR MATCH MEMORY GAME (Navy Hanzi + Jade Sage Pinyin) ---
 function matchSourcePool(){
  if(state.matchSource.startsWith('group:')){
   const gid=state.matchSource.slice(6);
   const ids=state.saved.filter(id=>(state.memberships[id]??[]).includes(gid));
   if(ids.length>=2)return ids.map(id=>byId.get(id)).filter(Boolean);
  }
  if(state.matchSource==='pocket'&&state.saved.length>=2)return state.saved.map(id=>byId.get(id)).filter(Boolean);
  if(state.matchSource==='stem')return csca.words.filter(w=>w.track==='stem');
  if(state.matchSource.startsWith('hsk-')){
   const lv=Number(state.matchSource.slice(4));
   return catalog.filter(w=>w.level===lv).map(w=>byId.get(w.id)).filter(Boolean);
  }
  return catalog.filter(w=>w.level<=2).map(w=>byId.get(w.id)).filter(Boolean);
 }
 function matchSourceLabel(){
  if(state.matchSource.startsWith('group:')){const g=state.groups.find(v=>v.id===state.matchSource.slice(6));if(g)return g.name;}
  if(state.matchSource==='pocket'&&state.saved.length>=2)return 'My Pocket';
  if(state.matchSource==='stem')return 'STEM Chinese';
  if(state.matchSource.startsWith('hsk-'))return 'HSK '+state.matchSource.slice(4);
  return 'HSK 1–2';
 }
 function startMatchBoard(){
  clearTimeout(matchTimer);matchLocked=false;
  curBoard=matchMod?matchMod.createBoard(matchSourcePool(),state.matchPairs):null;
 }
 function matchPanel(){
  if(!curBoard)startMatchBoard();
  if(!curBoard)return `<div class="hp-empty"><span lang="zh-Hans">配</span><h2>Need at least 2 words to play Pair Match.</h2><p>Save a couple of words in My Pocket or pick an HSK / STEM deck.</p>${btn('Choose deck','open-match-setup')}</div>`;
  const done=curBoard.matched.length===curBoard.pairs.length;
  return `
   <div class="hp-deck-bar">
    <button type="button" class="hp-deck-picker" data-action="open-match-setup">
     <div><small>Pair Match Deck</small><strong>${esc(matchSourceLabel())} · ${curBoard.pairs.length} pairs</strong></div>
     ${icon('chevron-down')}
    </button>
    <button type="button" class="hp-add-pill" data-action="match-restart">${icon('shuffle')}New</button>
   </div>
   <div class="hp-match-legend">
    <span><span class="hp-swatch is-h"></span>Characters &nbsp;&nbsp;<span class="hp-swatch is-p"></span>Pinyin</span>
    <strong>${curBoard.matched.length}/${curBoard.pairs.length} · ${curBoard.moves} moves</strong>
   </div>
   ${curBoard.lastMatched?`<div class="hp-match-banner"><span><strong lang="zh-Hans">${esc(curBoard.lastMatched.h)}</strong> · ${esc(curBoard.lastMatched.p)} — ${esc(curBoard.lastMatched.m)}</span>${btn(icon('volume-2'),'match-speak','hp-icon','style="min-width:32px;min-height:32px" aria-label="Listen"')}</div>`:'<p class="hp-small" style="text-align:center;margin-bottom:6px">Tap 1 Navy card and 1 Jade card to match Characters with Pinyin.</p>'}
   <div class="hp-match-grid ${curBoard.cards.length>=16?'is-16':''}">
    ${curBoard.cards.map(c=>{
     const isMatched=curBoard.matched.includes(c.pairId);
     const isFlipped=curBoard.flipped.includes(c.uid);
     const isWrong=curBoard.wrong.includes(c.uid);
     const cls=['hp-mem-card',isFlipped?'is-flipped':'',isMatched?'is-matched':'',isWrong?'is-wrong':''].filter(Boolean).join(' ');
     return `<button type="button" class="${cls}" data-action="match-card-${esc(c.uid)}" aria-label="${isFlipped||isMatched?esc(c.label):(c.kind==='hanzi'?'Character card':'Pinyin card')}">
      <div class="hp-mem-inner">
       <div class="hp-mem-face hp-mem-back ${c.kind==='hanzi'?'is-hanzi':'is-pinyin'}">
        ${c.kind==='hanzi'?'<span class="hp-seal-box" lang="zh-Hans">字</span><small>Hanzi</small>':TONE_EMBLEM_SVG+'<small>Pinyin</small>'}
       </div>
       <div class="hp-mem-face hp-mem-front ${c.kind==='hanzi'?'is-hanzi':'is-pinyin'}">
        <span class="${c.kind==='hanzi'?'hp-mem-zh':'hp-mem-py'}" ${c.kind==='hanzi'?'lang="zh-Hans"':''}>${esc(c.label)}</span>
       </div>
      </div>
     </button>`;
    }).join('')}
   </div>
   ${done?`<div class="hp-card" style="margin-top:14px;text-align:center"><h2>All ${curBoard.pairs.length} pairs matched!</h2><p class="hp-small" style="margin:6px 0 14px">Finished in <strong>${curBoard.moves} moves</strong>.</p>${btn('Play another board','match-restart')}</div>`:''}`;
 }

 // --- CLOUDFLARE QWEN WORKER CLIENT ---
 async function callWorker(path,payload){
  const base=activeAiUrl();
  if(!base)throw new Error('AI service is currently unavailable.');
  const response=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||'AI service returned an error ('+response.status+').');
  return data;
 }

 // --- CLEAN REVIEW HOME (No bulky mode switches!) ---
 function review(){
  const knownCount=Object.values(state.progress).filter(p=>p&&p.correct).length;
  const daily=ensureTodaySoupRecord();
  const wins=daily.results.filter(v=>v==='W').length,losses=daily.results.filter(v=>v==='L').length;
  return `<span class="hp-eyebrow">Daily practice</span><h1 style="margin-top:8px">Your daily<br>Chinese ritual.</h1><p class="hp-lead">Switch practice modes anytime from the top-left menu.</p>
   <div class="hp-stats-strip">
    <div class="hp-stat-box"><strong>${state.saved.length}</strong><span>Saved words</span></div>
    <div class="hp-stat-box"><strong>${knownCount}</strong><span>Mastered</span></div>
    <div class="hp-stat-box"><strong>${state.sentences.length}</strong><span>Sentences</span></div>
   </div>
   <div class="hp-feature"><span class="hp-eyebrow">My Pocket · ${esc(modeName())}</span><h2>${state.saved.length} saved words</h2><p class="hp-small">Review your Pocket, then continue in your last HSK level.</p>${btn(icon('play')+'Start '+modeName().toLowerCase(),'review-pocket','hp-primary',state.saved.length?'':'disabled')}</div>
   <div style="display:grid;gap:10px;margin-top:14px">
    <button type="button" class="hp-card-btn" data-action="nav-sentences"><div><strong style="font-size:14px">Daily Sentences</strong><span class="hp-small" style="display:block;margin-top:2px">Your Sentence Pocket, HSK &amp; STEM</span></div>${icon('arrow-up-right')}</button>
    <button type="button" class="hp-card-btn" data-action="nav-soup"><div><strong style="font-size:14px">Word Soup · HSK 1–5</strong><span class="hp-small" style="display:block;margin-top:2px">${daily.results.length?`Today: ${wins}W · ${losses}L`:'Build sentences from 5–6 words'}</span></div>${icon('arrow-up-right')}</button>
    <button type="button" class="hp-card-btn" data-action="nav-match"><div><strong style="font-size:14px">Pair Match</strong><span class="hp-small" style="display:block;margin-top:2px">Flip &amp; pair Characters with Pinyin</span></div>${icon('arrow-up-right')}</button>
    <button type="button" class="hp-card-btn" data-action="quiz-open"><div><strong style="font-size:14px">Listening Quiz</strong><span class="hp-small" style="display:block;margin-top:2px">Hear changing sentences &amp; pick meaning</span></div>${icon('arrow-up-right')}</button>
   </div>`;
 }

 // --- TACTILE FLASHCARD STUDY ---
 function study(){
  const d=deck(),q=ensureQueue(),w=byId.get(q[0]);if(!w){state.study=false;return pocket();}
  const dict=state.mode==='dictation',s=stats(d),original=sourceWord(w),saved=state.saved.includes(original.id);
  const totalInDeck=Math.max(1,practiceIds(d).length),pct=Math.min(100,Math.max(5,Math.round(s.seen/totalInDeck*100)));
  const measures=state.revealed&&w.source!=='character'&&ling?ling.syncMeasureWords(w.h,w.m):[];
  const displayMeaning=cleanM(w.m);
  const face=state.revealed
   ?`<span class="hp-swipe-stamp is-ok">✓ Correct</span><span class="hp-swipe-stamp is-no">↺ Revisit</span><span class="hp-hanzi" lang="zh-Hans">${esc(w.h)}</span><span class="hp-pinyin">${esc(w.p)}</span><span class="hp-meaning">${esc(displayMeaning)}</span>${w.source!=='character'?`<div data-measure-slot="${esc(w.h)}">${measurePillHtml(measures)}</div>`:''}<span class="hp-tap-label">Tap for full details</span>`
   :dict?`<span class="hp-pinyin">${esc(w.p)}</span><span class="hp-hidden-answer" aria-hidden="true">···</span><span class="hp-tap-label">Tap anywhere to reveal</span>`
   :`<span class="hp-hanzi" lang="zh-Hans">${esc(w.h)}</span><span class="hp-tap-label">Tap anywhere to reveal</span>`;
  if(state.revealed&&w.source!=='character')hydrateMeasureWords(w.h,w.m);
  return `<section class="hp-study" aria-label="${modeName()} practice"><header class="hp-study-header">${btn(icon('arrow-left'),'leave','hp-icon','aria-label="Leave practice"')}<div class="hp-study-title">${esc(d.name)}<small>${modeName()} · ${s.fresh} new · ${s.missed} to revisit</small></div>${btn(icon(saved?'bookmark-check':'bookmark')+(saved?'Saved':state.mode==='characters'?'Save word':'Save'),'save-current','hp-save',saved?'disabled':'')}</header><div class="hp-study-progress"><div class="hp-meter"><span style="width:${pct}%"></span></div></div><div class="hp-study-body"><span class="hp-prompt-type">${state.revealed?'The answer':dict?'Listen & recall the characters':state.mode==='characters'?'Recognise this character':'Recognise the characters'}</span><button class="hp-reveal ${state.revealed?'hp-answer':''}" data-action="reveal" aria-label="${state.revealed?esc(w.h+', '+w.p+', '+displayMeaning):dict?esc(w.p+'. Reveal the characters'):'Reveal pinyin and meaning'}">${face}</button>${dict||state.revealed?`<div class="hp-audio">${btn(icon('volume-2')+'Listen','listen','hp-text')}${btn('Slow','slow','hp-text')}${dict&&!state.revealed?btn(state.hint?'Hide hint':'Meaning hint','hint','hp-text'):''}</div>`:''}${state.hint&&!state.revealed?`<p class="hp-small">${esc(displayMeaning)}</p>`:''}${audioStatus?`<p class="hp-audio-status" role="status">${esc(audioStatus)}</p>`:''}${state.revealed&&w.zh?`<div class="hp-example"><span lang="zh-Hans">${esc(w.zh)}</span><p>${esc(w.en)}</p></div>`:''}${state.revealed?'<div class="hp-study-tools">'+btn(icon('pen-line')+'Strokes','strokes-current','hp-text')+btn(state.mode==='characters'?'Add source word to a collection':'Add to a collection','organize-current','hp-text')+'</div>':''}</div><footer class="hp-study-footer"><p class="hp-study-hint">${state.revealed?'Swipe left if correct · right to revisit':'Recall first. Reveal when you’re ready.'}</p><div class="hp-answer-actions">${btn(icon('arrow-left')+'Correct','correct','hp-correct',state.revealed?'':'disabled')}${btn(icon('undo-2')+'Undo','undo','hp-undo',state.history.length?'':'disabled')}${btn('Incorrect'+icon('arrow-right'),'incorrect','hp-incorrect',state.revealed?'':'disabled')}</div></footer></section>`;
 }

 function wordSource(w){if(w.officialRefs){const refs=w.officialRefs.map(r=>`${stages.find(v=>v[0]===r.stage)[1]} #${r.printedRow}`).join(' · '),url=csca.sources.find(s=>s.key===w.track).url,fields=w.subjects?.map(id=>csca.subjects.find(s=>s.id===id).name).join(' · ');return `<p class="hp-small">Official CSCA ${w.track==='stem'?'STEM':'foundation'} list · ${esc(refs)}${fields?'<br>Study fields: '+esc(fields):''}<br>English: ${esc(w.meaningSource)} · <a href="${esc(url)}" target="_blank" rel="noreferrer">Source PDF</a></p>`;}return w.legacy?'<p class="hp-small">Kept from your earlier saves. Outside the official CSCA vocabulary decks.</p>':'';}
 function checkboxes(ids=[]){return state.groups.length?state.groups.map(g=>`<label class="hp-check"><input type="checkbox" name="groups" value="${esc(g.id)}" ${ids.includes(g.id)?'checked':''}><span>${esc(g.name)}</span></label>`).join(''):'<p class="hp-small">Create a collection to organise your words.</p>';}
 function sgroupCheckboxes(ids=[]){return state.sentenceGroups.length?state.sentenceGroups.map(g=>`<label class="hp-check"><input type="checkbox" name="sgroups" value="${esc(g.id)}" ${ids.includes(g.id)?'checked':''}><span>${esc(g.name)}</span></label>`).join(''):'<p class="hp-small">No sentence collections yet.</p>';}

 // --- UNIFIED ADD WORDS (SINGLE WORD + APPROACH A PER-WORD COLLECTION TAGGING) ---
 function resetAddPanel(){
  addInputText='';bulkCandidates=[];bulkSelected=new Set();bulkGroups=state.activeGroup?[state.activeGroup]:[];
  bulkOverrides={};bulkExpanded=null;bulkShowFiltered=false;bulkAlsoSentence=false;bulkSentenceEn='';
  bulkSeq++;bulkLoading=false;returnToAddAfterGroup=false;
 }
 function isMultiInput(text){
  const t=String(text??'').trim();
  if(!t)return false;
  if(byHanzi.has(t))return false;
  if(/[\s,，、。！？；：.!?;:\n\r]/.test(t))return true;
  const hanCount=[...t].filter(c=>/\p{Script=Han}/u.test(c)).length;
  return hanCount>4;
 }
 function looksLikeSentence(text){
  const t=String(text??'').trim();
  if(!isMultiInput(t))return false;
  const hanCount=[...t].filter(c=>/\p{Script=Han}/u.test(c)).length;
  if(hanCount<5)return false;
  const isWordList=/^[\p{Script=Han}\s,，、;；]+$/u.test(t)&&/[\s,，、;；]/.test(t)&&!/[。！？.!?]/.test(t);
  return !isWordList;
 }
 function matchHintHtml(raw){
  const t=String(raw??'').trim();if(!t)return '';
  const savedCard=findSavedByHanzi(t);
  if(savedCard)return `<div class="hp-match-hint">Already in My Pocket (${esc(savedCard.p)}) — saving updates its collections without duplicating.</div>`;
  const m=byHanzi.get(t);
  if(!m)return '';
  return `<div class="hp-match-hint">Matches existing ${esc(sourceName(m))} card (${esc(m.p)}) — saving links this card without duplicating.</div>`;
 }
 function savedGroupIds(savedCard){
  return savedCard?(state.memberships[savedCard.id]??[]).filter(id=>state.groups.some(g=>g.id===id)):[];
 }
 function effectiveBulkGroups(hanzi){
  if(Object.prototype.hasOwnProperty.call(bulkOverrides,hanzi)){
   return bulkOverrides[hanzi].filter(id=>state.groups.some(g=>g.id===id));
  }
  const savedCard=findSavedByHanzi(hanzi);
  if(savedCard)return savedGroupIds(savedCard);
  return bulkGroups.filter(id=>state.groups.some(g=>g.id===id));
 }
 function colSummaryLabel(ids,emptyLabel='Pocket only'){
  const names=ids.map(id=>state.groups.find(g=>g.id===id)?.name).filter(Boolean);
  if(!names.length)return emptyLabel;
  return names.length===1?names[0]:`${names[0]} +${names.length-1}`;
 }
 function renderAddBody(){
  if(!isMultiInput(addInputText)){
   const matched=addInputText.trim()?byHanzi.get(addInputText.trim()):null;
   return `<div data-match-hint>${matchHintHtml(addInputText)}</div>
    ${config.lookup?btn('Find in offline dictionary','dictionary-lookup','hp-text')+'<div data-dictionary-results></div>':''}
    <label class="hp-field">Pinyin<input name="pinyin" required maxlength="300" value="${esc(matched?.p??'')}"></label>
    <label class="hp-field">Meaning<textarea name="meaning" required maxlength="2000" rows="3">${esc(matched?cleanM(matched.m):'')}</textarea></label>
    <fieldset><legend>Collections</legend>${checkboxes(bulkGroups)}</fieldset>
    ${btn(icon('plus')+'New collection','new-group','hp-text')}
    <p data-form-error role="alert"></p>
    <button type="submit" class="hp-primary">Save word</button>`;
  }
  const visible=bulkShowFiltered?bulkCandidates:bulkCandidates.filter(c=>!c.filtered);
  const hidden=bulkCandidates.filter(c=>c.filtered);
  const selCount=[...bulkSelected].filter(h=>bulkCandidates.some(c=>c.h===h)).length;
  const showSentOpt=looksLikeSentence(addInputText);
  const wantSent=showSentOpt&&bulkAlsoSentence;
  const canSubmit=selCount>0||wantSent;
  const submitLabel=selCount>0&&wantSent?`Save ${selCount} ${selCount===1?'word':'words'} + sentence`
   :selCount>0?`Save ${selCount} ${selCount===1?'word':'words'}`
   :wantSent?'Save sentence only'
   :'Select words to save';
  const rowsHtml=visible.map(c=>{
   const idx=bulkCandidates.indexOf(c),checked=bulkSelected.has(c.h);
   const savedCard=findSavedByHanzi(c.h),already=Boolean(savedCard);
   const hasOvr=Object.prototype.hasOwnProperty.call(bulkOverrides,c.h);
   const effIds=effectiveBulkGroups(c.h);
   const savedDisplayIds=already&&!hasOvr&&checked&&!effIds.length&&bulkGroups.length?bulkGroups.filter(id=>state.groups.some(g=>g.id===id)):effIds;
   const expanded=(checked||already)&&bulkExpanded===c.h&&state.groups.length>0;
   let rightHtml='';
   if(state.groups.length&&(checked||already)){
    const pillText=already&&!hasOvr&&!checked
     ?`✓ ${colSummaryLabel(effIds,'Pocket')} ▾`
     :`${colSummaryLabel(savedDisplayIds,'Pocket only')} ▾`;
    const pillCls=hasOvr?'is-override':already&&!checked?'is-saved':'';
    rightHtml=`<button type="button" class="hp-bulk-col-pill ${pillCls}" data-action="bulk-expand-${idx}" aria-expanded="${expanded}" title="View or edit collections for ${esc(c.h)}">${esc(pillText)}</button>`;
   }else if(already){
    rightHtml='<span class="hp-bulk-badge is-saved">✓ Pocket</span>';
   }else{
    rightHtml=`<span class="hp-bulk-badge">${esc(c.badge)}</span>`;
   }
   const trayHtml=expanded?`<div class="hp-bulk-tray">
     <span class="hp-bulk-tray-lbl">${already?'Collections for':'For'} <span lang="zh-Hans">${esc(c.h)}</span>:</span>
     ${state.groups.map(g=>{
      const on=effIds.includes(g.id);
      return `<button type="button" class="hp-bulk-chip ${on?'is-jade':''}" data-action="bulk-ovr-${idx}:${esc(g.id)}" aria-pressed="${on}">${on?'✓ ':''}${esc(g.name)}</button>`;
     }).join('')}
     ${hasOvr?`<button type="button" class="hp-text" style="min-height:28px;font-size:11px;margin-left:auto" data-action="bulk-ovr-reset-${idx}">${already?'Reset':'Use default'}</button>`:''}
    </div>`:'';
   return `<div class="hp-bulk-card ${checked?'is-checked':''}">
    <div class="hp-bulk-top">
     <button type="button" class="hp-bulk-main" data-action="bulk-toggle-${idx}" aria-pressed="${checked}">
      <span class="hp-bulk-box" aria-hidden="true">${checked?'✓':''}</span>
      <span class="hp-bulk-info">
       <span class="hp-bulk-head"><span class="hp-bulk-zh" lang="zh-Hans">${esc(c.h)}</span>${c.p?`<span class="hp-bulk-py">${esc(c.p)}</span>`:''}</span>
       ${c.m?`<span class="hp-bulk-m">${esc(c.m)}</span>`:''}
      </span>
     </button>
     ${rightHtml}
    </div>
    ${trayHtml}
   </div>`;
  }).join('');
  return `<div class="hp-row" style="margin:2px 0 6px">
    <span class="hp-eyebrow">Words found (${selCount} selected)</span>
    <div style="display:flex;gap:10px">${btn('All new','bulk-select-all','hp-text','style="min-height:30px"')}${btn('None','bulk-select-none','hp-text','style="min-height:30px"')}</div>
   </div>
   ${bulkLoading&&!bulkCandidates.length?'<p class="hp-small" role="status">Finding Chinese words…</p>':''}
   ${!bulkLoading&&!bulkCandidates.length?'<p class="hp-small">No Chinese words detected yet. Paste Chinese text or a word list above.</p>':''}
   ${hidden.length?`<button type="button" class="hp-bulk-filter-btn" data-action="bulk-toggle-filtered"><span>${bulkShowFiltered?'Hide':'Show'} ${hidden.length} basic ${hidden.length===1?'word / number':'words & numbers'} (${esc(hidden.slice(0,5).map(c=>c.h).join(' · '))}${hidden.length>5?'…':''})</span><strong>${bulkShowFiltered?'Hide':'Show'}</strong></button>`:''}
   ${visible.length?`<div class="hp-bulk-list">${rowsHtml}</div>`:''}
   <div style="margin:12px 0 6px">
    <div class="hp-row" style="margin-bottom:4px">
     <span class="hp-eyebrow">Default collection${state.groups.length?' · tap any word pill to override':''}</span>
     ${btn(icon('plus')+'New','new-group','hp-text','style="min-height:30px"')}
    </div>
    ${state.groups.length?`<div class="hp-bulk-chips">${state.groups.map(g=>{
     const on=bulkGroups.includes(g.id);
     return `<button type="button" class="hp-bulk-chip ${on?'is-on':''}" data-action="bulk-defcol-${esc(g.id)}" aria-pressed="${on}">${on?'✓ ':''}${esc(g.name)}</button>`;
    }).join('')}</div>`:'<p class="hp-small">No collections yet — words will save to My Pocket, or tap + New above.</p>'}
   </div>
   ${showSentOpt?`<div class="hp-bulk-sent-box">
    <label class="hp-check" style="min-height:32px"><input type="checkbox" data-bulk-also-sent ${bulkAlsoSentence?'checked':''}><span>Also save this sentence to Sentence Pocket</span></label>
    ${bulkAlsoSentence?`<div style="margin-top:8px"><label class="hp-field" style="margin-bottom:8px">English meaning (optional)<input name="sentenceEn" maxlength="240" value="${esc(bulkSentenceEn)}" placeholder="Type English or tap Translate online"></label>${isOnline()&&activeAiUrl()?btn(translating?'Translating…':'Translate online','bulk-translate-sent','hp-secondary',translating?'disabled':''):'<p class="hp-small">Offline — enter English manually if you like.</p>'}</div>`:''}
   </div>`:''}
   <p data-form-error role="alert"></p>
   <button type="submit" class="hp-primary" ${canSubmit?'':'disabled'}>${submitLabel}</button>`;
 }
 function refreshAddBody(){
  const body=app.querySelector('[data-add-body]');if(!body)return;
  body.innerHTML=renderAddBody();
  window.lucide?.createIcons({attrs:{width:18,height:18}});
 }
 async function analyzeBulkInput(rawText){
  const seq=++bulkSeq,wasMulti=isMultiInput(addInputText);
  addInputText=String(rawText??'');
  const nowMulti=isMultiInput(addInputText);
  if(!nowMulti){
   bulkCandidates=[];bulkSelected.clear();bulkOverrides={};bulkExpanded=null;bulkLoading=false;
   if(wasMulti){refreshAddBody();return;}
   const hint=app.querySelector('[data-match-hint]');if(hint)hint.innerHTML=matchHintHtml(addInputText);
   const matched=addInputText.trim()?byHanzi.get(addInputText.trim()):null;
   const form=app.querySelector('form[data-form="word"]');
   if(matched&&form){
    if(form.elements.pinyin&&!form.elements.pinyin.value.trim())form.elements.pinyin.value=matched.p;
    if(form.elements.meaning&&!form.elements.meaning.value.trim())form.elements.meaning.value=cleanM(matched.m);
   }
   return;
  }
  if(!wasMulti){bulkOverrides={};bulkExpanded=null;}
  bulkLoading=true;refreshAddBody();
  const candidates=ling?await ling.extractImportCandidates(addInputText,byHanzi,config.lookup):[];
  if(seq!==bulkSeq||modal!=='new-word')return;
  bulkCandidates=candidates;bulkLoading=false;
  bulkSelected=new Set(candidates.filter(c=>!c.filtered&&!findSavedByHanzi(c.h)).map(c=>c.h));
  refreshAddBody();
 }

 function dialog(){
  if(!modal)return '';let title='',content='';
  if(modal==='settings'){
   // Clean Settings — no technical Cloudflare Worker URL clutter!
   title='Settings';
   content=`<p class="hp-small">Hanzi Pocket ${esc(config.version??'3.5.3')} · Refined Editorial</p>
    <h3 style="margin:18px 0 8px">Appearance</h3>
    <div class="hp-switch" style="margin:6px 0 14px">${[['light','Light'],['dark','Dark'],['system','System']].map(([t,lbl])=>btn(lbl,'set-theme-'+t,'',`aria-pressed="${state.theme===t}"`)).join('')}</div>
    <h3 style="margin:20px 0 8px">Offline &amp; updates</h3>
    <p class="hp-small" role="status">${config.offlineReady?'Ready for offline use':esc(config.offlineError||'Preparing this update for offline use… Keep the app open while connected.')}</p>
    ${config.needsUpdate?btn('Install available update','install-update','hp-primary','style="margin-top:12px"'):''}
    <h3 style="margin:22px 0 8px">Your backups</h3>
    <p class="hp-small">Words, sentences and progress stay on this device. Download a backup to keep a copy.</p>
    ${btn('Download full backup','backup','hp-primary','style="margin:12px 0"')}${btn('Export words as CSV','export-csv','hp-secondary')}
    <label class="hp-field" style="margin-top:16px">Restore a JSON backup<input type="file" accept="application/json,.json" data-restore-backup></label>
    <label class="hp-field">Add words from CSV<input type="file" accept="text/csv,.csv" data-import-csv></label>
    <p class="hp-small">JSON restores a complete Pocket; CSV adds words to your current Pocket. Previous records are kept as a recovery copy.</p>`;
  }else if(modal==='pocket-picker'){
   title='My Pocket & Collections';
   const countBy=src=>state.saved.filter(id=>src==='all'||byId.get(id).source===src).length;
   content=`<span class="hp-eyebrow">Filter by Source</span>
    <div style="margin:8px 0 14px">
     ${[['all','All Saved','Every word in your Pocket'],['hsk','HSK Words','General Chinese vocabulary'],['stem','STEM Words','CSCA science & foundation'],['personal','Personal Words','Words you added yourself']].map(([src,lbl,sub])=>`<button type="button" class="hp-sheet-option" data-action="pick-pfilter-${src}" aria-pressed="${!state.activeGroup&&state.pocketFilter===src}"><span><strong>${lbl}</strong><small>${sub}</small></span><span>${countBy(src)}</span></button>`).join('')}
    </div>
    <div class="hp-row" style="margin-bottom:8px"><span class="hp-eyebrow">Your Collections</span>${btn(icon('plus')+'New collection','new-group','hp-text','style="min-height:32px"')}</div>
    ${state.groups.length?state.groups.map(g=>{const cnt=state.saved.filter(id=>(state.memberships[id]??[]).includes(g.id)).length;return `<div style="display:flex;gap:6px;margin-bottom:8px"><button type="button" class="hp-sheet-option" style="margin:0;flex:1" data-action="group-${esc(g.id)}" aria-pressed="${state.activeGroup===g.id}"><span><strong>${esc(g.name)}</strong><small>Personal collection</small></span><span>${cnt}</span></button>${btn(icon('pencil'),'edit-group-'+g.id,'hp-icon','aria-label="Edit '+esc(g.name)+'"')}</div>`;}).join(''):'<p class="hp-small">No collections yet. Create one to group words by class, topic, or exam.</p>'}`;
  }else if(modal==='detail'){
   const w=byId.get(detailId);if(!w)return '';const original=sourceWord(w),id=original.id,isCharacter=w.source==='character';
   const measures=!isCharacter&&ling?ling.syncMeasureWords(w.h,w.m):[];
   if(!isCharacter)hydrateMeasureWords(w.h,w.m);
   title=isCharacter?'Character':sourceName(w)+' word';
   content=`<div class="hp-word-detail"><span class="hp-detail-hanzi" lang="zh-Hans">${esc(w.h)}</span><p class="hp-pinyin">${esc(w.p)}</p><p>${esc(cleanM(w.m))}</p>${!isCharacter?`<div data-measure-slot="${esc(w.h)}">${measurePillHtml(measures)}</div>`:''}${isCharacter?`<p class="hp-small">Source word from this category<br><span lang="zh-Hans">${esc(original.h)}</span> · ${esc(original.p)}<br>${esc(cleanM(original.m))}</p>`:''}${wordSource(original)}${state.saved.includes(id)?btn('Edit this word','edit-word-'+id,'hp-text')+btn('Remove from My Pocket','unsave-'+id,'hp-text hp-danger'):''}${btn(icon('pen-line')+'Strokes','strokes-'+w.id,'hp-secondary')}${btn(icon(state.saved.includes(id)?'bookmark-check':'bookmark')+(state.saved.includes(id)?'Saved in My Pocket':isCharacter?'Save source word to My Pocket':'Save to My Pocket'),'save-'+id,'hp-primary',state.saved.includes(id)?'disabled':'')}</div><form data-form="assign"><fieldset><legend>${isCharacter?'Source word collections':'Your collections'}</legend>${checkboxes(state.memberships[id]??[])}</fieldset>${btn(icon('plus')+'New collection','new-group','hp-text')}<p data-form-error role="alert"></p><button type="submit" class="hp-secondary">Save word and collections</button></form>`;
  }else if(modal==='organize'){
   title='Organize '+pendingIds.length+' words';content=`<form data-form="assign"><fieldset><legend>Add to collections</legend>${checkboxes(state.activeGroup?[state.activeGroup]:[])}</fieldset>${btn(icon('plus')+'New collection','new-group','hp-text')}<p data-form-error role="alert"></p><button type="submit" class="hp-primary" ${state.groups.length?'':'disabled'}>Save to selected collections</button></form>`;
  }else if(modal==='new-group'||modal==='edit-group'){
   const g=state.groups.find(g=>g.id===editingGroup);title=g?'Edit collection':'Create collection';content=`<form data-form="group"><label class="hp-field">Collection name<input name="name" required maxlength="80" value="${esc(g?.name??'')}" placeholder="e.g. Physics class"></label><p data-form-error role="alert"></p><button type="submit" class="hp-primary">${g?'Save name':'Create collection'}</button>${g?btn('Delete collection','delete-group','hp-text hp-danger'):''}</form>`;
  }else if(modal==='new-word'){
   const edit=byId.get(editingWord);title=edit?'Edit word':'Add to My Pocket';
   if(edit){
    content=`<form data-form="word"><label class="hp-field">Chinese characters<input name="hanzi" lang="zh-Hans" required maxlength="100" value="${esc(edit.h)}">${config.lookup?btn('Find in offline dictionary','dictionary-lookup','hp-text')+'<div data-dictionary-results></div>':''}</label><label class="hp-field">Pinyin<input name="pinyin" required maxlength="300" value="${esc(edit.p)}"></label><label class="hp-field">Meaning<textarea name="meaning" required maxlength="2000" rows="3">${esc(edit.m)}</textarea></label><fieldset><legend>Collections</legend>${checkboxes(state.memberships[edit.id]??[])}</fieldset><p data-form-error role="alert"></p><button type="submit" class="hp-primary">Save word</button></form>`;
   }else{
    content=`<form data-form="word">
     <label class="hp-field">Chinese word, word list, or sentence<textarea name="hanzi" lang="zh-Hans" rows="2" maxlength="600" placeholder="Type 1 word (e.g. 烧杯) or paste a sentence / copied photo text…">${esc(addInputText)}</textarea></label>
     <div data-add-body>${renderAddBody()}</div>
    </form>`;
   }
  }else if(modal==='sentence-decks'){
   title='Choose Sentence Deck';
   content=`<div class="hp-row" style="margin-bottom:8px"><span class="hp-eyebrow">Your Sentence Pocket</span>${btn(icon('plus')+'New collection','new-sgroup','hp-text','style="min-height:32px"')}</div>
    <button type="button" class="hp-sheet-option" data-action="pick-sdeck-my-all" aria-pressed="${state.sentenceDeck==='my-all'}"><span><strong>All My Sentences</strong><small>Every sentence you saved</small></span><span>${state.sentences.length}</span></button>
    ${state.sentenceGroups.map(g=>{const cnt=state.sentences.filter(s=>(s.groupIds||[]).includes(g.id)).length;return `<button type="button" class="hp-sheet-option" data-action="pick-sdeck-sgroup:${esc(g.id)}" aria-pressed="${state.sentenceDeck==='sgroup:'+g.id}"><span><strong>${esc(g.name)}</strong><small>Sentence collection</small></span><span>${cnt}</span></button>`;}).join('')}
    <div style="margin:14px 0 8px"><span class="hp-eyebrow">Auto-Generated Practice</span></div>
    <button type="button" class="hp-sheet-option" data-action="pick-sdeck-auto-hsk" aria-pressed="${state.sentenceDeck==='auto-hsk'}"><span><strong>HSK Everyday</strong><small>Unlimited everyday Chinese sentences</small></span><span>∞</span></button>
    <button type="button" class="hp-sheet-option" data-action="pick-sdeck-auto-stem" aria-pressed="${state.sentenceDeck==='auto-stem'}"><span><strong>STEM &amp; CSCA</strong><small>Unlimited science &amp; math sentences</small></span><span>∞</span></button>
    <button type="button" class="hp-sheet-option" data-action="pick-sdeck-auto-mix" aria-pressed="${state.sentenceDeck==='auto-mix'}"><span><strong>Mix Everything</strong><small>My Sentences + HSK + STEM</small></span><span>∞</span></button>`;
  }else if(modal==='new-sgroup'){
   title='New Sentence Collection';
   content=`<form data-form="sgroup"><label class="hp-field">Collection name<input name="name" required maxlength="80" placeholder="e.g. Everyday conversation, Lab notes"></label><p data-form-error role="alert"></p><button type="submit" class="hp-primary">Create sentence collection</button></form>`;
  }else if(modal==='add-sentence'){
   const edit=state.sentences.find(s=>s.id===editingSentence);
   title=edit?'Edit sentence':'Add to Sentence Pocket';
   content=`<form data-form="sentence">
    <label class="hp-field">English<textarea name="en" rows="2" maxlength="240" placeholder="Type English (or leave blank to translate from Chinese)">${esc(edit?.en??'')}</textarea></label>
    <div style="display:flex;gap:8px;margin-bottom:14px">
     ${btn(translating?'Translating…':isOnline()&&activeAiUrl()?'Translate online':'Offline · manual entry','sentence-translate','hp-secondary',translating||!isOnline()||!activeAiUrl()?'disabled':'')}
    </div>
    <label class="hp-field">Chinese (always editable before saving)<textarea name="zh" lang="zh-Hans" rows="2" maxlength="240" placeholder="Type or translate Simplified Chinese">${esc(edit?.zh??'')}</textarea></label>
    <label class="hp-field">Pinyin (auto-filled offline if left blank)<input name="pinyin" maxlength="400" value="${esc(edit?.pinyin??'')}" placeholder="Auto-generated from Chinese characters"></label>
    ${state.sentenceGroups.length?`<fieldset><legend>Sentence Collections</legend>${sgroupCheckboxes(edit?.groupIds??(state.sentenceDeck.startsWith('sgroup:')?[state.sentenceDeck.slice(7)]:[]))}</fieldset>`:''}
    <p data-form-error role="alert"></p>
    <button type="submit" class="hp-primary">${edit?'Save changes':'Save to Sentence Pocket'}</button>
   </form>`;
  }else if(modal==='soup-setup'){
   title='Word Soup Settings';
   content=`<span class="hp-eyebrow">Grammar Level (HSK 1–5)</span>
    <p class="hp-small" style="margin:4px 0 8px">Controls which connectors &amp; structures the app can mix in automatically.</p>
    <div class="hp-hsk-row">${[1,2,3,4,5].map(lv=>`<button type="button" data-action="soup-hsk-${lv}" aria-pressed="${state.soupHsk===lv}">HSK ${lv}</button>`).join('')}</div>
    <span class="hp-eyebrow">Difficulty (1 to 3)</span>
    <div style="margin:8px 0 14px">
     ${[[1,'Level 1 · Warm-up','Pool of 5 related words — use at least 2 to win'],[2,'Level 2 · Mixed','Pool of 5 mixed words — use at least 3 to win'],[3,'Level 3 · Wild Soup','Pool of 6 unrelated words — use at least 4 to win']].map(([d,t,sub])=>`<button type="button" class="hp-sheet-option" data-action="soup-diff-${d}" aria-pressed="${state.soupDiff===d}"><span><strong>${t}</strong><small>${sub}</small></span><span>${d}/3</span></button>`).join('')}
    </div>
    <span class="hp-eyebrow">Pull Words From</span>
    <div class="hp-group-chips" style="margin-top:8px">
     ${btn('My Pocket ('+state.saved.length+')','soup-src-pocket','hp-chip',state.soupSource==='pocket'?'aria-pressed="true"':'')}
     ${state.groups.map(g=>btn(esc(g.name),'soup-src-group:'+g.id,'hp-chip',state.soupSource==='group:'+g.id?'aria-pressed="true"':'')).join('')}
     ${btn('HSK 1–'+state.soupHsk,'soup-src-hsk','hp-chip',state.soupSource==='hsk'?'aria-pressed="true"':'')}
    </div>`;
  }else if(modal==='match-setup'){
   title='Pair Match Settings';
   content=`<span class="hp-eyebrow">Board Size</span>
    <div class="hp-switch" style="margin:8px 0 16px">${[[6,'6 pairs (12 cards)'],[8,'8 pairs (16 cards)']].map(([n,lbl])=>btn(lbl,'match-size-'+n,'',`aria-pressed="${state.matchPairs===n}"`)).join('')}</div>
    <span class="hp-eyebrow">Choose Word Source</span>
    <div style="margin-top:8px">
     <button type="button" class="hp-sheet-option" data-action="match-src-pocket" aria-pressed="${state.matchSource==='pocket'}"><span><strong>My Pocket</strong><small>${state.saved.length} saved words</small></span></button>
     ${state.groups.map(g=>`<button type="button" class="hp-sheet-option" data-action="match-src-group:${esc(g.id)}" aria-pressed="${state.matchSource==='group:'+g.id}"><span><strong>${esc(g.name)}</strong><small>Personal collection</small></span></button>`).join('')}
     ${[1,2,3,4,5].map(lv=>`<button type="button" class="hp-sheet-option" data-action="match-src-hsk-${lv}" aria-pressed="${state.matchSource==='hsk-'+lv}"><span><strong>HSK ${lv}</strong><small>General Chinese</small></span></button>`).join('')}
     <button type="button" class="hp-sheet-option" data-action="match-src-stem" aria-pressed="${state.matchSource==='stem'}"><span><strong>STEM Chinese</strong><small>CSCA science vocabulary</small></span></button>
    </div>`;
  }
  return `<dialog class="hp-modal" aria-label="${esc(title)}"><div class="hp-sheet-grabber" aria-hidden="true"></div><div class="hp-row hp-modal-heading"><h2>${esc(title)}</h2>${btn(icon('x'),'close-modal','hp-icon','aria-label="Close dialog"')}</div>${content}</dialog>`;
 }

 function masthead(){
  const online=isOnline(),waiting=state.soupPool.length;
  return `<header class="hp-masthead">
   <button type="button" class="hp-menu-trigger" data-action="menu-open" aria-label="Open practice modes menu">${icon('menu')}<span>${esc(activeModeLabel())}</span></button>
   <div class="hp-masthead-right">
    ${!online?'<span class="hp-status-pill is-offline">Offline</span>':''}
    ${waiting?`<button type="button" class="hp-status-pill is-waiting" data-action="nav-soup">${waiting} waiting</button>`:''}
    ${online&&!waiting?'<span class="hp-brand">HANZI POCKET</span>':''}
    ${btn(icon('settings-2'),'settings','hp-icon','aria-label="Settings"')}
   </div>
  </header>`;
 }

 function render(){
  if(saving||!app?.isConnected)return;
  applyTheme();
  cancelDrag();
  if(state.study){
   app.innerHTML=study();
  }else{
   const body=state.deck&&['hsk','stem'].includes(state.panel)?selectedDeck()
    :state.panel==='stem'?stemHome()
    :state.panel==='hsk'?hskHome()
    :state.panel==='pocket'?pocket()
    :state.panel==='quiz'?listeningQuiz()
    :state.panel==='sentences'?sentencesPanel()
    :state.panel==='soup'?soupPanel()
    :state.panel==='match'?matchPanel()
    :review();
   app.innerHTML=`${masthead()}<main class="hp-main">${body}</main>${nav()}<footer class="hp-credits">HSK 1–5 · STEM &amp; CSCA<br><a href="./DATA-ATTRIBUTION.txt">Data credits</a> · <a href="./HSK-LICENSE.txt">HSK license</a> · <a href="./CSCA-SOURCES.txt">CSCA sources</a></footer>${sideDrawer()}`;
  }
  document.documentElement.classList.toggle('hp-study-active',state.study);
  if(message)app.insertAdjacentHTML('beforeend',`<div class="hp-toaster" role="status">${esc(message)}</div>`);
  if(modal)app.insertAdjacentHTML('beforeend',dialog());
  app.querySelector('dialog')?.showModal();
  syncUpdateNotice();
  window.lucide?.createIcons({attrs:{width:18,height:18}});
 }

 function finish(){void persist().catch(error=>{message=error.message+' Export a backup before closing.';render();});render();}
 function stopAudio(){voiceRequest++;try{speechSynthesis.cancel();}catch{}}
 function speak(slow=false){const w=byId.get(ensureQueue()[0]);if(w)return speakText(w.h,()=>state.study&&ensureQueue()[0]===w.id,slow);}
 async function speakText(text,isCurrent,slow=false){
  stopAudio();const request=voiceRequest;
  if(!('speechSynthesis'in window)){audioStatus='Speech is unavailable in this browser.';render();return;}
  let voices=speechSynthesis.getVoices();if(!voices.length)voices=await new Promise(resolve=>{const done=()=>{clearTimeout(timer);speechSynthesis.removeEventListener('voiceschanged',done);resolve(speechSynthesis.getVoices());};const timer=setTimeout(done,1200);speechSynthesis.addEventListener('voiceschanged',done);});
  if(request!==voiceRequest||!isCurrent())return;
  const voice=voices.find(v=>/^zh[-_]CN/i.test(v.lang)&&v.localService)??voices.find(v=>(/^zh[-_](TW|SG)/i.test(v.lang)||/^cmn/.test(v.lang))&&v.localService);
  if(!voice){audioStatus='Download a Mandarin voice in iPhone accessibility voice settings, then tap Play or Listen again.';render();return;}
  const u=new SpeechSynthesisUtterance(text);u.voice=voice;u.lang=voice.lang;u.rate=slow?.55:.85;u.onerror=()=>{if(request===voiceRequest&&isCurrent()){audioStatus='Audio could not play. Tap Play or Listen to try again.';render();}};const hadStatus=Boolean(audioStatus);audioStatus='';if(hadStatus)render();speechSynthesis.speak(u);
 }
 async function start(){
  const d=deck();if(!d?.ids.length){message='Add words to this collection first.';render();return;}if(!practiceIds(d).length){message='There are no Chinese characters in this category.';render();return;}
  const request=++practiceRequest;
  if(state.mode==='characters'){preparing=true;render();try{await prepareCharacters();}catch(error){if(request===practiceRequest){preparing=false;message=error.message;render();}return;}if(request!==practiceRequest)return;preparing=false;}
  stopAudio();state.study=true;state.revealed=false;state.hint=false;state.history=[];audioStatus='';if(d.level)state.lastHskLevel=d.level;ensureQueue();finish();if(state.mode==='dictation')void speak();
 }
 function ensureSaved(id,value=state){if(byId.has(id)&&!value.saved.includes(id))value.saved.push(id);}
 async function save(id){id=sourceWord(byId.get(id))?.id;if(!id)return;const next=structuredClone(state);ensureSaved(id,next);const form=modal==='detail'?app.querySelector('form[data-form="assign"]'):null;if(form)next.memberships[id]=selectedGroups(form);await commit(next,()=>{const names=(next.memberships[id]??[]).map(g=>next.groups.find(v=>v.id===g)?.name).filter(Boolean);message=names.length?'Saved to My Pocket and '+names.join(', ')+'.':'Saved to My Pocket · '+sourceName(byId.get(id));});}
 function answer(correct){
  if(saving||updating||!state.study||!state.revealed)return;const q=ensureQueue(),id=q[0],key=keyFor(id),k=queueKey();
  state.history.push({id,key,old:state.progress[key]??null,queue:[...q],queueKey:k,deck:state.deck,panel:state.panel,activeGroup:state.activeGroup,pocketFilter:state.pocketFilter});if(state.history.length>8)state.history.shift();
  state.progress[key]={correct,attempts:(state.progress[key]?.attempts??0)+1};q.shift();
  if(!q.length&&state.deck==='pocket'){state.panel='hsk';state.deck='hsk-'+state.lastHskLevel;state.activeGroup=null;message='My Pocket reviewed. Continuing in HSK '+state.lastHskLevel+'.';ensureQueue();}
  else if(!q.length)state.queues[k]=round(deck(),id);
  state.revealed=false;state.hint=false;audioStatus='';stopAudio();finish();if(state.mode==='dictation')void speak();
 }
 function resetView(){query='';limit=60;selecting=false;selected.clear();}
 function openGroup(id){state.activeGroup=id==='all'?null:id;state.panel='pocket';state.pocketFilter='all';state.deck=null;state.study=false;modal=null;resetView();}

 app.addEventListener('input',e=>{
  if(e.target.matches('.hp-search input')){query=e.target.value;limit=60;app.querySelector('[data-gallery]').innerHTML=galleryContent();window.lucide?.createIcons({attrs:{width:18,height:18}});}
  else if(e.target.matches('[data-soup-input]')){soupDraft=e.target.value;}
  else if(e.target.matches('form[data-form="word"] [name="hanzi"]')&&!editingWord){void analyzeBulkInput(e.target.value);}
  else if(e.target.matches('form[data-form="word"] [name="sentenceEn"]')){bulkSentenceEn=e.target.value;}
 });
 app.addEventListener('change',event=>{
  const t=event.target;
  if(t.matches('[data-bulk-also-sent]')){bulkAlsoSentence=t.checked;refreshAddBody();return;}
  if(t.matches('form[data-form="word"] [name="groups"]')&&!editingWord){
   const form=t.closest('form');if(form)bulkGroups=selectedGroups(form);return;
  }
  if(!t.matches('[data-stem-level]'))return;
  const level=t.value;if(!['all',...stages.map(s=>s[0])].includes(level))return;
  practiceRequest++;preparing=false;state.stemLevel=level;state.history=[];resetView();finish();
 });
 app.addEventListener('cancel',e=>{e.preventDefault();if(saving||updating)return;if(modal==='new-group'&&returnToAddAfterGroup){modal='new-word';returnToAddAfterGroup=false;}else{modal=null;returnToAddAfterGroup=false;}render();},true);

 app.addEventListener('click',async event=>{
  if(saving||updating)return;
  const button=event.target.closest('[data-action]'),a=button?.dataset.action;
  if(!a){if(state.study&&!modal&&!event.target.closest('button,input,textarea,select,a,dialog')&&Date.now()>=blockedUntil){state.revealed=true;finish();}return;}
  if(button.disabled)return;
  if(a==='reveal'){if(Date.now()<blockedUntil)return;if(state.revealed){detailId=ensureQueue()[0];pendingIds=[detailId];modal='detail';render();}else{state.revealed=true;finish();}return;}
  message='';practiceRequest++;preparing=false;

  // Side Menu & Theme
  if(a==='menu-open'){drawerOpen=true;render();return;}
  if(a==='menu-close'){drawerOpen=false;render();return;}
  if(a==='cycle-theme'){state.theme=state.theme==='light'?'dark':state.theme==='dark'?'system':'light';finish();return;}
  if(a.startsWith('set-theme-')){state.theme=a.slice(10);finish();return;}
  if(a==='toggle-pocket-view'){state.pocketView=state.pocketView==='list'?'grid':'list';finish();return;}
  if(a==='open-pocket-picker'){modal='pocket-picker';render();return;}
  if(a.startsWith('pick-pfilter-')){state.pocketFilter=a.slice(13);state.activeGroup=null;modal=null;resetView();finish();return;}

  // Pair Match Game Actions
  if(a==='open-match-setup'){modal='match-setup';render();return;}
  if(a.startsWith('match-size-')){state.matchPairs=Number(a.slice(11));curBoard=null;finish();return;}
  if(a.startsWith('match-src-')){state.matchSource=a.slice(10);curBoard=null;modal=null;finish();return;}
  if(a==='match-restart'){startMatchBoard();render();return;}
  if(a==='match-speak'){if(curBoard?.lastMatched)void speakText(curBoard.lastMatched.h,()=>state.panel==='match');return;}
  if(a.startsWith('match-card-')){
   if(matchLocked||!curBoard||!matchMod)return;
   const uid=a.slice(11),res=matchMod.tapCard(curBoard,uid);
   if(res.status==='ignore')return;
   if(res.status==='miss'){
    matchLocked=true;render();
    matchTimer=setTimeout(()=>{if(curBoard){curBoard.flipped=[];curBoard.wrong=[];}matchLocked=false;render();},750);
    return;
   }
   if(res.status==='won')message='All '+curBoard.pairs.length+' pairs matched in '+curBoard.moves+' moves!';
   render();return;
  }

  // Daily Sentences Actions
  if(a==='open-sentence-decks'){modal='sentence-decks';render();return;}
  if(a==='new-sgroup'){modal='new-sgroup';render();return;}
  if(a.startsWith('pick-sdeck-')){state.sentenceDeck=a.slice(11);modal=null;sentenceView='practice';sentenceIndex=0;loadNextSentence();finish();return;}
  if(a==='sentence-view-practice'){sentenceView='practice';render();return;}
  if(a==='sentence-view-manage'){sentenceView='manage';render();return;}
  if(a==='open-add-sentence'){editingSentence=null;modal='add-sentence';render();return;}
  if(a.startsWith('edit-sentence-')){editingSentence=a.slice(14);modal='add-sentence';render();return;}
  if(a.startsWith('delete-sentence-')){
   const id=a.slice(16);if(!confirm('Delete this sentence from your Sentence Pocket?'))return;
   const next=structuredClone(state);next.sentences=next.sentences.filter(s=>s.id!==id);
   await commit(next,()=>{if(curSentence?.id===id)curSentence=null;message='Sentence deleted.';});return;
  }
  if(a==='sentence-save-current'){
   if(!curSentence)return;
   if(state.sentences.some(s=>s.zh.trim()===curSentence.zh.trim())){message='Already in your Sentence Pocket.';render();return;}
   let py=curSentence.pinyin||'';
   if(!py&&ling)py=await ling.autoPinyin(curSentence.zh,byHanzi,config.lookup);
   const next=structuredClone(state);
   next.sentences.unshift({id:'sent-'+crypto.randomUUID(),en:curSentence.en,zh:curSentence.zh,pinyin:py,groupIds:[],createdAt:Date.now()});
   await commit(next,()=>{message='Saved sentence to your Sentence Pocket!';});return;
  }
  if(a==='sentence-reveal'){await revealSentence();return;}
  if(a==='sentence-next'){loadNextSentence();finish();return;}
  if(a==='sentence-listen'||a==='sentence-slow'){if(curSentence)void speakText(curSentence.zh,()=>state.panel==='sentences',a==='sentence-slow');return;}
  if(a.startsWith('sentence-token-')){selectedTokenIdx=Number(a.slice(15));render();return;}
  if(a==='save-sentence-word'){
   const tok=selectedTokenIdx!==null?sentenceTokens[selectedTokenIdx]:null;if(!tok||tok.plain)return;
   const existing=findSavedByHanzi(tok.h)||byHanzi.get(tok.h)||(tok.wordId?byId.get(tok.wordId):null);
   const next=structuredClone(state);
   let target=existing;
   if(!target){
    target={id:'personal-'+crypto.randomUUID(),h:tok.h,p:tok.p||tok.h,m:tok.m||'Saved from Daily Sentence',zh:curSentence?.zh||'',en:curSentence?.en||'',source:'personal'};
    next.customWords.push(target);
   }
   if(!next.saved.includes(target.id))next.saved.push(target.id);
   await commit(next,()=>{if(!byId.has(target.id)){words.push(target);byId.set(target.id,target);byHanzi.set(target.h,target);}message='Saved “'+target.h+'” to My Pocket.';});return;
  }
  if(a==='sentence-translate'){
   const form=button.closest('form');if(!form)return;
   const enVal=form.elements.en.value.trim(),zhVal=form.elements.zh.value.trim();
   const inputText=enVal||zhVal;
   const errBox=form.querySelector('[data-form-error]');
   if(!inputText){if(errBox)errBox.textContent='Type an English or Chinese sentence first.';return;}
   translating=true;if(errBox)errBox.textContent='Translating…';render();
   try{
    const res=await callWorker('/translate',{text:inputText,direction:enVal?'en-to-zh':'zh-to-en'});
    translating=false;
    const liveForm=app.querySelector('form[data-form="sentence"]');
    if(liveForm){
     if(res.english)liveForm.elements.en.value=res.english;
     if(res.chinese)liveForm.elements.zh.value=res.chinese;
     if(res.pinyin)liveForm.elements.pinyin.value=res.pinyin;
     const box=liveForm.querySelector('[data-form-error]');if(box)box.textContent='';
    }
    message='Translated — edit freely before saving.';
   }catch(error){
    translating=false;
    const box=app.querySelector('[data-form-error]');if(box)box.textContent=error.message;
   }
   return;
  }

  // Word Soup v3.4 Actions
  if(a==='open-soup-setup'){modal='soup-setup';render();return;}
  if(a.startsWith('soup-hsk-')){state.soupHsk=Number(a.slice(9));curSoup=null;finish();return;}
  if(a.startsWith('soup-diff-')){state.soupDiff=Number(a.slice(10));curSoup=null;finish();return;}
  if(a.startsWith('soup-src-')){state.soupSource=a.slice(9);curSoup=null;finish();return;}
  if(a==='soup-next'){nextSoupRound();render();return;}
  if(a==='soup-toggle-ex'){soupShowEx=!soupShowEx;render();return;}
  if(a.startsWith('soup-peek-')){const k=a.slice(10);soupPeeked.has(k)?soupPeeked.delete(k):soupPeeked.add(k);render();return;}
  if(a==='soup-submit'){
   const text=soupDraft.trim();if(!text){message='Type your Chinese sentence first.';render();return;}
   if(!isOnline()||!activeAiUrl()){
    const next=structuredClone(state);
    next.soupPool.push({id:'pool-'+crypto.randomUUID(),sentence:text,round:structuredClone(curSoup),createdAt:Date.now()});
    await commit(next,()=>{soupDraft='';soupResult=null;nextSoupRound();message='Offline — saved in Waiting Pool to check when back online.';});
    return;
   }
   soupChecking=true;render();
   try{
    const res=await callWorker('/check-sentence',{sentence:text,poolWords:curSoup.poolWords,minRequired:curSoup.minRequired,rule:curSoup.rule,hskLevel:curSoup.hskLevel,difficulty:curSoup.difficulty});
    soupChecking=false;soupResult=res;
    const next=structuredClone(state);
    ensureTodaySoupRecord(next).results.push(res.won?'W':'L');
    await commit(next,()=>{});
   }catch(error){
    soupChecking=false;
    const next=structuredClone(state);
    next.soupPool.push({id:'pool-'+crypto.randomUUID(),sentence:text,round:structuredClone(curSoup),createdAt:Date.now()});
    await commit(next,()=>{message='Could not reach AI ('+error.message+'). Saved to Waiting Pool.';});
   }
   return;
  }
  if(a==='soup-check-pool'){
   if(!isOnline()||!state.soupPool.length||soupChecking)return;
   const item=state.soupPool[0];soupChecking=true;render();
   try{
    const res=await callWorker('/check-sentence',{sentence:item.sentence,poolWords:item.round.poolWords||item.round.standardWords||[],minRequired:item.round.minRequired||2,rule:item.round.rule,hskLevel:item.round.hskLevel,difficulty:item.round.difficulty});
    soupChecking=false;curSoup=item.round;soupDraft=item.sentence;soupResult=res;
    const next=structuredClone(state);
    next.soupPool=next.soupPool.slice(1);
    ensureTodaySoupRecord(next).results.push(res.won?'W':'L');
    await commit(next,()=>{message='Checked waiting sentence! '+(next.soupPool.length?next.soupPool.length+' still waiting.':'Waiting Pool clear.');});
   }catch(error){soupChecking=false;message=error.message;render();}
   return;
  }
  if(a==='soup-save-sentence'){
   if(!soupResult)return;
   const next=structuredClone(state);
   next.sentences.unshift({id:'sent-'+crypto.randomUUID(),en:soupResult.correctedEnglish||soupResult.userTranslation||'From Word Soup',zh:soupResult.correctedChinese,pinyin:soupResult.correctedPinyin||'',groupIds:[],createdAt:Date.now()});
   await commit(next,()=>{message='Saved to your Sentence Pocket!';});return;
  }

  // Unified Add Words (Approach A) Actions
  if(a.startsWith('bulk-toggle-')){
   if(a==='bulk-toggle-filtered'){bulkShowFiltered=!bulkShowFiltered;refreshAddBody();return;}
   const idx=Number(a.slice(12)),cand=bulkCandidates[idx];
   if(cand){
    if(bulkSelected.has(cand.h)){bulkSelected.delete(cand.h);if(bulkExpanded===cand.h)bulkExpanded=null;}
    else{
     bulkSelected.add(cand.h);
     if(findSavedByHanzi(cand.h)&&state.groups.length)bulkExpanded=cand.h;
    }
    refreshAddBody();
   }
   return;
  }
  if(a.startsWith('bulk-expand-')){
   const idx=Number(a.slice(12)),cand=bulkCandidates[idx];
   if(cand){bulkExpanded=bulkExpanded===cand.h?null:cand.h;refreshAddBody();}
   return;
  }
  if(a.startsWith('bulk-defcol-')){
   const gid=a.slice(12);
   bulkGroups=bulkGroups.includes(gid)?bulkGroups.filter(id=>id!==gid):[...bulkGroups,gid];
   refreshAddBody();return;
  }
  if(a.startsWith('bulk-ovr-reset-')){
   const idx=Number(a.slice(15)),cand=bulkCandidates[idx];
   if(cand){
    delete bulkOverrides[cand.h];
    if(findSavedByHanzi(cand.h))bulkSelected.delete(cand.h);
    refreshAddBody();
   }
   return;
  }
  if(a.startsWith('bulk-ovr-')){
   const rest=a.slice(9),sep=rest.indexOf(':');
   if(sep>0){
    const idx=Number(rest.slice(0,sep)),gid=rest.slice(sep+1),cand=bulkCandidates[idx];
    if(cand){
     const cur=new Set(effectiveBulkGroups(cand.h));
     cur.has(gid)?cur.delete(gid):cur.add(gid);
     bulkOverrides[cand.h]=[...cur];
     bulkSelected.add(cand.h);
     refreshAddBody();
    }
   }
   return;
  }
  if(a==='bulk-select-all'){
   const pool=bulkShowFiltered?bulkCandidates:bulkCandidates.filter(c=>!c.filtered);
   bulkSelected=new Set(pool.filter(c=>!findSavedByHanzi(c.h)).map(c=>c.h));
   if(!bulkSelected.size)bulkSelected=new Set(pool.map(c=>c.h));
   refreshAddBody();return;
  }
  if(a==='bulk-select-none'){bulkSelected.clear();bulkExpanded=null;refreshAddBody();return;}
  if(a==='bulk-translate-sent'){
   const zhText=addInputText.trim();if(!zhText)return;
   translating=true;refreshAddBody();
   try{
    const res=await callWorker('/translate',{text:zhText,direction:'zh-to-en'});
    translating=false;
    if(res.english)bulkSentenceEn=res.english;
    refreshAddBody();
   }catch(error){
    translating=false;refreshAddBody();
    const box=app.querySelector('form[data-form="word"] [data-form-error]');if(box)box.textContent=error.message;
   }
   return;
  }

  // Existing Core Actions
  if(a==='settings'){drawerOpen=false;modal='settings';render();return;}
  if(a==='install-update'){if(!config.update)return;updating=true;render();try{await config.update();}catch(error){updating=false;message=error.message;render();}return;}
  if(a==='update-later'){updateDismissed=true;render();return;}
  if(a==='export-csv'){void config.csv?.(state);return;}
  if(a==='dictionary-lookup'){const form=button.closest('form'),results=form.querySelector('[data-dictionary-results]'),h=form.elements.hanzi.value.trim();if(!h)return;results.textContent='Looking in your offline dictionary…';try{const choices=await config.lookup(h);if(!results.isConnected)return;results.replaceChildren();for(const choice of choices.slice(0,12)){const pick=document.createElement('button');pick.type='button';pick.className='hp-secondary';pick.style.marginBottom='8px';pick.textContent=choice.pinyin+' · '+choice.meaning;pick.onclick=()=>{if((form.elements.pinyin.value&&form.elements.pinyin.value!==choice.pinyin)||(form.elements.meaning.value&&form.elements.meaning.value!==choice.meaning)){if(!confirm('Replace the pronunciation and meaning with this dictionary entry?'))return;}form.elements.pinyin.value=choice.pinyin;form.elements.meaning.value=choice.meaning;};results.append(pick);}if(!choices.length)results.textContent='No exact entry. You can enter this word manually.';}catch{results.textContent='Dictionary unavailable. You can enter this word manually.';}return;}
  if(a.startsWith('edit-word-')){editingWord=a.slice(10);modal='new-word';render();return;}
  if(a.startsWith('unsave-')){const id=a.slice(7);if(!confirm('Remove this word from My Pocket? Its HSK library entry and learning history will remain.'))return;state.saved=state.saved.filter(v=>v!==id);delete state.memberships[id];modal=null;finish();return;}
  if(a.startsWith('strokes-')){const w=byId.get(a==='strokes-current'?ensureQueue()[0]:a.slice(8));if(w&&(a!=='strokes-current'||state.revealed)){stopAudio();window.HanziPocketStrokes?.open({hanzi:w.h,pinyin:w.p});}return;}
  if(a==='quiz-open'){openQuiz();return;}
  if(a==='quiz-open-stem'){openQuiz('stem');return;}
  if(a.startsWith('quiz-topic-')){openQuiz(a.slice(11)==='stem'?'stem':'everyday');return;}
  if(a==='quiz-start'||a==='quiz-next'){if(a==='quiz-next'&&state.quiz.picked===null)return;nextQuiz();return;}
  if(a==='quiz-play'||a==='quiz-slow'){void speakQuiz(a==='quiz-slow');return;}
  if(a.startsWith('quiz-choice-')){const q=state.quiz,i=Number(a.slice(12));if(q.question&&q.picked===null&&Number.isInteger(i)&&i>=0&&i<4){q.picked=i;const s=q.totals[q.topic];s.total++;if(q.question.choices[i]===q.question.answer)s.correct++;stopAudio();finish();app.querySelector('.hp-quiz-feedback')?.scrollIntoView?.({block:'center',behavior:'instant'});}return;}
  if(a.startsWith('nav-')){
   const target=a.slice(4);
   stopAudio();drawerOpen=false;
   state.panel=target==='groups'?'pocket':target;
   if(['sentences','soup','match'].includes(target))markFeatureSeen(target);
   state.deck=null;state.study=false;state.activeGroup=null;state.history=[];modal=null;resetView();
  }
  else if(a.startsWith('tab-')){state.stemTab=a.slice(4);state.deck=null;resetView();}
  else if(a.startsWith('deck-')){state.deck=a.slice(5);if(subjectDecks.some(d=>d.id===state.deck))state.stemLevel='all';state.study=false;resetView();}
  else if(a.startsWith('mode-')){state.mode=a==='mode-dictation'?'dictation':state.flashcardMode;if(['quiz','sentences','soup','match'].includes(state.panel))state.panel='review';drawerOpen=false;state.history=[];}
  else if(a.startsWith('flashcards-')){state.mode=a==='flashcards-characters'?'characters':'normal';state.flashcardMode=state.mode;state.history=[];}
  else if(a.startsWith('filter-')){state.pocketFilter=a.slice(7);state.deck=null;resetView();}
  else if(a.startsWith('start-group-')){state.deck='group:'+a.slice(12);start();return;}
  else if(a.startsWith('group-'))openGroup(a.slice(6));
  else if(a.startsWith('edit-group-')){editingGroup=a.slice(11);modal='edit-group';pendingIds=[];detailId=null;}
  else if(a.startsWith('add-group-words-')){const id=a.slice(16);openGroup('all');state.activeGroup=null;selecting=true;editingGroup=id;message='Select words, then add them to your collection.';}
  else if(a==='new-group'){editingGroup=null;returnToAddAfterGroup=modal==='new-word'&&!editingWord;if(modal==='detail')pendingIds=[sourceWord(byId.get(detailId)).id];else if(modal!=='organize'){pendingIds=[];detailId=null;}modal='new-group';}
  else if(a==='new-word'){editingWord=null;resetAddPanel();modal='new-word';detailId=null;pendingIds=[];}
  else if(a==='close-modal'){if(modal==='new-group'&&returnToAddAfterGroup){modal='new-word';returnToAddAfterGroup=false;}else{modal=null;pendingIds=[];returnToAddAfterGroup=false;}}
  else if(a==='try-dictation'){state.deck='stem-beginner';state.mode='dictation';start();return;}
  else if(a==='start'){start();return;}
  else if(a==='start-pocket'||a==='review-pocket'){if(a==='review-pocket'){state.activeGroup=null;state.pocketFilter='all';}state.deck='pocket';start();return;}
  else if(a==='close-deck'){state.deck=null;resetView();}
  else if(a==='leave'){stopAudio();state.study=false;state.revealed=false;state.history=[];audioStatus='';if(state.deck==='pocket'||state.deck?.startsWith('group:')){state.panel='pocket';state.deck=null;}}
  else if(a==='listen'||a==='slow'){void speak(a==='slow');return;}
  else if(a==='hint')state.hint=!state.hint;
  else if(a==='correct'||a==='incorrect'){answer(a==='correct');return;}
  else if(a==='save-current'){save(ensureQueue()[0]);return;}
  else if(a.startsWith('save-')){save(a.slice(5));return;}
  else if(a.startsWith('word-')){const id=a.slice(5);if(selecting){selected.has(id)?selected.delete(id):selected.add(id);}else{detailId=id;pendingIds=[id];modal='detail';}}
  else if(a==='select'){selecting=!selecting;if(!selecting)selected.clear();}
  else if(a==='more')limit+=60;
  else if(a==='organize'){pendingIds=[...selected];detailId=null;modal='organize';}
  else if(a==='organize-current'){pendingIds=[sourceWord(byId.get(ensureQueue()[0])).id];detailId=null;modal='organize';}
  else if(a==='undo'){
   const s=state.history.pop();if(!s)return;stopAudio();if(s.old)state.progress[s.key]=s.old;else delete state.progress[s.key];state.queues[s.queueKey]=s.queue;Object.assign(state,{deck:s.deck,panel:s.panel,activeGroup:s.activeGroup,pocketFilter:s.pocketFilter,revealed:false,hint:false});audioStatus='';finish();if(state.mode==='dictation')void speak();return;
  }else if(a==='delete-group'){
   if(!confirm('Delete this collection? Your words and learning progress will be kept.'))return;state.groups=state.groups.filter(g=>g.id!==editingGroup);for(const id of Object.keys(state.memberships))state.memberships[id]=state.memberships[id].filter(g=>g!==editingGroup);if(state.activeGroup===editingGroup)state.activeGroup=null;modal=null;message='Collection deleted. Words and progress kept.';
  }else if(a==='backup'){
   if(config.backup){void config.backup(structuredClone(persistable())).catch(error=>{message=error.message;render();});return;}
   const blob=new Blob([JSON.stringify({format:'hanzi-pocket-preview',version:2,state:persistable()},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='hanzi-pocket-backup.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return;
  }
  finish();
 });

 app.addEventListener('submit',async event=>{
  const form=event.target;if(!form.dataset.form)return;event.preventDefault();if(saving||updating)return;const f=new FormData(form),groupIds=selectedGroups(form),next=structuredClone(state);let done;
  try{
   if(form.dataset.form==='sgroup'){
    const name=String(f.get('name')??'').trim();if(!name||name.length>80)throw new Error('Enter a collection name between 1 and 80 characters.');
    const id=crypto.randomUUID();next.sentenceGroups.push({id,name});
    done=()=>{modal='sentence-decks';message='Sentence collection created.';};
   }else if(form.dataset.form==='sentence'){
    const en=String(f.get('en')??'').trim(),zh=String(f.get('zh')??'').trim();
    let py=String(f.get('pinyin')??'').trim();
    if(!en||!zh)throw new Error('Enter both an English sentence and a Chinese sentence.');
    if(!py&&ling)py=await ling.autoPinyin(zh,byHanzi,config.lookup);
    const sgIds=f.getAll('sgroups').map(String).filter(id=>next.sentenceGroups.some(g=>g.id===id));
    if(editingSentence){
     const item=next.sentences.find(s=>s.id===editingSentence);
     if(!item)throw new Error('This sentence no longer exists.');
     Object.assign(item,{en,zh,pinyin:py,groupIds:sgIds});
    }else{
     next.sentences.unshift({id:'sent-'+crypto.randomUUID(),en,zh,pinyin:py,groupIds:sgIds,createdAt:Date.now()});
    }
    done=()=>{editingSentence=null;modal=null;curSentence=null;sentenceView='practice';sentenceIndex=0;message='Saved to your Sentence Pocket.';};
   }else if(form.dataset.form==='group'){
    const name=String(f.get('name')??'').trim();if(!name||name.length>80)throw new Error('Enter a collection name between 1 and 80 characters.');
    let createdId=null;
    if(editingGroup){const g=next.groups.find(g=>g.id===editingGroup);if(!g)throw new Error('This collection no longer exists.');g.name=name;}
    else{createdId=crypto.randomUUID();next.groups.push({id:createdId,name});for(const wid of pendingIds){ensureSaved(wid,next);next.memberships[wid]=[...new Set([...(next.memberships[wid]??[]),createdId])];}}
    done=()=>{
     if(returnToAddAfterGroup){
      if(createdId&&!bulkGroups.includes(createdId))bulkGroups=[...bulkGroups,createdId];
      modal='new-word';returnToAddAfterGroup=false;message='Collection created and selected.';
     }else{
      modal=detailId?'detail':null;pendingIds=[];selected.clear();selecting=false;message='Collection saved.';
     }
    };
   }else if(form.dataset.form==='assign'){
    const ids=detailId?[sourceWord(byId.get(detailId)).id]:pendingIds;if(!detailId&&!groupIds.length)throw new Error('Choose at least one collection.');
    for(const id of ids){ensureSaved(id,next);next.memberships[id]=detailId?groupIds:[...new Set([...(next.memberships[id]??[]),...groupIds])];}
    done=()=>{modal=null;pendingIds=[];selected.clear();selecting=false;message='Words saved. Their learning progress is unchanged.';};
   }else if(form.dataset.form==='word'){
    const rawHanzi=String(f.get('hanzi')??'').normalize('NFKC').trim();
    if(!editingWord&&isMultiInput(rawHanzi)){
     addInputText=rawHanzi;
     if(!bulkCandidates.length&&ling){
      bulkCandidates=await ling.extractImportCandidates(rawHanzi,byHanzi,config.lookup);
      if(!bulkSelected.size)bulkSelected=new Set(bulkCandidates.filter(c=>!c.filtered&&!findSavedByHanzi(c.h)).map(c=>c.h));
     }
     const chosen=bulkCandidates.filter(c=>bulkSelected.has(c.h));
     const wantSent=looksLikeSentence(rawHanzi)&&bulkAlsoSentence;
     if(!chosen.length&&!wantSent)throw new Error('Select at least one word (or check Save sentence) to save.');
     const newWords=[],usedColNames=new Set(),sentEn=String(f.get('sentenceEn')??bulkSentenceEn).trim();
     bulkSentenceEn=sentEn;
     for(const c of chosen){
      const savedCard=findSavedByHanzi(c.h);
      const hasOvr=Object.prototype.hasOwnProperty.call(bulkOverrides,c.h);
      let w=savedCard||(c.wordId&&byId.get(c.wordId))||byHanzi.get(c.h)||next.customWords.find(v=>v.h===c.h)||null;
      if(!w){
       w={id:'personal-'+crypto.randomUUID(),h:c.h,p:c.p||c.h,m:c.fullMeaning||c.m||'Saved from pasted text',zh:looksLikeSentence(rawHanzi)?rawHanzi:'',en:sentEn,source:'personal'};
       next.customWords.push(w);newWords.push(w);
      }
      if(!next.saved.includes(w.id))next.saved.push(w.id);
      let targetCols;
      if(savedCard&&hasOvr){
       targetCols=effectiveBulkGroups(c.h);
       if(targetCols.length)next.memberships[w.id]=targetCols;
       else delete next.memberships[w.id];
      }else if(savedCard){
       targetCols=[...new Set([...(next.memberships[w.id]??[]),...bulkGroups.filter(id=>next.groups.some(g=>g.id===id))])];
       if(targetCols.length)next.memberships[w.id]=targetCols;
      }else{
       targetCols=effectiveBulkGroups(c.h);
       if(targetCols.length)next.memberships[w.id]=[...new Set([...(next.memberships[w.id]??[]),...targetCols])];
      }
      for(const gid of targetCols){const name=next.groups.find(g=>g.id===gid)?.name;if(name)usedColNames.add(name);}
     }
     if(wantSent&&!next.sentences.some(s=>s.zh.trim()===rawHanzi)){
      const py=ling?await ling.autoPinyin(rawHanzi,byHanzi,config.lookup):'';
      next.sentences.unshift({id:'sent-'+crypto.randomUUID(),en:sentEn||'(From pasted text)',zh:rawHanzi,pinyin:py,groupIds:[],createdAt:Date.now()});
     }
     done=()=>{
      for(const w of newWords){words.push(w);byId.set(w.id,w);if(!byHanzi.has(w.h))byHanzi.set(w.h,w);}
      const colText=usedColNames.size?[...usedColNames].join(', '):'My Pocket';
      resetAddPanel();modal=null;
      message=chosen.length&&wantSent?`Saved ${chosen.length} ${chosen.length===1?'word':'words'} (${colText}) + sentence.`
       :chosen.length?`Saved ${chosen.length} ${chosen.length===1?'word':'words'} to ${colText}.`
       :'Sentence saved to your Sentence Pocket.';
     };
    }else{
     const h=rawHanzi.replace(/\s+/g,''),p=String(f.get('pinyin')??'').trim(),m=String(f.get('meaning')??'').trim();
     if(!h||h.length>100||!/[\p{Script=Han}]/u.test(h)||!p||p.length>300||!m||m.length>2000)throw new Error('Enter Chinese characters, pinyin and a meaning.');
     const savedMatch=!editingWord?findSavedByHanzi(h):null;
     let w=editingWord?byId.get(editingWord):(savedMatch&&(savedMatch.p===p||cleanM(savedMatch.m)===cleanM(m))?savedMatch:words.find(v=>v.h===h&&(v.p===p||cleanM(v.m)===cleanM(m))));if(!w)w={id:'personal-'+crypto.randomUUID(),h,p,m,zh:'',en:'',source:'personal'};
     if(editingWord){const old=byId.get(editingWord);if(!old)throw new Error('This word no longer exists.');if(old.source==='personal')w={...old,h,p,m};else if(old.h!==h||old.p!==p||old.m!==m){w={id:crypto.randomUUID(),h,p,m,source:'personal'};next.saved=next.saved.map(id=>id===old.id?w.id:id);next.memberships[w.id]=next.memberships[old.id]??[];delete next.memberships[old.id];for(const mode of ['normal','dictation']){const prior=next.progress[old.source+':'+mode+':'+old.id];if(prior)next.progress['personal:'+mode+':'+w.id]=structuredClone(prior);}}}
     if(w.source==='personal'){next.customWords=next.customWords.filter(v=>v.id!==w.id);next.customWords.push(w);}
     if(!next.saved.includes(w.id))next.saved.push(w.id);next.memberships[w.id]=[...new Set([...(next.memberships[w.id]??[]),...groupIds])];
     done=()=>{const index=words.findIndex(v=>v.id===w.id);if(index<0)words.push(w);else words[index]=w;byId.set(w.id,w);byHanzi.set(w.h,w);editingWord=null;modal=null;message='Word saved to My Pocket.';};
    }
   }
   if(done)await commit(next,done);
  }catch(e){form.querySelector('[data-form-error]').textContent=e.message;}
 });

 // Horizontal Flashcard Swipe Gestures (exact v3.1.3 capture handoff + directional visual stamps!)
 function cancelDrag(){
  const previous=drag;drag=null;const face=app.querySelector('.hp-reveal');
  if(face){face.classList.remove('hp-dragging','hp-drag-correct','hp-drag-incorrect');face.style.transform='';}
  if(previous?.moved)blockedUntil=Date.now()+450;
  if(previous?.captured)try{app.releasePointerCapture?.(previous.id);}catch{/* Already released */}
 }
 app.addEventListener('pointerdown',e=>{
  if(saving||updating)return;
  if(e.isPrimary===false){cancelDrag();return;}
  if(!state.study||modal||e.button!==0||e.target.closest('button:not(.hp-reveal),a,input,select,textarea,dialog'))return;
  cancelDrag();blockedUntil=0;drag={x:e.clientX,y:e.clientY,id:e.pointerId,word:ensureQueue()[0],revealed:state.revealed,horizontal:false,moved:false,captured:false};
 });
 app.addEventListener('pointermove',e=>{
  if(!drag||e.pointerId!==drag.id)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(Math.max(Math.abs(dx),Math.abs(dy))>10){drag.moved=true;blockedUntil=Date.now()+450;}
  if(!drag.revealed||!state.revealed)return;
  if(!drag.horizontal&&Math.abs(dx)>12){drag.horizontal=true;try{app.setPointerCapture?.(e.pointerId);drag.captured=true;}catch{}}
  if(drag.horizontal){
   const face=app.querySelector('.hp-reveal');
   if(face){
    face.classList.add('hp-dragging');
    face.classList.toggle('hp-drag-correct',dx<-18);
    face.classList.toggle('hp-drag-incorrect',dx>18);
    face.style.transform=`translateX(${dx}px)`;
   }
  }
 });
 app.addEventListener('pointerup',e=>{
  if(!drag||drag.id!==e.pointerId)return;const previous=drag,dx=e.clientX-previous.x;
  if(Math.max(Math.abs(dx),Math.abs(e.clientY-previous.y))>10)previous.moved=true;
  cancelDrag();
  if(previous.horizontal&&Math.abs(dx)>75&&state.study&&state.revealed&&previous.word===ensureQueue()[0])answer(dx<0);
 });
 app.addEventListener('pointercancel',e=>{if(drag?.id===e.pointerId)cancelDrag();});
 app.addEventListener('lostpointercapture',e=>{if(e.target===app&&drag?.id===e.pointerId)cancelDrag();});
 window.addEventListener('blur',cancelDrag);
 window.addEventListener('online',()=>{if(!saving&&!modal)render();});
 window.addEventListener('offline',()=>{if(!saving&&!modal)render();});
 app.addEventListener('change',async event=>{const field=event.target;if(!field.matches('[data-restore-backup],[data-import-csv]')||!field.files?.[0])return;try{const text=await field.files[0].text();if(field.matches('[data-restore-backup]')){if(!confirm('Restore this Pocket backup? A recovery copy of your current Pocket will be kept.'))return;await config.restore(text);}else await config.importCSV(text,structuredClone(state));}catch(error){message=error.message;render();}});
 window.addEventListener('pocket-status',()=>{if(saving)return;if(modal==='settings')render();else syncUpdateNotice();});
 window.addEventListener('pagehide',stopAudio);window.speechSynthesis?.getVoices();restore();if(state.study&&state.mode==='characters'){try{await prepareCharacters();}catch(error){state.study=false;message=error.message;}}render();
})().catch(error=>{const view=document.querySelector('[data-demo-app]');view.replaceChildren();const text=document.createElement('p');text.textContent=error.message;const retry=document.createElement('button');retry.textContent='Reload';retry.onclick=()=>location.reload();view.append(text,retry);});
