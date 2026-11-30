(function(scope){
 'use strict';

 // Curated HSK 1–5 grammar bank: both single connectors/particles (with Pinyin) and full structures.
 // The app automatically rotates between connectors, structures, and open (free) rounds.
 const GRAMMAR={
  1:[
   {kind:'connector',title:'在',pinyin:'zài',meaning:'At a place (在 + place + verb)',example:'我在图书馆看书。 (Wǒ zài túshūguǎn kàn shū. — I read at the library.)'},
   {kind:'connector',title:'也',pinyin:'yě',meaning:'Also / too (placed right before the verb)',example:'我也喜欢喝茶。 (Wǒ yě xǐhuan hē chá. — I also like drinking tea.)'},
   {kind:'connector',title:'都',pinyin:'dōu',meaning:'All / both (placed before the verb)',example:'我们都是学生。 (Wǒmen dōu shì xuésheng. — We are all students.)'},
   {kind:'connector',title:'和',pinyin:'hé',meaning:'And (joins two nouns, not two clauses)',example:'我买了书和笔。 (Wǒ mǎi le shū hé bǐ. — I bought books and pens.)'},
   {kind:'structure',title:'太……了',pinyin:'tài … le',meaning:'Too / really + adjective',example:'今天太热了！ (Jīntiān tài rè le! — Today is really hot!)'},
   {kind:'structure',title:'想 + 动词',pinyin:'xiǎng + verb',meaning:'Want to / would like to do something',example:'我想去学校学习。 (Wǒ xiǎng qù xuéxiào xuéxí. — I want to go to school to study.)'},
   {kind:'structure',title:'……的时候',pinyin:'… de shíhou',meaning:'When / during the time that …',example:'下雨的时候我在家看书。 (When it rains, I read at home.)'}
  ],
  2:[
   {kind:'connector',title:'得',pinyin:'de',meaning:'Verb + 得 (de) + how well / degree (not děi "must")',example:'她汉字写得很整齐。 (Tā hànzì xiě de hěn zhěngqí. — She writes characters very neatly.)'},
   {kind:'connector',title:'就',pinyin:'jiù',meaning:'Earlier / faster than expected, or "then"',example:'我七点就起床了。 (Wǒ qī diǎn jiù qǐchuáng le. — I got up as early as 7.)'},
   {kind:'connector',title:'过',pinyin:'guò',meaning:'Have experienced doing something before (verb + 过)',example:'我去过北京。 (Wǒ qù guò Běijīng. — I have been to Beijing.)'},
   {kind:'connector',title:'还',pinyin:'hái',meaning:'Still / in addition (not huán "return")',example:'我还想再学十个词。 (Wǒ hái xiǎng zài xué shí gè cí. — I still want to learn 10 more words.)'},
   {kind:'structure',title:'A 比 B + 形容词',pinyin:'bǐ',meaning:'Comparison: A is more [adj] than B',example:'水的密度比油高。 (Shuǐ de mìdù bǐ yóu gāo. — Water’s density is higher than oil’s.)'},
   {kind:'structure',title:'因为……所以……',pinyin:'yīnwèi … suǒyǐ',meaning:'Because … therefore …',example:'因为下雨，所以我们坐地铁。 (Because it rained, we took the metro.)'},
   {kind:'structure',title:'先……再……',pinyin:'xiān … zài',meaning:'First do A, then do B',example:'我们先收集数据，再分析结果。 (First collect the data, then analyse the results.)'}
  ],
  3:[
   {kind:'connector',title:'才',pinyin:'cái',meaning:'Only then / later than expected',example:'我十点才回到家。 (Wǒ shí diǎn cái huí dào jiā. — I didn’t get home until 10.)'},
   {kind:'connector',title:'把',pinyin:'bǎ',meaning:'Disposal particle: 把 + object + verb + result',example:'请把书放在桌子上。 (Qǐng bǎ shū fàng zài zhuōzi shàng. — Please put the book on the table.)'},
   {kind:'connector',title:'着',pinyin:'zhe',meaning:'Ongoing state (verb + 着)',example:'门开着，请进。 (Mén kāi zhe, qǐng jìn. — The door is open, please come in.)'},
   {kind:'connector',title:'刚',pinyin:'gāng',meaning:'Just now / just happened',example:'我刚复习完这组词。 (Wǒ gāng fùxí wán zhè zǔ cí. — I just finished reviewing this set.)'},
   {kind:'structure',title:'是……的',pinyin:'shì … de',meaning:'Emphasize when, where, or how a past action happened',example:'我们是昨天在实验中发现这个规律的。 (It was yesterday in the experiment that we found this pattern.)'},
   {kind:'structure',title:'虽然……但是……',pinyin:'suīrán … dànshì',meaning:'Although … but …',example:'虽然题很难，但是我做出来了。 (Although the problem was hard, I solved it.)'},
   {kind:'structure',title:'一边……一边……',pinyin:'yìbiān … yìbiān',meaning:'Doing two actions at the same time',example:'他一边喝茶一边看书。 (He drinks tea while reading.)'},
   {kind:'structure',title:'越来越……',pinyin:'yuèláiyuè',meaning:'More and more + adjective / mental verb',example:'中文越来越有意思了。 (Chinese is becoming more and more interesting.)'}
  ],
  4:[
   {kind:'connector',title:'却',pinyin:'què',meaning:'Yet / however (soft contrast before the verb)',example:'外面很冷，他却坚持跑步。 (It’s cold outside, yet he still insists on running.)'},
   {kind:'connector',title:'竟然',pinyin:'jìngrán',meaning:'Unexpectedly / surprisingly',example:'这么难的问题他竟然一次就答对了。 (Surprisingly, he got such a hard question right on the first try.)'},
   {kind:'connector',title:'仍然',pinyin:'réngrán',meaning:'Still / as before (formal)',example:'过了很多年，我仍然记得那位老师。 (After many years, I still remember that teacher.)'},
   {kind:'structure',title:'不但……而且……',pinyin:'bùdàn … érqiě',meaning:'Not only … but also …',example:'这个算法不但快，而且很准确。 (This algorithm is not only fast, but also accurate.)'},
   {kind:'structure',title:'只要……就……',pinyin:'zhǐyào … jiù',meaning:'As long as … then …',example:'只要每天坚持练习，就能进步。 (As long as you practice every day, you will improve.)'},
   {kind:'structure',title:'即使……也……',pinyin:'jíshǐ … yě',meaning:'Even if … still …',example:'即使没有网络，也可以复习。 (Even without internet, you can still review.)'},
   {kind:'structure',title:'对……有影响',pinyin:'duì … yǒu yǐngxiǎng',meaning:'Have an effect / impact on …',example:'温度对反应速度有很大影响。 (Temperature has a big impact on reaction speed.)'}
  ],
  5:[
   {kind:'connector',title:'反而',pinyin:'fǎn’ér',meaning:'On the contrary / instead (opposite of expected)',example:'休息了一会儿，我反而更有精神了。 (After resting a bit, I actually felt even more energetic.)'},
   {kind:'connector',title:'毕竟',pinyin:'bìjìng',meaning:'After all / all things considered',example:'别着急，毕竟你才刚开始学。 (Don’t worry—after all, you only just started learning.)'},
   {kind:'connector',title:'甚至',pinyin:'shènzhì',meaning:'Even / to the extent that',example:'他每天练习，甚至在地铁上也背单词。 (He practices daily, even reviewing words on the metro.)'},
   {kind:'connector',title:'难怪',pinyin:'nánguài',meaning:'No wonder …',example:'外面下大雨了，难怪这么凉快。 (It’s pouring outside—no wonder it’s so cool.)'},
   {kind:'structure',title:'之所以……是因为……',pinyin:'zhīsuǒyǐ … shì yīnwèi',meaning:'The reason why [result] is because [cause]',example:'实验之所以成功，是因为我们控制好了温度。 (The reason the experiment succeeded is that we controlled the temperature well.)'},
   {kind:'structure',title:'既……又……',pinyin:'jì … yòu',meaning:'Both … and … (balanced qualities)',example:'这个方法既省时间又准确。 (This method is both time-saving and accurate.)'},
   {kind:'structure',title:'与其……不如……',pinyin:'yǔqí … bùrú',meaning:'Rather than A, it is better to B',example:'与其死记硬背，不如多造句子。 (Rather than rote memorizing, it’s better to make sentences.)'},
   {kind:'structure',title:'一旦……就……',pinyin:'yīdàn … jiù',meaning:'Once [condition happens], immediately …',example:'一旦养成习惯，学习就轻松多了。 (Once you form a habit, studying becomes much easier.)'}
  ]
 };

 // Extra curated offline Daily Sentences (HSK everyday + STEM) for unlimited Next
 const BUILTIN_SENTENCES={
  hsk:[
   {id:'ds-h1',tag:'HSK 2 · Everyday',en:'Because it is raining outside, let us study Chinese in the library today.',zh:'因为外面下雨，今天我们在图书馆学习中文。',pinyin:'Yīnwèi wàimiàn xiàyǔ, jīntiān wǒmen zài túshūguǎn xuéxí Zhōngwén.'},
   {id:'ds-h2',tag:'HSK 3 · Everyday',en:'It was by metro that I came to school this morning.',zh:'我是今天上午坐地铁来学校的。',pinyin:'Wǒ shì jīntiān shàngwǔ zuò dìtiě lái xuéxiào de.'},
   {id:'ds-h3',tag:'HSK 2 · Everyday',en:'She writes Chinese characters very neatly.',zh:'她汉字写得很整齐。',pinyin:'Tā hànzì xiě de hěn zhěngqí.'},
   {id:'ds-h4',tag:'HSK 3 · Everyday',en:'Although this book is a bit difficult, it is very interesting.',zh:'虽然这本书有点难，但是很有意思。',pinyin:'Suīrán zhè běn shū yǒudiǎn nán, dànshì hěn yǒuyìsi.'},
   {id:'ds-h5',tag:'HSK 3 · Everyday',en:'As long as you practice a few minutes every day, remembering characters gets easier.',zh:'只要每天坚持练习几分钟，记住汉字就会越来越容易。',pinyin:'Zhǐyào měitiān jiānchí liànxí jǐ fēnzhōng, jìzhù hànzì jiù huì yuèláiyuè róngyì.'},
   {id:'ds-h6',tag:'HSK 4 · Everyday',en:'Even if there is no internet on the plane, I can still review my words.',zh:'即使飞机上没有网络，我也可以复习生词。',pinyin:'Jíshǐ fēijī shàng méiyǒu wǎngluò, wǒ yě kěyǐ fùxí shēngcí.'},
   {id:'ds-h7',tag:'HSK 3 · Everyday',en:'He drinks hot tea while listening to Chinese sentences.',zh:'他一边喝热茶，一边听中文句子。',pinyin:'Tā yìbiān hē rè chá, yìbiān tīng Zhōngwén jùzi.'},
   {id:'ds-h8',tag:'HSK 4 · Everyday',en:'I did not finish organizing my notes until ten o’clock last night.',zh:'我昨晚十点才整理完笔记。',pinyin:'Wǒ zuówǎn shí diǎn cái zhěnglǐ wán bǐjì.'},
   {id:'ds-h9',tag:'HSK 5 · Everyday',en:'Rather than memorizing words alone, it is better to use them in real sentences.',zh:'与其单独背单词，不如把它们用在句子里。',pinyin:'Yǔqí dāndú bèi dāncí, bùrú bǎ tāmen yòng zài jùzi lǐ.'},
   {id:'ds-h10',tag:'HSK 2 · Everyday',en:'Today’s weather is much cooler than yesterday’s.',zh:'今天的天气比昨天凉快得多。',pinyin:'Jīntiān de tiānqì bǐ zuótiān liángkuai de duō.'}
  ],
  stem:[
   {id:'ds-s1',tag:'STEM · Physics',en:'The density of water is higher than the density of oil.',zh:'水的密度比油的密度高。',pinyin:'Shuǐ de mìdù bǐ yóu de mìdù gāo.'},
   {id:'ds-s2',tag:'STEM · Shared',en:'We discovered this pattern during yesterday’s experiment.',zh:'我们是昨天在实验中发现这个规律的。',pinyin:'Wǒmen shì zuótiān zài shíyàn zhōng fāxiàn zhège guīlǜ de.'},
   {id:'ds-s3',tag:'STEM · Computing',en:'This algorithm is not only fast, but also very accurate.',zh:'这个算法不但很快，而且非常准确。',pinyin:'Zhège suànfǎ bùdàn hěn kuài, érqiě fēicháng zhǔnquè.'},
   {id:'ds-s4',tag:'STEM · Chemistry',en:'Temperature has a strong effect on the speed of the reaction.',zh:'温度对反应速度有很大影响。',pinyin:'Wēndù duì fǎnyìng sùdù yǒu hěn dà yǐngxiǎng.'},
   {id:'ds-s5',tag:'STEM · Math',en:'Please find the derivative of this function when x equals two.',zh:'请计算当 x 等于二时这个函数的导数。',pinyin:'Qǐng jìsuàn dāng x děngyú èr shí zhège hánshù de dǎoshù.'},
   {id:'ds-s6',tag:'STEM · Physics',en:'First check the circuit, then measure the voltage across the resistor.',zh:'先检查电路，再测量电阻两端的电压。',pinyin:'Xiān jiǎnchá diànlù, zài cèliáng diànzǔ liǎngduān de diànyā.'},
   {id:'ds-s7',tag:'STEM · Shared',en:'The reason the experiment succeeded is that we controlled every variable carefully.',zh:'实验之所以成功，是因为我们认真控制了每一个变量。',pinyin:'Shíyàn zhīsuǒyǐ chénggōng, shì yīnwèi wǒmen rènzhēn kòngzhì le měi yīgè biànliàng.'},
   {id:'ds-s8',tag:'STEM · Chemistry',en:'Add ten millilitres of solution into the test tube and shake gently.',zh:'将十毫升溶液加入试管，然后轻轻摇匀。',pinyin:'Jiāng shí háoshēng róngyè jiārù shìguǎn, ránhòu qīngqīng yáoyún.'}
  ]
 };

 function shuffle(list,rng=Math.random){
  const copy=[...list];
  for(let i=copy.length-1;i>0;i--){
   const j=Math.floor(rng()*(i+1));
   [copy[i],copy[j]]=[copy[j],copy[i]];
  }
  return copy;
 }

 function bucketOf(word,memberships){
  const groups=memberships?.[word.id];
  if(groups&&groups.length)return 'g:'+groups[0];
  if(word.subjects&&word.subjects.length)return 's:'+word.subjects[0];
  if(word.level)return 'hsk:'+word.level;
  return 'src:'+(word.source||'other');
 }

 // Difficulty 1: 2 standard + 1 bonus (closely related — same bucket when possible)
 // Difficulty 2: 3 standard + 2 bonus (lightly mixed — 2 buckets when possible)
 // Difficulty 3: 4 standard + 2 bonus (wild — maximally unrelated buckets)
 const DIFF_CONFIG={
  1:{std:2,bonus:1,label:'Closely related words'},
  2:{std:3,bonus:2,label:'Lightly mixed topics'},
  3:{std:4,bonus:2,label:'Wild & unrelated mix'}
 };

 function pickRule(hskLevel,roundIndex,rng=Math.random){
  const lv=Math.max(1,Math.min(5,Number(hskLevel)||2));
  const pool=GRAMMAR[lv]||GRAMMAR[2];
  const connectors=pool.filter(r=>r.kind==='connector');
  const structures=pool.filter(r=>r.kind==='structure');
  // Automatic natural cycle: ~35% connector, ~35% structure, ~30% open/free round
  const slot=(roundIndex??Math.floor(rng()*10))%10;
  if(slot===2||slot===6||slot===9)return {kind:'free',hskLevel:lv};
  const chosen=(slot%2===0&&connectors.length)?connectors:structures;
  const item=chosen[Math.floor(rng()*chosen.length)]||pool[0];
  return {...item,hskLevel:lv};
 }

 function generateRound({pool,hskLevel=2,difficulty=1,roundIndex=0,memberships={},rng=Math.random}){
  const diff=Math.max(1,Math.min(3,Number(difficulty)||1));
  const cfg=DIFF_CONFIG[diff];
  const valid=pool.filter(w=>w&&w.h&&w.m&&/\p{Script=Han}/u.test(w.h));
  if(!valid.length)return null;

  const byBucket=new Map();
  for(const w of valid){
   const b=bucketOf(w,memberships);
   if(!byBucket.has(b))byBucket.set(b,[]);
   byBucket.get(b).push(w);
  }
  const bucketKeys=shuffle([...byBucket.keys()],rng);
  const totalNeeded=cfg.std+cfg.bonus;
  const chosen=[];
  const usedIds=new Set();
  const addWord=w=>{if(w&&!usedIds.has(w.id)){usedIds.add(w.id);chosen.push(w);}};

  if(diff===1){
   // Prefer one cohesive bucket so words relate naturally
   const bestBucket=bucketKeys.find(k=>byBucket.get(k).length>=totalNeeded)||bucketKeys[0];
   for(const w of shuffle(byBucket.get(bestBucket),rng)){
    addWord(w);if(chosen.length>=totalNeeded)break;
   }
  }else if(diff===2){
   // Blend from up to 2 buckets
   const pair=bucketKeys.slice(0,2);
   const queues=pair.map(k=>shuffle(byBucket.get(k),rng));
   let idx=0;
   while(chosen.length<totalNeeded&&queues.some(q=>q.length)){
    const q=queues[idx%queues.length];
    if(q.length)addWord(q.shift());
    idx++;
   }
  }else{
   // Maximize unrelatedness: round-robin across distinct buckets
   const queues=bucketKeys.map(k=>shuffle(byBucket.get(k),rng));
   let idx=0;
   while(chosen.length<totalNeeded&&queues.some(q=>q.length)){
    const q=queues[idx%queues.length];
    if(q.length)addWord(q.shift());
    idx++;
   }
  }

  // Top up from remaining valid pool if needed
  if(chosen.length<totalNeeded){
   for(const w of shuffle(valid,rng)){
    addWord(w);if(chosen.length>=totalNeeded)break;
   }
  }

  const ling=scope.HanziPocketLinguistics;
  const mapWord=w=>({
   id:w.id,
   hanzi:w.h,
   pinyin:w.p,
   en:ling?ling.shortEnglish(w.m):String(w.m).split(/[;,]/)[0].trim()
  });

  const standardWords=chosen.slice(0,Math.min(cfg.std,chosen.length)).map(mapWord);
  const bonusWords=chosen.slice(standardWords.length,standardWords.length+cfg.bonus).map(mapWord);

  return {
   id:'soup-'+Date.now()+'-'+Math.floor(rng()*1e5),
   hskLevel:Math.max(1,Math.min(5,Number(hskLevel)||2)),
   difficulty:diff,
   diffLabel:cfg.label,
   standardWords,
   bonusWords,
   rule:pickRule(hskLevel,roundIndex,rng)
  };
 }

 function generateDailySentence(topic='hsk',recent=[],rng=Math.random){
  const avoid=new Set(recent);
  const key=topic==='stem'?'stem':'hsk';
  // Mix curated bank + HPListening dynamic sentence generator for endless variety
  const candidates=[];
  for(const item of BUILTIN_SENTENCES[key])candidates.push(item);
  if(scope.HPListening?.generate){
   for(let i=0;i<3;i++){
    try{
     const g=scope.HPListening.generate(key==='stem'?'stem':'everyday',recent,rng);
     candidates.push({id:'gen-'+g.text,tag:key==='stem'?'STEM · Auto':'HSK · Auto',en:g.answer,zh:g.text,pinyin:g.pinyin});
    }catch{/* Ignore */}
   }
  }
  const fresh=candidates.filter(c=>!avoid.has(c.zh));
  const list=fresh.length?fresh:candidates;
  return list[Math.floor(rng()*list.length)];
 }

 scope.HanziPocketSoup=Object.freeze({
  GRAMMAR,
  DIFF_CONFIG,
  BUILTIN_SENTENCES,
  pickRule,
  generateRound,
  generateDailySentence
 });
})(typeof window==='undefined'?globalThis:window);
