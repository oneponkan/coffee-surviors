"""Apply explicit loopback-only deployment adaptations to the preserved build."""
from pathlib import Path
import re

ROOT=Path(__file__).resolve().parents[1]
client=ROOT/'client'
main=client/'build/main-BhDiOjbR.js'
source=(ROOT/'reference/main.js').read_text('utf8')
old='function Yc(){return ly===null&&(ly=o_.includes(i_(location.hostname))),ly}'
assert source.count(old)==1
source=source.replace(old,'function Yc(){return ["127.0.0.1","localhost","[::1]"].includes(location.hostname)||o_.includes(i_(location.hostname))}')
def patch_once(old,new):
    global source
    assert source.count(old)==1,old[:100]
    source=source.replace(old,new)
# The preserved browser's local automation trap spawns a boss ring and then
# forces death. Local debugging/accessibility tools must not alter gameplay.
patch_once('function Ea(a){Ch=!0;', 'function Ea(a){if(localLoopbackNoTrap())return;Ch=!0;')
patch_once('function s6(){try{', 'function s6(){if(localLoopbackNoTrap())return;try{')
patch_once('springTrap(){if(this.trapAt', 'springTrap(){if(localLoopbackNoTrap())return;if(this.trapAt')
source+='\nfunction localLoopbackNoTrap(){return ["127.0.0.1","localhost","[::1]"].includes(location.hostname)}\n'
# A large encrypted vault must not exceed the engine's function argument limit.
patch_once('const Fx=a=>btoa(String.fromCharCode(...a)),zx=',
           'const Fx=a=>{let text="";for(let offset=0;offset<a.length;offset+=32768)text+=String.fromCharCode(...a.subarray(offset,offset+32768));return btoa(text)},zx=')
patch_once('function qI(a){const e=', 'function qI(a){a={...a};localActivateSecond(a);const e=')
patch_once('function io(a){const e=', 'function io(a){if((a.stagesCleared??[]).includes("prt_castle"))localActivateSecond(a);const e=')
patch_once('c=!s.jobLvMin||a.jobLevel>=s.jobLvMin', 'c=!s.jobLvMin||a.jobLevel>=s.jobLvMin||(s.id==="prt_castle"&&Ie(a.job).rank===2)')
patch_once('h=!!s.storyOnly&&(!!a.promotion||', 'h=!!s.storyOnly&&(!!localSecondJobId(a)||')
patch_once('a.flatMap(s=>s.promotion?[s.promotion]:[])', 'a.flatMap(s=>localSecondJobId(s)?[localSecondJobId(s)]:[])')
patch_once('a.filter(s=>s.record.runs>0).map(s=>s.job)', 'a.filter(s=>s.record.runs>0).map(s=>Ie(s.job).base??s.job)')
patch_once('...a.map(s=>s.jobLevel)', '...a.map(s=>Math.max(s.jobLevel,s.localSecondJob?.baseJobLevel??0))')
patch_once('jobLevelsGained:a.jobLevel-r', 'jobLevelsGained:Math.max(0,a.jobLevel-r)')
patch_once('talentPoints:rk(a.jobLevel)-rk(r)', 'talentPoints:Math.max(0,rk(a.jobLevel)-rk(r))')
patch_once('return t!=null&&t.promotion?Ta(Ie(t.promotion),t.look.gender):null', 'const job=t?.promotion??(this.g.classDef.rank===2?this.g.classDef.id:null);return job?Ta(Ie(job),t.look.gender):null')
patch_once('if(t.reward&&!a.promotion&&', 'if(t.reward&&!localSecondJobId(a)&&')
# GETs and transaction receipts can finish out of order just like save replies.
patch_once('function Qo(a,e,t){return(se==null?void 0:se.id)!==a?!1:',
           'function Qo(a,e,t){return(se==null?void 0:se.id)!==a||!Number.isSafeInteger(e)||e<0||e<Wt(a).rev?!1:')
patch_once('if(y.status===409&&(wd=[]),y.status===409){',
           'if(y.status===409&&(wd=[]),y.status===409){console.warn("coffee-save-conflict",{version:"save-order-2",code:y.code,wid:f.wid,baseRev:f.rev,localRev:Wt(t.id).rev,serverRev:y.body.rev});')
