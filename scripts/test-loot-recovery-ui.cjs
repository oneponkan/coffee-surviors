// Real new-character entry, using an isolated empty account and normal UI creation.
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('../var/qa/node_modules/playwright');
(async()=>{
  const url=process.env.COFFEE_UI_URL;
  assert.ok(url&&process.env.COFFEE_ISOLATED_TEST==='1','Requires a disposable UI service');
  const name='entryqa'+crypto.randomBytes(4).toString('hex'),password=crypto.randomBytes(16).toString('hex');
  const characterName='Entry'+crypto.randomBytes(4).toString('hex');
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    const context=await browser.newContext({viewport:{width:1480,height:1050},locale:'zh-TW'});let page=await context.newPage();
    const api=[],errors=[],runs=[],dialogs=[];
    await page.addLocatorHandler(page.getByRole('button',{name:'現在不要',exact:true}),b=>b.click());
    page.on('pageerror',e=>errors.push(e.stack));
    page.on('request',r=>{
      if(r.url().endsWith('/api/run')){const b=r.postDataJSON();runs.push({stage:b.stage,charProvided:typeof b.char==='string',keys:Object.keys(b)})}
      if(r.url().endsWith('/api/save')&&r.method()==='PUT')fs.writeFileSync(path.resolve(__dirname,'../var/character-entry-save-request.json'),r.postData());
    });
    page.on('response',async r=>{if(r.url().includes('/api/')){let error;try{error=(await r.json()).error}catch{}api.push({path:new URL(r.url()).pathname,method:r.request().method(),status:r.status(),error})}});
    const registered=await page.request.post(new URL('/api/register',url).href,{data:{name,password,doc:{}}});
    assert.equal(registered.status(),200);
    const moduleBody=fs.readFileSync(path.resolve(__dirname,'../client/build/main-BhDiOjbR.js'),'utf8')+'\nexport const lootQA={summon:g=>{const boss=g.spawnBoss("dragon_fly",g.player.x+200,g.player.y);Sc.dragon_fly.find(a=>_h.get(a.run)==="chonchon").run(g,boss,{})},seed:ew,game:()=>X,finish:Ac,save:Ys,doc:Wc,write:Fu,meta:()=>Wt(se.id),token:()=>se.token,wait:Zw,pending:localSettlementPending,durable:async()=>{const value=R4(Bb(se.id));const[n,o]=value.split(".");const decoded=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:zx(n)},await YC(se.token),zx(o))));return {rev:decoded.meta.rev,claim:!!decoded.meta.claim,late:!!decoded.meta.late}},debug:()=>({recovering:rp,foreground:Gb,claim:sh(),retry:!!localSaveRetry,late:!!Wt(se.id).late,rev:Wt(se.id).rev}),agePending:async hours=>{const meta=Wt(se.id);Ua(se.id,{...meta,late:{...meta.late,at:Date.now()-hours*3600000}});await Kw()}};';const instrument=p=>p.route('**/build/main-BhDiOjbR.js',r=>r.fulfill({contentType:'text/javascript',body:moduleBody}));await instrument(page);await page.goto(url);await page.getByRole('button',{name:'我已有帳號',exact:true}).click();
    await page.locator('#sp-login [name=username]').fill(name);await page.locator('#sp-login [name=password]').fill(password);
    await page.locator('#sp-login button[type=submit]').click();
    await page.waitForFunction(()=>{const b=document.getElementById('sp-play');return b&&!b.disabled&&!b.textContent.includes('載入')},{},{timeout:45000});
    await page.locator('#sp-play').click();await page.getByRole('button',{name:'建立',exact:true}).click();
    if(process.env.COFFEE_CREATE_JOB_LABEL)await page.locator('#cc-jobs').getByRole('button',{name:process.env.COFFEE_CREATE_JOB_LABEL,exact:true}).click();
    if(process.env.COFFEE_CREATE_GENDER==='f')await page.getByRole('button',{name:'♀ 女性',exact:true}).click();
    await page.locator('#cc-name').fill(characterName);await page.locator('#cc-ok').click();await page.waitForTimeout(800);
    const start=page.getByRole('button',{name:'開始遊戲',exact:true});if(await start.isVisible())await start.click();
    await page.getByRole('button',{name:'與隊長交談 空格',exact:true}).waitFor({timeout:20000});
    await page.getByRole('button',{name:'與隊長交談 空格',exact:true}).click();
    await page.getByRole('button',{name:/普隆德拉原野/}).click();
    const started=page.waitForResponse(r=>r.url().endsWith('/api/run')&&r.request().method()==='POST',{timeout:15000}).catch(()=>null);
    await page.getByRole('button',{name:'出發',exact:true}).click();
    await page.getByRole('button',{name:'前往野外',exact:true}).click();
    const run=await started;
    if(!run){console.log('ENTRY_FAILURE',JSON.stringify({api,runs,errors}));await page.screenshot({path:path.resolve(__dirname,'../var/loot-entry-failure.png')})}
    assert.ok(run,'The departure UI did not send its run request');
    const reply=await run.json();assert.equal(run.status(),200,JSON.stringify({error:reply.error,api,runs}));
    await page.locator('#hud').waitFor({state:'visible',timeout:20000});
    await page.waitForFunction(()=>{const text=document.getElementById('timer')?.textContent;return text&&Number(text.split(':').at(-1))>=2},{},{timeout:20000});
    await page.evaluate(async()=>{window.lootQA=(await import('/build/main-BhDiOjbR.js')).lootQA});
    const loginToken=(await registered.json()).token;
    const snapshot=async()=>{const r=await page.request.get(new URL('/api/save',url).href,{headers:{'x-session':loginToken}});assert.equal(r.status(),200);return r.json()};
    const before=await snapshot();
    let release,entered;const blocked=new Promise(resolve=>release=resolve),reached=new Promise(resolve=>entered=resolve);let firstIntent,firstReceipt;const committedMode=process.env.COFFEE_LOOT_COMMITTED==='1';
    await page.route('**/api/op',async route=>{const b=route.request().postDataJSON();if(b.op!=='loot')return route.continue();firstIntent=b;if(committedMode){const r=await route.fetch();assert.equal(r.status(),200);firstReceipt=await r.json()}entered();await blocked;return route.abort('failed')});
    const battle=await page.evaluate(()=>{
      const g=lootQA.game();g.state='paused';g.player.dead=false;g.hp=g.stats.maxHp;g.time=5;lootQA.seed(12345);
      for(let i=0;i<3;i++){
        for(let j=0;j<100;j++){const e=g.spawnEnemy('poring',1,false,{x:g.player.x+100,y:g.player.y});if(e)g.killEnemy(e)}
        for(const id of ['eclipse','toad','dragon_fly','vocal','mastering']){const e=g.spawnBoss(id,g.player.x+200,g.player.y);if(e)g.killEnemy(e)}
      }
      // Execute the shipped dragon fly ability, then kill its real summons.
      lootQA.summon(g);for(const e of g.enemies)if(e.def.id==='chonchon'&&!e.killed)g.killEnemy(e);
      return {kills:Object.fromEntries(g.killsBy),drops:g.dropsOut()};
    });
    assert.equal(battle.kills.chonchon,6);assert.ok(Object.values(battle.drops).some(v=>v[0]>0),'Seeded original rate must produce gear');
    if(process.env.COFFEE_LOOT_LARGE_SAVE==='1')await page.evaluate(()=>{const doc=lootQA.doc();doc['run.v1.loot-recovery-large']=JSON.stringify({padding:'x'.repeat(400000)});lootQA.write(doc)});
    const outcome=process.env.COFFEE_LOOT_END||'win';assert.ok(['win','death','abandon'].includes(outcome));await page.evaluate(outcome=>lootQA.finish(outcome==='win',outcome==='abandon'),outcome);await reached;
    const waiting=await page.evaluate(()=>({pending:lootQA.pending(),fullIntent:!!lootQA.meta().late?.localLootBody}));console.log('PENDING_LOOT',JSON.stringify(waiting));
    try{
      assert.equal(waiting.pending,true,'Unconfirmed ordinary loot must block the next run');
      assert.equal(waiting.fullIntent,true,'The complete loot intent must survive closing the page');
      assert.equal(await page.evaluate(()=>lootQA.wait(250)),false,'Next stage must not start while loot is unconfirmed');
      assert.deepEqual(await page.evaluate(()=>lootQA.meta().late.localLootBody),firstIntent);
      const age=Number(process.env.COFFEE_LOOT_AGE_HOURS||0);if(age)await page.evaluate(hours=>lootQA.agePending(hours),age);
      // The queue must already be durable before the first network send.
      console.log('CHECKPOINT',JSON.stringify({disk:await page.evaluate(()=>lootQA.durable()),memory:await page.evaluate(()=>lootQA.debug()),serverRev:(await snapshot()).rev}));const closing=page.close();release();await closing;
      page=await context.newPage();await instrument(page);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',async d=>{dialogs.push(d.message());await d.dismiss()});page.on('response',async r=>{if(r.status()>=400&&r.url().includes('/api/'))console.log('RECOVERY_HTTP',r.status(),new URL(r.url()).pathname)});const recoveredIntents=[];
      await page.route('**/api/op',route=>{const b=route.request().postDataJSON();if(b.op==='loot')recoveredIntents.push(b);return route.continue()});
      const accepted=page.waitForResponse(r=>r.url().endsWith('/api/op')&&r.request().postDataJSON()?.op==='loot',{timeout:20000});
      await page.goto(url);await page.evaluate(async()=>window.lootQA=(await import('/build/main-BhDiOjbR.js')).lootQA);
      await page.waitForFunction(()=>lootQA.meta().sent.length>0);
      const restored=await page.evaluate(()=>lootQA.meta().late?.localLootBody);if(restored)assert.deepEqual(restored,firstIntent,'Reload must retain all original request fields');
      const reply=await accepted.catch(async e=>{console.log('RECOVERY_DEBUG',JSON.stringify({meta:await page.evaluate(()=>window.lootQA?.debug()??{moduleReset:true}),requests:recoveredIntents.length,errors}));throw e});assert.equal(reply.status(),200);const receipt=await reply.json();if(committedMode){assert.equal(receipt.again,true);assert.deepEqual(receipt.granted,firstReceipt.granted)}
      await page.waitForFunction(()=>!lootQA.pending());assert.deepEqual(recoveredIntents[0],firstIntent);
      const state=await snapshot(),inventory=JSON.parse(state.doc['account.v1']).inventory;if(process.env.COFFEE_LOOT_LARGE_SAVE==='1'){assert.ok(state.doc['run.v1.loot-recovery-large'].length>400000);assert.equal(await page.evaluate(()=>lootQA.doc()['run.v1.loot-recovery-large'].length),state.doc['run.v1.loot-recovery-large'].length)};
      for(const item of receipt.granted.gear)assert.deepEqual(inventory.find(i=>i.uid===item.uid),item);
      assert.deepEqual(JSON.parse(await page.evaluate(()=>lootQA.doc()['account.v1'])).inventory,inventory);
      const retry=await page.request.post(new URL('/api/op',url).href,{headers:{'x-session':loginToken},data:firstIntent});assert.equal(retry.status(),200);assert.equal((await retry.json()).again,true);
      assert.deepEqual((await snapshot()).doc,state.doc);
      await page.waitForFunction(()=>{const b=document.getElementById('sp-play');return b&&!b.disabled&&!b.textContent.includes('載入')},{},{timeout:45000});
      await page.locator('#sp-play').click();await page.locator('#npc-dialog .pending-loot').waitFor();assert.equal(await page.locator('#npc-dialog .pending-loot li').count(),receipt.granted.gear.length+receipt.granted.cards.length+receipt.granted.eggs.length);await page.locator('#npc-options button').click();
      await page.getByRole('button',{name:'開始遊戲',exact:true}).click();await page.getByRole('button',{name:'角色 C',exact:true}).click();await page.locator('#charpanel [data-tab=inv]').click();
      for(const item of receipt.granted.gear)await page.locator(`#charpanel .item-cell[data-uid="${item.uid}"]`).waitFor();
      await page.screenshot({path:path.resolve(__dirname,'../var/loot-recovery-backpack.png')});
      assert.equal(await page.evaluate(()=>lootQA.wait(500)),true);await page.locator('#cp-back').click();await page.getByRole('button',{name:'與隊長交談 空格',exact:true}).click();await page.getByRole('button',{name:/普隆德拉原野/}).click();const nextRun=page.waitForResponse(r=>r.url().endsWith('/api/run')).catch(()=>null);await page.getByRole('button',{name:'出發',exact:true}).click();await page.getByRole('button',{name:'前往野外',exact:true}).click({timeout:5000}).catch(async e=>{console.log('NEXT_ENTRY',JSON.stringify({buttons:await page.locator('button:visible').allTextContents(),pending:await page.evaluate(()=>lootQA.pending()),text:(await page.locator('body').innerText()).slice(-1400)}));await page.screenshot({path:path.resolve(__dirname,'../var/loot-next-entry-failed.png')});throw e});const next=await nextRun;assert.ok(next,'The actual departure did not send run');assert.equal(next.status(),200);await page.locator('#hud').waitFor({state:'visible'});
      assert.deepEqual(dialogs,[]);assert.deepEqual(errors,[]);console.log('PASS: '+outcome+', '+(committedMode?'committed receipt':'uncommitted loot')+' survived close/reconnect, actual backpack received one grant, and captain started next run');
    }finally{release()}
  }finally{await browser.close()}
})().catch(e=>{console.error(e.stack);process.exit(1)});
