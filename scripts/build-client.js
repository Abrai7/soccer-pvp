import * as esbuild from 'esbuild';
import { cpSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = join(__dirname, '..');
const outDir = join(rootDir, 'dist', 'client');

// Ensure output directory exists
mkdirSync(outDir, { recursive: true });

// Bundle client TypeScript with esbuild
await esbuild.build({
  entryPoints: [join(rootDir, 'src', 'client', 'client.ts')],
  bundle: true,
  outfile: join(outDir, 'client.js'),
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  sourcemap: true,
});

// Copy index.html to dist/client
cpSync(
  join(rootDir, 'src', 'client', 'index.html'),
  join(outDir, 'index.html')
);

console.log('Client build complete: dist/client/');
