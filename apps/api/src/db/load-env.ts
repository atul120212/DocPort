import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';

let dir = process.cwd();
for (let i = 0; i < 5 && !process.env.VERCEL; i++) {
  const candidate = path.join(dir, '.env');
  if (fs.existsSync(candidate)) {
    dotenv.config({ path: candidate, override: false });
  }
  const parent = path.dirname(dir);
  if (parent === dir) break;
  dir = parent;
}