# Keep the entire original save intent when delivery has an unknown result.
# Replaying the existing receipt is safe; a new wid with its old revision is not.
patch_once('let vd=null,Xw=!1,wd=[];', 'let vd=null,Xw=!1,wd=[],localSaveRetry=null;')
patch_once('if(ka!=null&&ka.ended&&!a||e&&Date.now()<$y)return Promise.resolve();const t=se,s=Wc()',
           'if(ka!=null&&ka.ended&&!a||e&&Date.now()<$y)return Promise.resolve();if(localSaveRetry){const account=se;return localSaveRetry().then(reply=>{if(reply&&se===account&&!localSaveRetry)return Ys(a,e)})}const t=se,s=Wc()')
patch_once('return vd=et("PUT","save",f,a&&g).then(y=>{var v;if(se!==t)return;',
           'const localSend=()=>vd=et("PUT","save",f,a&&g).then(y=>{var v;if(se!==t)return;localSaveRetry=null;if(y.rev<Wt(t.id).rev)return y;')
patch_once('y.doc&&Qo(t.id,y.rev,y.doc)}).catch(y=>', 'y.doc&&Qo(t.id,y.rev,y.doc);return y}).catch(y=>')
patch_once('}).catch(y=>{if(se===t&&(!(y instanceof Ot)||y.status>=500)',
           '}).catch(y=>{if(se===t&&y instanceof Ot&&y.status<500)localSaveRetry=null;if(se===t&&(!(y instanceof Ot)||y.status>=500)')
patch_once('}).finally(()=>vd=null),vd}', '}).finally(()=>vd=null);localSaveRetry=localSend;return localSend()}')
patch_once('function pf(a){', 'function pf(a){localSaveRetry=null;')
patch_once('function Zo(){', 'function Zo(){localSaveRetry=null;')
patch_once('function q3(a,e){const t=St[e],s=[];',
           'function q3(a,e){const offered=localStoryRewards(a,e);if(offered!==null)return offered;const t=St[e],s=[];')
patch_once('rev:y.rev,sent:n,claim:', 'rev:y.rev,sent:localStorySent(s,y),claim:')
patch_once('if(n===o.sent)return o.claim&&Ua(t.id,{...o,claim:void 0}),Promise.resolve();',
           'if(n===o.sent&&!o.claim)return Promise.resolve();')
patch_once('g.onclick=()=>{const y=g.dataset.acc;if(Ho()<Wn||!N_(y))return;Lw(-Wn),H.ui("ef_coin",.5);',
           'g.onclick=async()=>{const y=g.dataset.acc;if(en()){g.disabled=true;try{await an({op:"petAccessory",pet:y})}catch(error){t=Fn(error.message);r();return}}else{if(Ho()<Wn||!N_(y))return;Lw(-Wn)}H.ui("ef_coin",.5);')
patch_once('if(s instanceof Ot&&s.status<500&&s.status!==429)return nh(a.key),mB',
           'if(s instanceof Ot&&s.status<500&&s.status!==429){const code=["clock","kills","bad","run","session","intent","authority"].includes(s.code)?s.code:"rejected";console.warn("coffee-loot-rejected",{version:"loot-summons-1",code});return nh(a.key),{...mB,localError:code}}')
patch_once('function u4(a){var n;const e=document.getElementById("go-server-loot");if(!e)return;',
           'function u4(a){var n;const e=document.getElementById("go-server-loot");if(!e)return;if(a?.localError){e.textContent="戰利品結算未完成（"+a.localError+"）。請保留此錯誤代碼並更新遊戲。";return;}')
patch_once('async function ml(){if(!se)return;const a=se,e=await et("GET","save");',
           'async function ml(){if(!se)return;if(localSaveRetry){await Ys(!0);if(localSaveRetry)return;}const a=se,e=await et("GET","save");')
# The tower is deferred, but eligibility still recognizes an actual second job.
patch_once('function Au(a){return!!a.promotion}', 'function Au(a){return!!a.promotion||(Ie(a.job).rank??1)>=2}')
patch_once('()=>{var he;Y&&Lw(-Y);for(const ce of Object.keys(t.talents))((he=It[ce])==null?void 0:he.job)===t.job&&delete t.talents[ce];delete t.spec,n(),Oh={reset:_},H.ui("ef_blessing",.3),Ja()}',
           'async()=>{try{await localResetSpecialization(t);n(),Oh={reset:_},H.ui("ef_blessing",.3),Ja()}catch(error){Re(P,Zs(error),[{label:d("Cerrar")}])}}')
