// Resolve paths created by the preserved runtime, rather than duplicate item IDs.
import './native-host.mjs';
import {di as runItems} from '../client/build/soul_linker-B1Cg7XXW.js';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const source='client/build/soul_linker-B1Cg7XXW.js';
const items=Object.values(runItems).filter(item=>typeof item.img==='string');
assert.ok(items.length,'Preserved run item definitions were not loaded');
const paths=[...new Set(items.map(item=>'assets/'+item.img))].sort();
assert.ok(paths.every(path=>/^assets\/runitems\/[a-z0-9_]+\.png$/.test(path)));
process.stdout.write(JSON.stringify({paths,sources:{[source]:createHash('sha256').update(readFileSync(new URL('../'+source,import.meta.url))).digest('hex')}}));
process.exit(0);
