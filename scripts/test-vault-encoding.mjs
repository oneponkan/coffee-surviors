// Existing AES vault bytes must survive the same base64 format at large sizes.
import './native-host.mjs';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
process.on('uncaughtException',error=>{console.error(error.name+': '+error.message);process.exit(1)});
const root=resolve(import.meta.dirname,'..'),file=resolve(root,'var/vault-encoding-engine.mjs');
writeFileSync(file,readFileSync(resolve(root,'native-engine.mjs'),'utf8').replaceAll('"./client/build/','"../client/build/')+'\nexport const vaultEncodingQA={encode:Fx,decode:zx};\n');
const {vaultEncodingQA:q}=await import(pathToFileURL(file));
for(const length of [0,1,256,40000,200000,900000]){
  const bytes=Uint8Array.from({length},(_,i)=>(i*37+11)%256),encoded=q.encode(bytes);
  assert.equal(encoded,Buffer.from(bytes).toString('base64'));
  assert.deepEqual(q.decode(encoded),bytes);
}
console.log('PASS: original vault base64 format, 0–900000 bytes exact round trip');
process.exit(0);
