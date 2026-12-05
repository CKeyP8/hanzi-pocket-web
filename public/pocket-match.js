(function(scope){
 'use strict';

 function shuffle(list,rng=Math.random){
  const a=[...list];
  for(let i=a.length-1;i>0;i--){
   const j=Math.floor(rng()*(i+1));
   [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
 }

 // Builds a fair 2-color Hanzi <-> Pinyin memory board.
 // Deduplicates BOTH Hanzi and normalized Pinyin so two homophones never create an unfair mismatch.
 function createBoard(pool,pairCount=6,rng=Math.random){
  const ling=scope.HanziPocketLinguistics;
  const chosen=[],seenH=new Set(),seenP=new Set();
  for(const w of shuffle(pool,rng)){
   if(!w||!w.h||!w.p||!/\p{Script=Han}/u.test(w.h))continue;
   const h=w.h.trim(),p=w.p.trim();
   const pKey=p.toLowerCase().replace(/\s+/g,'');
   if(seenH.has(h)||seenP.has(pKey))continue;
   seenH.add(h);seenP.add(pKey);
   chosen.push({
    id:w.id,
    h,
    p,
    m:ling?ling.shortEnglish(w.m):String(w.m??'').split(';')[0].trim()
   });
   if(chosen.length>=pairCount)break;
  }
  if(chosen.length<2)return null;

  const cards=[];
  for(const item of chosen){
   cards.push({uid:item.id+':h',pairId:item.id,kind:'hanzi',label:item.h,h:item.h,p:item.p,m:item.m});
   cards.push({uid:item.id+':p',pairId:item.id,kind:'pinyin',label:item.p,h:item.h,p:item.p,m:item.m});
  }
  return {
   pairs:chosen,
   cards:shuffle(cards,rng),
   flipped:[],
   matched:[],
   wrong:[],
   moves:0,
   lastMatched:null
  };
 }

 // Tap logic:
 // - Tapping a card of the SAME category as the currently flipped card swaps it cleanly WITHOUT counting a move.
 // - Tapping a card of the OTHER category counts as 1 move and checks for a match.
 function tapCard(board,uid){
  if(!board)return {status:'ignore'};
  const card=board.cards.find(c=>c.uid===uid);
  if(!card||board.matched.includes(card.pairId))return {status:'ignore'};
  if(board.flipped.includes(uid))return {status:'ignore'};

  if(board.flipped.length===0){
   board.flipped=[uid];
   return {status:'flipped',card};
  }

  const first=board.cards.find(c=>c.uid===board.flipped[0]);
  if(first&&first.kind===card.kind){
   // Same category: flip the first card back and show the newly tapped card — NOT a guessing attempt!
   board.flipped=[uid];
   return {status:'switched',card};
  }

  // Opposite category: this is an actual guessing attempt
  board.flipped=[first.uid,uid];
  board.moves++;
  if(first.pairId===card.pairId){
   board.matched.push(card.pairId);
   board.flipped=[];
   board.lastMatched={h:card.h,p:card.p,m:card.m};
   const completed=board.matched.length===board.pairs.length;
   return {status:completed?'won':'matched',pair:board.lastMatched};
  }

  board.wrong=[first.uid,uid];
  return {status:'miss'};
 }

 scope.HanziPocketMatch=Object.freeze({createBoard,tapCard});
})(typeof window==='undefined'?globalThis:window);
