import sharp from 'sharp';
import { readdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ballsDir = join(__dirname, '..', 'src', 'assets', 'balls');
const TARGET_SIZE = 500;

const files = readdirSync(ballsDir).filter(f => f.endsWith('.png'));

for (const file of files) {
  const filePath = join(ballsDir, file);
  const meta = await sharp(filePath).metadata();

  if (meta.width === TARGET_SIZE && meta.height === TARGET_SIZE) {
    console.log(`${file}: already ${TARGET_SIZE}x${TARGET_SIZE}, skipping.`);
    continue;
  }

  // Center crop to square (use the smaller dimension)
  const squareSize = Math.min(meta.width, meta.height);
  const left = Math.floor((meta.width - squareSize) / 2);
  const top = Math.floor((meta.height - squareSize) / 2);

  await sharp(filePath)
    .extract({ left, top, width: squareSize, height: squareSize })
    .resize(TARGET_SIZE, TARGET_SIZE, { kernel: sharp.kernel.lanczos3 })
    .toFile(filePath.replace('.png', '_resized.png'));

  // Replace original with resized
  const { copyFileSync, unlinkSync } = await import('fs');
  unlinkSync(filePath);
  copyFileSync(filePath.replace('.png', '_resized.png'), filePath);
  unlinkSync(filePath.replace('.png', '_resized.png'));

  console.log(`${file}: cropped center ${squareSize}x${squareSize} → resized to ${TARGET_SIZE}x${TARGET_SIZE}`);
}

console.log('Done.');