source+='\n'+(ROOT/'scripts/second-jobs.js').read_text('utf8')
source+='\n'+(ROOT/'scripts/story-save.js').read_text('utf8')
# Story bosses enter the kill list before the final conversation awards victory.
patch_once('s&&((l=e.mvps)', 's&&(!s.story||e.win)&&((l=e.mvps)')
patch_once('async function Zw(a){const e=Date.now()+a;for(;;){if(!sh())return!0;if(Date.now()>=e)return!1;if(ka!=null&&ka.ended||await Ys(!1,!0),!sh())return!0;await new Promise(t=>window.setTimeout(t,Uw))}}',
           'async function Zw(a){return localWaitForSettlement(a)}')
choice='new Promise(I=>Re(d("Guardar partida"),"<p>"+d("No se ha podido guardar el botín de tu partida anterior. Si empiezas otra antes, se perdería.")+"</p>",[{label:d("Volver a la plaza"),run:()=>I(!1)},{label:d("Reintentar"),primary:!0,run:()=>I(!0)}]))'
patch_once(choice,'localChooseSaveAction()')
patch_once('...i?{run:i}:{},...r?{wipe:r}', '...i?{run:i,unfinishedStoryReceipt:1}:{},...r?{wipe:r}')
patch_once('return{ok:!0,sl:!1};const u=Wt(se.id);if(e&&u.run',
           'return{ok:!0,sl:!1};if(n&&!await localConfirmCharacter(se,n))return{ok:!1,sl:!1};const u=Wt(se.id);if(e&&u.run')
patch_once('&&a.id!=="dev"&&sh()){const A=document.querySelector', '&&a.id!=="dev"&&localSettlementPending()){const A=document.querySelector')
patch_once('localSaveRetry=null;if(y.rev<Wt(t.id).rev)', 'localSaveRetry=null;localSaveProblem=null;if(y.rev<Wt(t.id).rev)')
patch_once('if(se===t&&y instanceof Ot&&y.status<500)localSaveRetry=null;',
           'if(se===t&&y instanceof Ot&&y.status<500){localSaveRetry=null;if(i&&(y.status===400||y.status===403)){localSaveProblem={account:t,run:i,status:y.status,field:y.body?.field};$y=Date.now()+30000;}}')
patch_once('if(localSaveRetry){await Ys(!0);if(localSaveRetry)return;}',
           'if(localSaveRetry||sh()){await Ys(!0);if(localSaveRetry||sh())return;}')
# Resume a persisted reward as soon as the authoritative save is loaded,
# instead of relying on a later online event or the 30-second interval.
patch_once('Array.isArray(e.pending)&&e.pending.length&&Ww(e.pending))}',
           'Array.isArray(e.pending)&&e.pending.length&&Ww(e.pending)),se===a&&Wt(a.id).late&&Hb()}')
patch_once('async function uB(a,e){try{await Ys();const t=e.rk',
           'async function uB(a,e){try{await Ys();if(sh()||se!==a)return;const t=e.rk')
patch_once('try{await Ys();const s=await et("POST","op",{op:"loot"',
           'try{await Ys();if(se!==e)return null;if(sh()){if(localSettlementProblem()){localDeferSoloLoot(a);return {...mB,localSavePending:true}}throw new Error("pendingSettlement")}const s=await et("POST","op",{op:"loot"')
solo_body='{op:"loot",key:a.key,kills:a.kills,secs:a.secs,disc:a.disc,...a.dr?{dr:a.dr}:{},...a.pt?{pt:a.pt}:{},...a.mh?{mh:a.mh}:{},...a.gs?{gs:1}:{},...a.sk?{sk:a.sk}:{}}'
patch_once('const s=await et("POST","op",'+solo_body+')','const s=await et("POST","op",localSoloLootBody(a))')
source+='\nfunction localSoloLootBody(a){return '+solo_body+'}\n'
# Keep a complete, durable settlement before its first send. Checkpoint the
# acknowledged save revision too, so a page close cannot replay it as a new write.
patch_once('async function gB(a){const e=se;if(!e)return null;const t=',
           'async function gB(a){const e=se;if(!e)return null;localDeferSoloLoot(a);await Kw();if(se!==e)return null;const t=')
