#!/usr/bin/env node
/**
 * render-png-sharp.mjs  —— 无浏览器出 PNG（sharp / libvips）
 * 把 output/weekly-infographic.svg 转成 output/weekly-infographic.png。
 * 需要：npm i -D sharp（预编译原生模块，不依赖浏览器/Chromium）。
 *
 * 用法：node scripts/render-png-sharp.mjs [--density 144]
 */
import sharp from 'sharp';
import { mkdir, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const OUTPUT = join(ROOT, 'output');
const SRC = join(OUTPUT, 'weekly-infographic.svg');
const OUT = join(OUTPUT, 'weekly-infographic.png');

const argIdx = process.argv.findIndex((a) => a === '--density');
const DENSITY = argIdx > -1 ? Number(process.argv[argIdx + 1]) : 144;

async function main() {
  await mkdir(OUTPUT, { recursive: true });
  await stat(SRC);
  let sharp;
  try {
    ({ default: sharp } = await import('sharp'));
  } catch {
    console.warn('未安装 sharp，跳过 PNG 生成。请先：npm i -D sharp');
    process.exit(0);
  }
  const png = await sharp(SRC, { density: DENSITY }).png().toBuffer();
  const { writeFile } = await import('node:fs/promises');
  await writeFile(OUT, png);
  console.log(`已写入 ${OUT} (${png.length} bytes, density ${DENSITY})`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
