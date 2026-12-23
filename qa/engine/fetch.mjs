import {createHash} from 'node:crypto';
import {mkdir, writeFile} from 'node:fs/promises';

export const assets = {
  js: ['2ecba87750dc4dbd47085c1975610980f0cedba87ebab2e47a91f43ba5c3404c', 28360],
  wasm: ['ee4f115bdb2d32cadf96cada104a05b5ec257d7ad6f57582190b49bc71f096de', 1845971],
};
export const stem = 'stockfish-19-lite-single';
const base = 'https://github.com/nmrugg/stockfish.js/releases/download/v19.0.2/';
const directory = new URL('./assets/', import.meta.url);
await mkdir(directory, {recursive: true});
for (const [ext, [expectedHash, size]] of Object.entries(assets)) {
  const filename = stem + '.' + ext;
  const response = await fetch(base + filename, {signal: AbortSignal.timeout(60000)});
  if (!response.ok) throw new Error(filename + ': HTTP ' + response.status);
  const data = Buffer.from(await response.arrayBuffer());
  const hash = createHash('sha256').update(data).digest('hex');
  if (data.length !== size || hash !== expectedHash) throw new Error(filename + ': integrity mismatch');
  await writeFile(new URL(filename, directory), data);
  console.log(filename, data.length, hash);
}