patch_once('const s=await et("POST","op",localSoloLootBody(a));',
           'await Kw();if(se!==e)return null;const s=await et("POST","op",localSoloLootBody(a));')
# A pending reward is not disposable merely because its local retry is old.
patch_once('if(Date.now()-e.at>dB)return nh(e.rk.key);', '')
patch_once('const t=e.rk,s=await et("POST","op",{op:"loot",key:t.key', 'const t=e.rk,s=await et("POST","op",e.localLootBody??{op:"loot",key:t.key')
patch_once('n&&(n.gear.length||n.cards.length||n.eggs.length)&&!s.again&&Ww',
           'n&&(n.gear.length||n.cards.length||n.eggs.length)&&(!s.again||!!e.localLootBody)&&Ww')
patch_once('if(a?.localError){e.textContent=', 'if(a?.localSavePending){e.textContent=d("Guardando la partida anterior…");return}if(a?.localError){e.textContent=')
patch_once('const t=se;await Ys();try{const s=await et("POST","op",a);',
           'const t=se;await Ys();if(se!==t||sh())throw new Error(d("Guardando la partida anterior…"));try{const s=await et("POST","op",a);')
prefix='async function et(a,e,t,s=!1){if(!Yc())throw new Error("host");'
assert source.count(prefix)==1
source=source.replace(prefix,prefix+'let localOperationKey=null;if((e==="op"||e.startsWith("endless/"))&&t&&!["loot","tick","runstate"].includes(t.op)&&["127.0.0.1","localhost"].includes(location.hostname)){const k="local-operation:"+e+":"+JSON.stringify(t);localOperationKey=k;let id=sessionStorage.getItem(k);if(!id){id=crypto.randomUUID();sessionStorage.setItem(k,id)}t={...t,wid:id};}')
reply='if(!o.ok)throw new Ot(o.status,i);return i}'
assert source.count(reply)==1
source=source.replace(reply,'if(localOperationKey&&(o.ok||o.status<500))sessionStorage.removeItem(localOperationKey);'+reply)
patch_once(prefix,prefix+'const localRequestAccount=se;if(e==="run"&&St[t?.stage]?.story)t={...t,storyProtocol:1};')
patch_once('if(!o.ok)throw new Ot(o.status,i);return i}',
           'if(!o.ok)throw new Ot(o.status,i);if(e==="run")localCaptureStoryOffer(localRequestAccount,t,i);return i}')
source+='\nexport const preservedRules={items:Ae,monsters:Xe,stages:St,story:We,prices:cb,weaponPrice:xl,drops:qi,cardDrops:og,petDrops:$n,qualities:Ue,gearCap:Nl(1)};export const preservationFunctions={refine:__.toString(),refineOre:db.toString(),dropRate:sy.toString(),quality:PE.toString(),affixes:wh.toString()};\n'
main.parent.mkdir(exist_ok=True)
main.write_text(source,'utf8')
start=source.rindex('$V().catch(')
end=source.index(';export{',start)
native=(source[:start]+'Promise.resolve()'+source[end:]).replace('from"./','from"./client/build/')
native+='\n'+(ROOT/'scripts/native-api.js').read_text('utf8')
native=native.replace('this.world3d=new OE(this.map,document.getElementById("stage"))','this.world3d=new NativeWorld(this.map)')
native=native.replace('this.ambient=new LT(this.map),this.mapEffects=new hN(this.map)','this.ambient=new NativeWorld(this.map),this.mapEffects=new NativeWorld(this.map)')
native=native.replace('this.player=new Hu(t,s)','this.player=new NativeAvatar(t,s)')
native+='\n'+(ROOT/'scripts/native-simulation-api.js').read_text('utf8')
(ROOT/'native-engine.mjs').write_text(native,'utf8')
html=(ROOT/'reference/index.html').read_text('utf8')
html=re.sub(r'<link[^>]*href="https://fonts\.[^"]*"[^>]*>','',html)
html=html.replace('<title>','<meta name="local-build" content="9742f92f6"><title>')
(client/'index.html').write_text(html,'utf8')
(client/'status.json').write_text('{"state":"ok"}','utf8')
(client/'sw.js').write_text("self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));",'utf8')
print('Prepared official build 9742f92f6 for loopback deployment')
