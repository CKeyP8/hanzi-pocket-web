(function(scope){
 'use strict';
 const MARKS={a:['ā','á','ǎ','à'],e:['ē','é','ě','è'],i:['ī','í','ǐ','ì'],o:['ō','ó','ǒ','ò'],u:['ū','ú','ǔ','ù'],'ü':['ǖ','ǘ','ǚ','ǜ']};
 function toneMarks(value){
  return String(value??'').split(/\s+/).map(syl=>{
   let text=syl.replace(/u:|v/gi,'ü');
   const m=text.match(/([0-5])$/);
   if(!m)return text;
   const tone=Number(m[1]);text=text.slice(0,-1);
   if(tone===0||tone===5)return text;
   const lower=text.toLowerCase();
   let idx=lower.indexOf('a');
   if(idx<0)idx=lower.indexOf('e');
   if(idx<0&&lower.includes('ou'))idx=lower.indexOf('o');
   if(idx<0){for(let i=text.length-1;i>=0;i--)if(MARKS[lower[i]]){idx=i;break;}}
   if(idx<0)return text;
   const rep=MARKS[lower[idx]][tone-1];
   return text.slice(0,idx)+(text[idx]===text[idx].toUpperCase()?rep.toUpperCase():rep)+text.slice(idx+1);
  }).join(' ');
 }

 const CURATED_CL={
  '老师':[{h:'位',p:'wèi'},{h:'名',p:'míng'}],
  '学生':[{h:'名',p:'míng'},{h:'个',p:'gè'}],
  '医生':[{h:'位',p:'wèi'},{h:'名',p:'míng'}],
  '烧杯':[{h:'个',p:'gè'},{h:'只',p:'zhī'}],
  '试管':[{h:'支',p:'zhī'},{h:'根',p:'gēn'}],
  '烧瓶':[{h:'个',p:'gè'},{h:'只',p:'zhī'}],
  '规律':[{h:'条',p:'tiáo'},{h:'个',p:'gè'}],
  '算法':[{h:'种',p:'zhǒng'}],
  '公式':[{h:'个',p:'gè'},{h:'条',p:'tiáo'}],
  '数据':[{h:'组',p:'zǔ'},{h:'条',p:'tiáo'}],
  '电路':[{h:'条',p:'tiáo'},{h:'个',p:'gè'}],
  '导线':[{h:'根',p:'gēn'},{h:'条',p:'tiáo'}],
  '模型':[{h:'个',p:'gè'}],
  '溶液':[{h:'份',p:'fèn'},{h:'瓶',p:'píng'}],
  '样品':[{h:'个',p:'gè'},{h:'份',p:'fèn'}],
  '实验':[{h:'次',p:'cì'},{h:'个',p:'gè'}],
  '问题':[{h:'个',p:'gè'}],
  '方法':[{h:'种',p:'zhǒng'},{h:'个',p:'gè'}],
  '句子':[{h:'个',p:'gè'},{h:'句',p:'jù'}],
  '汉字':[{h:'个',p:'gè'}],
  '假设':[{h:'个',p:'gè'}],
  '结论':[{h:'个',p:'gè'},{h:'条',p:'tiáo'}],
  '方程':[{h:'个',p:'gè'}],
  '函数':[{h:'个',p:'gè'}],
  '向量':[{h:'个',p:'gè'}],
  '矩阵':[{h:'个',p:'gè'}],
  '图表':[{h:'张',p:'zhāng'},{h:'幅',p:'fú'}],
  '地图':[{h:'张',p:'zhāng'}],
  '照片':[{h:'张',p:'zhāng'}],
  '电脑':[{h:'台',p:'tái'}],
  '手机':[{h:'部',p:'bù'},{h:'台',p:'tái'}],
  '地铁':[{h:'趟',p:'tàng'},{h:'列',p:'liè'}],
  '衣服':[{h:'件',p:'jiàn'}],
  '鞋子':[{h:'双',p:'shuāng'},{h:'只',p:'zhī'}],
  '桌子':[{h:'张',p:'zhāng'}],
  '椅子':[{h:'把',p:'bǎ'}],
  '笔':[{h:'支',p:'zhī'}],
  '鱼':[{h:'条',p:'tiáo'}],
  '狗':[{h:'只',p:'zhī'},{h:'条',p:'tiáo'}],
  '猫':[{h:'只',p:'zhī'}],
  '树':[{h:'棵',p:'kē'}],
  '花':[{h:'朵',p:'duǒ'},{h:'束',p:'shù'}],
  '河':[{h:'条',p:'tiáo'}],
  '山':[{h:'座',p:'zuò'}],
  '桥':[{h:'座',p:'zuò'}]
 };

 function parseCLFromMeaning(meaning){
  const text=String(meaning??'');
  if(!/CL:/i.test(text))return [];
  const results=[],seen=new Set();
  const blocks=text.match(/CL:[^;)]+/gi)||[];
  for(const block of blocks){
   const body=block.slice(3);
   for(const raw of body.split(',')){
    const m=raw.trim().match(/^([^\[\s]+)\[([^\]]+)\]/);
    if(!m)continue;
    const forms=m[1].split('|');
    const hanzi=(forms[1]||forms[0]).trim();
    if(!/\p{Script=Han}/u.test(hanzi)||seen.has(hanzi))continue;
    seen.add(hanzi);
    results.push({h:hanzi,p:toneMarks(m[2].trim())});
   }
  }
  return results;
 }

 function cleanMeaning(meaning){
  return String(meaning??'')
   .replace(/\(\s*CL:[^)]*\)/gi,'')
   .replace(/;\s*CL:[^;]+/gi,'')
   .replace(/\bCL:[^;]+;?\s*/gi,'')
   .replace(/\s{2,}/g,' ')
   .replace(/^[;\s]+|[;\s]+$/g,'')
   .trim()||String(meaning??'').trim();
 }

 // Accurate, unambiguous English gloss for Word Soup & compact displays:
 // Removes metadata noise (surname/variant/abbr/CL/register tags) and preserves up to 2 clear senses.
 function shortEnglish(meaning){
  const base=cleanMeaning(meaning);
  const parts=base.split(/\s*;\s*/)
   .map(part=>part
    .replace(/^\((?:coll\.|fig\.|lit\.|formal|dialect|loanword|idiom|old|archaic|humble|polite|derog\.|slang|Tw|PRC|esp\.|usu\.|also)\)\s*/gi,'')
    .replace(/\[[^\]]*\]/g,'')
    .replace(/\s{2,}/g,' ')
    .trim())
   .filter(part=>part&&!/^(?:surname\b|variant of\b|old variant of\b|abbr\. for\b|see also\b|see\s+\p{Script=Han}|also written\b|also pr\.|used in\b|Kangxi radical\b|classifier for\b|bound form\b)/iu.test(part));

  if(!parts.length)return base.slice(0,48);
  const picked=[];
  let len=0;
  for(const p of parts){
   const nextLen=len+(picked.length?2:0)+p.length;
   if(picked.length===0){
    picked.push(p.length>46?p.slice(0,45).trim()+'…':p);
    len=picked[0].length;
   }else if(picked.length<2&&nextLen<=48){
    picked.push(p);
    len=nextLen;
   }
  }
  return picked.join('; ');
 }

 function isSoupFriendly(word){
  if(!word||!word.h||!word.m||!/\p{Script=Han}/u.test(word.h))return false;
  const cleaned=cleanMeaning(word.m);
  if(/^(?:surname\b|variant of\b|abbr\. for\b|modal particle|structural particle|aspect particle|auxiliary word|interjection)/i.test(cleaned))return false;
  const gloss=shortEnglish(word.m);
  return gloss.length>=2&&!/^(?:used in|see\s)/i.test(gloss);
 }

 const clCache=new Map();

 function syncMeasureWords(hanzi,meaning){
  const h=String(hanzi??'').trim();
  const fromMeaning=parseCLFromMeaning(meaning);
  if(fromMeaning.length)return fromMeaning.slice(0,3);
  if(clCache.has(h))return clCache.get(h);
  if(Object.hasOwn(CURATED_CL,h))return CURATED_CL[h].slice(0,3);
  return [];
 }

 async function resolveMeasureWords(hanzi,meaning,lookupFn){
  const h=String(hanzi??'').trim();
  const immediate=syncMeasureWords(h,meaning);
  if(immediate.length)return immediate;
  if(!h||!lookupFn||!/\p{Script=Han}/u.test(h))return [];
  try{
   const entries=await lookupFn(h);
   const found=[],seen=new Set();
   for(const entry of entries||[]){
    for(const item of parseCLFromMeaning(entry.meaning)){
     if(!seen.has(item.h)){seen.add(item.h);found.push(item);}
    }
   }
   const sliced=found.slice(0,3);
   clCache.set(h,sliced);
   return sliced;
  }catch{return [];}
 }

 async function segmentSentence(sentence,byHanzi,lookupFn){
  const chars=[...String(sentence??'').trim()];
  const tokens=[];
  let i=0;
  const isHan=c=>/\p{Script=Han}/u.test(c);

  while(i<chars.length){
   if(!isHan(chars[i])){
    let buf=chars[i++];
    while(i<chars.length&&!isHan(chars[i]))buf+=chars[i++];
    tokens.push({h:buf,p:'',m:'',plain:true});
    continue;
   }
   let matched=null;
   const maxLen=Math.min(6,chars.length-i);
   for(let len=maxLen;len>=1;len--){
    const slice=chars.slice(i,i+len).join('');
    if(![...slice].every(isHan))continue;
    if(byHanzi&&byHanzi.has(slice)){
     const w=byHanzi.get(slice);
     matched={h:w.h,p:w.p,m:cleanMeaning(w.m),wordId:w.id,plain:false,len};
     break;
    }
    if(lookupFn){
     try{
      const entries=await lookupFn(slice);
      if(entries&&entries.length){
       const best=entries.find(e=>!/surname|variant of|abbr\./i.test(e.meaning))||entries[0];
       matched={h:slice,p:best.pinyin,m:cleanMeaning(best.meaning),wordId:null,plain:false,len};
       break;
      }
     }catch{/* Continue */}
    }
   }
   if(matched){
    tokens.push({h:matched.h,p:matched.p,m:matched.m,wordId:matched.wordId,plain:false});
    i+=matched.len;
   }else{
    tokens.push({h:chars[i],p:'',m:'No standalone dictionary entry',wordId:null,plain:false});
    i++;
   }
  }
  return tokens;
 }

 async function autoPinyin(sentence,byHanzi,lookupFn){
  const tokens=await segmentSentence(sentence,byHanzi,lookupFn);
  return tokens.map(t=>t.plain?t.h:(t.p||t.h)).join(' ').replace(/\s+([，。！？、；：,.!?;:])/g,'$1').trim();
 }

 // Common grammar particles, pronouns, and numerals filtered out by default during bulk text import
 const BASIC_STOPWORDS=new Set([
  '的','地','得','了','着','过','吗','呢','吧','啊','呀','哦','嘛',
  '我','你','您','他','她','它','我们','你们','他们','她们','它们',
  '这','那','这个','那个','这些','那些','这里','那里','哪','什么','谁',
  '是','在','有','没有','不','没','很','也','都','和','跟','与','就','才',
  '把','被','给','从','到','对','让','还','再','又','太','真','最','更',
  '个','些','里','上','下','中','前','后','来','去','要','会','能','可以',
  '但是','可是','因为','所以','如果','然后','而且','或者','今天','明天','昨天'
 ]);
 const NUM_PATTERN=/^[零〇一二两三四五六七八九十百千万亿第0-9０-９.%°℃]+(?:个|名|位|次|年|月|日|号|点|分|秒|倍|种|本|张|条|只|件|杯|瓶|克|米|度)?$/;

 function isNumberToken(text){
  const t=String(text??'').trim();
  if(!t)return false;
  return /^[0-9０-９.%°℃]+$/.test(t)||NUM_PATTERN.test(t);
 }
 function isBasicOrNumber(text){
  const t=String(text??'').trim();
  if(!t)return true;
  return BASIC_STOPWORDS.has(t)||isNumberToken(t);
 }

 // Extracts deduplicated vocabulary candidates from a pasted sentence, paragraph, or word list.
 // Links directly to existing official HSK/STEM cards when found in `byHanzi`.
 async function extractImportCandidates(text,byHanzi,lookupFn){
  const raw=String(text??'').normalize('NFKC').trim();
  if(!raw)return [];
  const tokens=await segmentSentence(raw,byHanzi,lookupFn);
  const results=[],seen=new Set();

  for(const tok of tokens){
   const h=String(tok.h??'').trim();
   if(!h)continue;
   if(tok.plain){
    // Surface numeric chunks (e.g., 20, 35°C) as filtered number tokens so user knows they were skipped
    const nums=h.match(/[0-9０-９]+(?:[.,][0-9０-９]+)?[%°℃]?/g)||[];
    for(const n of nums){
     if(seen.has(n))continue;
     seen.add(n);
     results.push({h:n,p:n,m:'number',wordId:null,badge:'Number',isNumber:true,filtered:true});
    }
    continue;
   }
   if(seen.has(h)||!/\p{Script=Han}/u.test(h))continue;
   seen.add(h);
   const existing=byHanzi?.get(h)||null;
   const isNum=isNumberToken(h);
   const filtered=isBasicOrNumber(h);
   const badge=isNum?'Number':existing?(existing.source==='hsk'?'HSK '+existing.level:existing.track==='foundation'?'CSCA':existing.source==='stem'?'STEM':'Personal'):'New';
   results.push({
    h,
    p:existing?.p||tok.p||'',
    m:existing?shortEnglish(existing.m):(tok.m?shortEnglish(tok.m):''),
    fullMeaning:existing?cleanMeaning(existing.m):(tok.m||''),
    wordId:existing?.id||null,
    badge,
    isNumber:isNum,
    filtered
   });
  }
  return results;
 }

 scope.HanziPocketLinguistics=Object.freeze({
  toneMarks,
  parseCLFromMeaning,
  cleanMeaning,
  shortEnglish,
  isSoupFriendly,
  syncMeasureWords,
  resolveMeasureWords,
  segmentSentence,
  autoPinyin,
  isNumberToken,
  isBasicOrNumber,
  extractImportCandidates
 });
})(typeof window==='undefined'?globalThis:window);
