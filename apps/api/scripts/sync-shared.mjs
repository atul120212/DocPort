import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcRoot = path.resolve(__dirname, '../../../packages/shared/src');
const destRoot = path.resolve(__dirname, '../src/shared');

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name === '__tests__') continue;
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(s, d);
    } else if (entry.name.endsWith('.ts')) {
      fs.copyFileSync(s, d);
    }
  }
}

fs.rmSync(destRoot, { recursive: true, force: true });
copyDir(srcRoot, destRoot);
console.log('Synced packages/shared/src -> apps/api/src/shared');
