// Derive fixtures from the original creator initialization and validate actual grants.
import './native-host.mjs';
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import * as rules from '../client/build/soul_linker-B1Cg7XXW.js';
import {execFileSync} from 'node:child_process';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
mkdirSync(resolve(root,'var'),{recursive:true});
const source=readFileSync(resolve(root,'native-engine.mjs'),'utf8').replaceAll('"./client/build/','"'+pathToFileURL(resolve(root,'client/build')).href+'/');
const modulePath=resolve(root,'var/starter-engine.mjs');
writeFileSync(modulePath,source+'\nexport const starterQA={RI,js,ng,Fu,Wc};\n');
const {starterQA:p,nativeTransaction}=await import(pathToFileURL(modulePath));
const fixtures=[];
for(const job of rules.J)for(const gender of ['m','f']){
  const c={...p.RI(job.id,false),id:'starter-'+job.id+'-'+gender,name:'Starter QA',job:job.id,slot:0,
    look:{gender,hair:1,hairColor:0,cloth:0},starterGiven:false};
  const before={},initial={'characters.v1':JSON.stringify([c]),'account.v1':JSON.stringify({inventory:[],cards:{},kafra:0,materials:{},unlocks:[]})};
  p.ng(1);p.Fu(initial);p.js();const after=p.Wc();
  const items=JSON.parse(after['account.v1']).inventory;
  assert.ok(items.length);assert.ok(items.every(item=>item.owner===c.id));
  assert.equal(nativeTransaction(before,{op:'secondJobsValidate',next:after}).ok,true,job.id+'/'+gender);
  fixtures.push({job:job.id,gender,before,after});
}
assert.equal(fixtures.length,18);
writeFileSync(resolve(root,'var/starter-projections.json'),JSON.stringify(fixtures));
// Run the genuine previous validator over the normal pipe for mixed-version checks.
const currentApi=readFileSync(resolve(root,'scripts/native-api.js'),'utf8').replaceAll('\r\n','\n');
const oldApi=execFileSync('git',['show','d5f62828e0ecf0994a880bba2ffe0443002394e6:scripts/native-api.js'],{cwd:root,encoding:'utf8'});
let compatibleSource=readFileSync(resolve(root,'native-engine.mjs'),'utf8').replaceAll('\r\n','\n');
assert.ok(compatibleSource.includes(currentApi));
compatibleSource=compatibleSource.replace(currentApi,oldApi).replaceAll('"./client/build/','"../client/build/');
writeFileSync(resolve(root,'var/starter-compat-engine.mjs'),compatibleSource);
const bridge=readFileSync(resolve(root,'scripts/native-ledger.mjs'),'utf8').replace("import('../native-engine.mjs')","import('./starter-compat-engine.mjs')");
assert.ok(bridge.includes("import('./starter-compat-engine.mjs')"));
writeFileSync(resolve(root,'var/starter-compat-bridge.mjs'),bridge);
console.log('PASS: actual starter initialization and grant validation for 9 jobs x 2 genders; fixtures generated');
process.exit(0);
