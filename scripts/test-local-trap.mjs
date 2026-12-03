// Local punishment trap stays inert, including a direct call to springTrap.
import './native-host.mjs';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=resolve(import.meta.dirname,'..');
const source=readFileSync(resolve(root,'native-engine.mjs'),'utf8').replaceAll('"./client/build/','"../client/build/');
const file=resolve(root,'var/local-trap-engine.mjs');
writeFileSync(file,source+'\nexport const localTrapQA={disabled:localLoopbackNoTrap,flag:Ea,restore:s6,reset:()=>{Ch=false;is.length=0},current:()=>Ch,spring:Is.prototype.springTrap};\n');
const {localTrapQA:q}=await import(pathToFileURL(file));
for(const host of ['127.0.0.1','localhost','[::1]']){
  location.hostname=host;q.reset();assert.equal(q.disabled(),true);q.flag('headless');q.restore();assert.equal(q.current(),false);
  const game={trapAt:-1,trapShotAt:-1};q.spring.call(game);assert.deepEqual(game,{trapAt:-1,trapShotAt:-1});
}
location.hostname='example.invalid';q.reset();assert.equal(q.disabled(),false);q.flag('headless');assert.equal(q.current(),true);
console.log('PASS: loopback detection/restore/direct trap are inert; non-loopback gate remains unchanged');
process.exit(0);
