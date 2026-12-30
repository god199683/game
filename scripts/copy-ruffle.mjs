import fs from 'node:fs';
import path from 'node:path';

const srcDir = path.resolve('node_modules/@ruffle-rs/ruffle');
const dstDir = path.resolve('public/ruffle');

fs.mkdirSync(dstDir, { recursive: true });

for (const file of fs.readdirSync(srcDir)) {
  if (file.endsWith('.js') || file.endsWith('.wasm')) {
    fs.copyFileSync(path.join(srcDir, file), path.join(dstDir, file));
  }
}
console.log('Copied Ruffle runtime assets to public/ruffle');
