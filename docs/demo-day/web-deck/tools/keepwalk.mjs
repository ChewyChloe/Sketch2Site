// Keeps only the walk clip in the character file (the deck poses every other gesture itself).
import { NodeIO } from '@gltf-transform/core';
import { prune } from '@gltf-transform/functions';
const io = new NodeIO(), doc = await io.read(process.argv[2]);
doc.getRoot().listAnimations().filter(a => a.getName() !== 'walk').forEach(a => { a.listChannels().forEach(c => c.dispose()); a.listSamplers().forEach(s => s.dispose()); a.dispose(); });
await doc.transform(prune());
await io.write(process.argv[3], doc);
