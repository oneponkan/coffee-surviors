// Server-offered quest rewards remain previews until the normal save commits.
function localStoryRewards(character,stage) {
  if(!se||Tt())return null;
  const meta=Wt(se.id),offer=meta.storyOffer;
  if(!meta.run||!offer||offer.run!==meta.run||offer.stage!==stage||offer.char!==character.id)return null;
  return structuredClone(offer.offers);
}
function localCaptureStoryOffer(account,body,reply) {
  if(!account||se!==account||!St[body?.stage]?.story)return;
  if(reply.storyOffersVersion!==1||!Array.isArray(reply.storyOffers))throw new Ot(503,{error:'storyVersion'});
  const meta=Wt(account.id);
  if(body.key&&meta.runKey!==body.key)return;
  Ua(account.id,{...meta,storyOffer:{run:reply.run,stage:body.stage,char:body.char,offers:reply.storyOffers}});
}
function localStorySent(submitted,reply) {
  if(reply.unfinishedStory){
    const {character,stage,removeAchievement}=reply.unfinishedStory;
    const repair=doc=>{
      const next={...doc},characters=JSON.parse(next['characters.v1']);
      const owner=characters.find(c=>c.id===character);
      if(owner?.stagesCleared?.includes(stage)){
        owner.stagesCleared=owner.stagesCleared.filter(id=>id!==stage);
        next['characters.v1']=JSON.stringify(characters);
      }
      if(removeAchievement&&next['achievements.v1']){
        const achievements=JSON.parse(next['achievements.v1']);
        if(achievements.stages?.includes(stage)&&!characters.some(c=>c.stagesCleared?.includes(stage))){
          achievements.stages=achievements.stages.filter(id=>id!==stage);
          next['achievements.v1']=JSON.stringify(achievements);
        }
      }
      return next;
    };
    Fu(repair(Wc()));
    return JSON.stringify(repair(submitted));
  }
  if(!Array.isArray(reply.storyItems)||!reply.storyItems.length)return JSON.stringify(submitted);
  const items=new Map(reply.storyItems.map(item=>[item.uid,item]));
  const original=new Map(JSON.parse(submitted['account.v1']).inventory.map(item=>[item.uid,item]));
  const replace=(doc,preserveEdits=false)=>{
    const next={...doc},account=JSON.parse(next['account.v1']);
    account.inventory=account.inventory.map(item=>{
      if(!items.has(item.uid))return item;
      const confirmed=structuredClone(items.get(item.uid)),before=original.get(item.uid)??{};
      if(preserveEdits)for(const field of ['isNew','safe'])if(item[field]!==before[field]){
        if(Object.hasOwn(item,field))confirmed[field]=item[field];else delete confirmed[field];
      }
      return confirmed;
    });
    next['account.v1']=JSON.stringify(account);return next;
  };
  // Preserve unrelated edits made while a legacy reward was being confirmed.
  Fu(replace(Wc(),true));
  return JSON.stringify(replace(submitted));
}

let localSaveProblem=null;
async function localConfirmCharacter(account,id){
  const confirmed=()=>{
    if(se!==account)return false;
    const sent=Wt(account.id).sent;
    return !!sent&&JSON.parse(JSON.parse(sent)['characters.v1']??'[]').some(c=>c.id===id);
  };
  if(confirmed())return true;
  // An earlier write may already be in flight without the newly created slot.
  if(vd)await vd;
  if(se===account&&!confirmed())await Ys();
  return confirmed();
}
function localDeferSoloLoot(operation){
  const meta=Wt(se.id);
  const previous=meta.late?.rk.key===operation.key?meta.late:null;
  Ua(se.id,{...meta,late:{
    at:previous?.at??Date.now(),stage:operation.stage,rk:previous?.rk??{key:operation.key},
    localLootBody:structuredClone(localSoloLootBody(operation))
  }});
}
function localSettlementPending(){
  return sh()||!!(se&&Wt(se.id).late?.rk?.key);
}
function localSettlementProblem(){
  return se&&localSaveProblem?.account===se&&localSaveProblem.run===Wt(se.id).claim?localSaveProblem:null;
}
async function localWaitForSettlement(limit){
  const deadline=Date.now()+limit;
  while(localSettlementPending()&&Date.now()<deadline){
    if(!sh()){
      Hb();
    }else if(!ka?.ended){
      let timer;
      try{
        await Promise.race([Ys(false,true),new Promise(resolve=>{
          timer=window.setTimeout(resolve,Math.max(0,deadline-Date.now()));
        })]);
      }finally{window.clearTimeout(timer)}
      if(!localSettlementPending())return true;
      if(localSettlementProblem())return false;
    }
    const remaining=deadline-Date.now();
    if(remaining>0)await new Promise(resolve=>window.setTimeout(resolve,Math.min(Uw,remaining)));
  }
  return !localSettlementPending();
}
function localChooseSaveAction(){
  return new Promise(resolve=>{
    const problem=localSettlementProblem();
    const field=typeof problem?.field==='string'&&/^[a-zA-Z0-9.]{1,48}$/.test(problem.field)?' · '+problem.field:'';
    const detail=problem?' (HTTP '+problem.status+field+')':'';
    Re(d("Guardar partida"),"<p>"+d("No se ha podido guardar el botín de tu partida anterior. Si empiezas otra antes, se perdería.")+detail+"</p>",[
      {label:d("Volver a la plaza"),run:()=>resolve(false)},
      {label:d("Reintentar"),primary:true,run:()=>{$y=0;resolve(true)}}
    ]);
    ad().then(()=>resolve(false));
  });
}
