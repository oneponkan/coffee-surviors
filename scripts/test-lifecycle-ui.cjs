// Full disposable player lifecycle with real UI, offline browser and lost responses.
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
    const api=[],errors=[],runs=[];
    await page.addLocatorHandler(page.getByRole('button',{name:'現在不要',exact:true}),b=>b.click());
    const dialogs=[];const watch=p=>{p.on('pageerror',e=>errors.push(e.message));p.on('dialog',async d=>{dialogs.push(d.message());await d.dismiss()})};watch(page);
    page.on('request',r=>{
      if(r.url().endsWith('/api/run')){const b=r.postDataJSON();runs.push({stage:b.stage,charProvided:typeof b.char==='string',keys:Object.keys(b)})}
      if(r.url().endsWith('/api/save')&&r.method()==='PUT')fs.writeFileSync(path.resolve(__dirname,'../var/character-entry-save-request.json'),r.postData());
    });
    page.on('response',async r=>{if(r.url().includes('/api/')){let error;try{error=(await r.json()).error}catch{}api.push({path:new URL(r.url()).pathname,method:r.request().method(),status:r.status(),error})}});
    const registered=await page.request.post(new URL('/api/register',url).href,{data:{name,password,doc:{}}});
    assert.equal(registered.status(),200);
    const moduleBody=fs.readFileSync(path.resolve(__dirname,'../client/build/main-BhDiOjbR.js'),'utf8')+'\nexport const lootQA={summon:g=>{const boss=g.spawnBoss("dragon_fly",g.player.x+200,g.player.y);Sc.dragon_fly.find(a=>_h.get(a.run)==="chonchon").run(g,boss,{})},seed:ew,game:()=>X,finish:Ac,save:Ys,doc:Wc,meta:()=>Wt(se.id),token:()=>se.token,refresh:ml,pending:()=>!!localSaveRetry,pauseAuto:()=>{$y=Number.MAX_SAFE_INTEGER},trapState:()=>({flag:Ch,at:X.trapAt,count:X.enemies.filter(e=>e.trap).length}),probeTrap:()=>{Ea("headless");X.springTrap();KR(Gr,`${Date.now()+60000}|t19|${Go}`);s6();Lb(Gr)},protect:(uid,value)=>{const c=js()[0],item=c.inventory.find(i=>i.uid===uid);if(!item)throw new Error("missing QA item");item.safe=value;io(c)},logout:Zo};';const instrument=p=>p.route('**/build/main-BhDiOjbR.js',r=>r.fulfill({contentType:'text/javascript',body:moduleBody}));await instrument(page);await page.goto(url);await page.getByRole('button',{name:'我已有帳號',exact:true}).click();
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
    await page.evaluate(()=>lootQA.probeTrap());
    assert.deepEqual(await page.evaluate(()=>lootQA.trapState()),{flag:false,at:-1,count:0},'Local detector/current and persisted flags must not spawn punishment mobs');
    const offlineTimer=await page.locator('#timer').innerText();
    await context.setOffline(true);await page.waitForTimeout(1400);
    assert.notEqual(await page.locator('#timer').innerText(),offlineTimer,'Local combat must keep responding during disconnection');
    assert.equal((await snapshot()).rev,before.rev,'Offline browser must not commit a save');
    await page.screenshot({path:path.resolve(__dirname,'../var/lifecycle-offline-battle.png')});
    await context.setOffline(false);
    console.log('PASS: real login, new character, captain entry and responsive offline combat');
    let lostLoot=true,firstLoot,firstIntent;const lootRequests=[];
    await page.route('**/api/op',async route=>{
      const body=route.request().postDataJSON();if(body.op!=='loot')return route.continue();lootRequests.push(body);
      if(lostLoot){lostLoot=false;const response=await route.fetch();assert.equal(response.status(),200);firstLoot=await response.json();firstIntent=body;return route.abort('failed')}
      return route.continue();
    });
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
    const settled=page.waitForResponse(r=>r.url().endsWith('/api/op')&&r.request().postDataJSON()?.op==='loot',{timeout:45000});
    await page.evaluate(()=>lootQA.finish(true));const response=await settled;const receipt=await response.json();
    assert.equal(response.status(),200,JSON.stringify({error:receipt.error}));assert.ok(firstLoot.granted.gear.length>0);
    assert.ok(lootRequests.length>=2,'Lost loot response must retry');
    for(const attempt of lootRequests)assert.deepEqual(attempt,firstIntent,'Loot retry must preserve intent');
    assert.deepEqual(receipt.granted,firstLoot.granted,'Retry must reuse exactly the same items');
    await page.locator('#go-server-loot img').first().waitFor();await page.evaluate(()=>lootQA.save(true));
    let confirmed=await snapshot();const inventory=JSON.parse(confirmed.doc['account.v1']).inventory;
    for(const item of firstLoot.granted.gear)assert.deepEqual(inventory.find(i=>i.uid===item.uid),item);
    const uids=inventory.map(i=>i.uid);assert.equal(new Set(uids).size,uids.length);
    const replay=await page.request.post(new URL('/api/op',url).href,{headers:{'x-session':loginToken},data:firstIntent});assert.equal(replay.status(),200);assert.equal((await replay.json()).again,true);
    assert.deepEqual((await snapshot()).doc,confirmed.doc);
    await page.screenshot({path:path.resolve(__dirname,'../var/lifecycle-loot-confirmed.png')});
    console.log('PASS: committed loot response lost, original caller retried, one identical reward and receipt');
    await page.reload();await page.evaluate(async()=>window.lootQA=(await import('/build/main-BhDiOjbR.js')).lootQA);
    await page.waitForFunction(()=>lootQA.meta().sent.length>0);await page.evaluate(()=>lootQA.pauseAuto());
    assert.deepEqual(JSON.parse((await snapshot()).doc['account.v1']).inventory,inventory);
    const uid=firstLoot.granted.gear[0].uid;
    const beforeOfflineSave=await snapshot();await context.setOffline(true);
    await page.evaluate(uid=>lootQA.protect(uid,true),uid);await page.evaluate(()=>lootQA.save(true));
    assert.equal(await page.evaluate(()=>lootQA.pending()),true);assert.equal((await snapshot()).rev,beforeOfflineSave.rev);
    await context.setOffline(false);await page.evaluate(()=>lootQA.save(true));
    confirmed=await snapshot();assert.equal(confirmed.rev,beforeOfflineSave.rev+1);
    assert.equal(JSON.parse(confirmed.doc['account.v1']).inventory.find(i=>i.uid===uid).safe,true);
    assert.equal(await page.evaluate(()=>lootQA.pending()),false);
    console.log('PASS: browser fully offline before save, reconnect replay confirmed once and preserved edit');
    await page.evaluate(()=>lootQA.pauseAuto());let lostSaveCount=0;
    await page.route('**/api/save',async route=>{
      if(route.request().method()!=='PUT')return route.continue();const r=await route.fetch();assert.equal(r.status(),200);lostSaveCount++;return route.abort('failed');
    });
    await page.evaluate(uid=>lootQA.protect(uid,false),uid);await page.evaluate(()=>lootQA.save(true));
    assert.equal(await page.evaluate(()=>lootQA.pending()),true);const committed=await snapshot();
    assert.equal(committed.rev,confirmed.rev+1);assert.equal(JSON.parse(committed.doc['account.v1']).inventory.find(i=>i.uid===uid).safe,false);
    await page.close();page=await context.newPage();watch(page);await instrument(page);
    await page.goto(url);await page.evaluate(async()=>window.lootQA=(await import('/build/main-BhDiOjbR.js')).lootQA);
    await page.waitForFunction(()=>{try{return lootQA.meta().sent.length>0&&JSON.parse(lootQA.doc()['account.v1']).inventory.length>0}catch{return false}},{},{timeout:20000});
    await page.evaluate(()=>lootQA.refresh());await page.evaluate(()=>lootQA.save(true));
    const recovered=await snapshot();assert.deepEqual(recovered.doc,committed.doc,'Abrupt tab close must preserve committed rewards and edit');
    assert.equal(JSON.parse(await page.evaluate(()=>lootQA.doc()['account.v1'])).inventory.find(i=>i.uid===uid).safe,false);
    assert.equal(dialogs.length,0,'Own lost acknowledgement must not be called another device');
    assert.deepEqual(JSON.parse(recovered.doc['account.v1']).inventory.map(i=>i.uid).sort(),uids.slice().sort());
    await page.screenshot({path:path.resolve(__dirname,'../var/lifecycle-reconnected.png')});
    console.log('PASS: tab closed after committed save lost its response, reopened same browser with same save and no duplicated reward');
    const currentToken=await page.evaluate(()=>lootQA.token());
    assert.equal((await page.request.post(new URL('/api/logout',url).href,{headers:{'x-session':currentToken},data:{}})).status(),200);
    await page.evaluate(()=>lootQA.logout());await page.reload();await page.getByRole('button',{name:'我已有帳號',exact:true}).click();
    await page.locator('#sp-login [name=username]').fill(name);await page.locator('#sp-login [name=password]').fill(password);
    const logged=page.waitForResponse(r=>r.url().endsWith('/api/login'));await page.locator('#sp-login button[type=submit]').click();const finalLogin=await logged;assert.equal(finalLogin.status(),200);assert.deepEqual((await finalLogin.json()).doc,recovered.doc);
    assert.deepEqual(errors,[]);console.log('PASS: explicit logout and real UI login restore final character, inventory and flags; no browser exceptions');
    fs.writeFileSync(path.resolve(__dirname,'../var/lifecycle-ui-result.json'),JSON.stringify({pass:true,lootAttempts:lootRequests.length,lostSaveAttempts:lostSaveCount,gear:firstLoot.granted.gear.length,dialogs:dialogs.length,pageErrors:errors.length,finalRevision:recovered.rev},null,2));
  }finally{await browser.close()}
})().catch(e=>{console.error(e.stack);process.exit(1)});
