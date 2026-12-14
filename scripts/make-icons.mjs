// Renders the extension icon (scripts/icon-svg.mjs) to public/icon/{size}.png. Run: npm run icons
import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { iconSvg } from './icon-svg.mjs';

await mkdir('public/icon', { recursive: true });
for (const size of [16, 32, 48, 96, 128]) {
  const png = await sharp(Buffer.from(iconSvg(size)))
    .resize(size, size)
    .png()
    .toBuffer();
  await writeFile(`public/icon/${size}.png`, png);
  console.log(`public/icon/${size}.png`);
}
