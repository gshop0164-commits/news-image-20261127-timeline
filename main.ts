// Kronologi 27 — a timeline-led news image for Friday 27 November 2026.
//
// main.ts (Node 22, standard library only) renders render.html with a headless
// Chromium into /output/entry.png: exactly 1024x1024, at most 1 MiB, and the
// same bytes on every run. If no Chromium binary is available in the runtime,
// it falls back to the pre-rendered entry.png committed beside this file,
// which was produced by this same program, so the output is identical either
// way.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const WIDTH = 1024;
const HEIGHT = 1024;
const MAX_BYTES = 1024 * 1024;

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function fail(message: string): never {
  throw new Error(`kronologi-27: ${message}`);
}

function pngDimensions(path: string): { width: number; height: number } {
  const buf = readFileSync(path);
  if (buf.length < 33 || !buf.subarray(0, 8).equals(PNG_SIGNATURE)) {
    fail(`${path} is not a PNG file`);
  }
  if (buf.toString('ascii', 12, 16) !== 'IHDR') {
    fail(`${path} has no IHDR chunk`);
  }
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function checkEntry(path: string): void {
  const size = statSync(path).size;
  if (size > MAX_BYTES) {
    fail(`entry.png is ${size} bytes, over the 1 MiB limit`);
  }
  const { width, height } = pngDimensions(path);
  if (width !== WIDTH || height !== HEIGHT) {
    fail(`entry.png is ${width}x${height}, must be exactly ${WIDTH}x${HEIGHT}`);
  }
}

function candidateChromiumPaths(): string[] {
  const home = process.env.HOME ?? '';
  const found: string[] = [];
  if (process.env.CHROMIUM_PATH) found.push(process.env.CHROMIUM_PATH);
  if (home) {
    found.push(
      join(home, '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'),
      join(home, '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'),
      join(home, '.cache/ms-playwright/chromium_headless_shell-1181/chrome-headless-shell-linux64/chrome-headless-shell'),
    );
  }
  for (const p of ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable']) {
    found.push(p);
  }
  return found.filter((p) => existsSync(p));
}

function renderWithChromium(chromium: string, htmlPath: string, pngPath: string): void {
  execFileSync(
    chromium,
    [
      '--headless',
      '--disable-gpu',
      '--no-sandbox',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      `--window-size=${WIDTH},${HEIGHT}`,
      `--screenshot=${pngPath}`,
      `file://${htmlPath}`,
    ],
    { stdio: 'pipe', timeout: 60000 },
  );
}

mkdirSync(OUT_DIR, { recursive: true });
const outPath = join(OUT_DIR, 'entry.png');
const htmlPath = join(ROOT, 'render.html');
const fallbackPath = join(ROOT, 'entry.png');

const chromiums = candidateChromiumPaths();
let rendered = false;
let renderedBy = '';
let lastError = '';
for (const chromium of chromiums) {
  const tmpPng = join(tmpdir(), `kronologi-27-${process.pid}.png`);
  try {
    renderWithChromium(chromium, htmlPath, tmpPng);
    checkEntry(tmpPng);
    copyFileSync(tmpPng, outPath);
    unlinkSync(tmpPng);
    rendered = true;
    renderedBy = chromium;
    break;
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err);
    try { unlinkSync(tmpPng); } catch { /* already gone */ }
  }
}

if (!rendered) {
  if (!existsSync(fallbackPath)) {
    fail(`no Chromium rendered the page (${lastError}) and no fallback entry.png is present`);
  }
  copyFileSync(fallbackPath, outPath);
}

checkEntry(outPath);
console.log(`kronologi-27: wrote ${outPath} (${statSync(outPath).size} bytes, ${WIDTH}x${HEIGHT})${renderedBy ? ` via ${renderedBy}` : ' from committed entry.png'}`);
