import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import { existsSync, mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { compareLottieClips, readEntries } from './lib/clip-lottie.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = mkdtempSync(path.join(os.tmpdir(), 'clip-lottie-'));
execSync(`pnpm exec vite-node scripts/clip-lottie-build.ts "${dir}"`, { cwd: ROOT, stdio: 'inherit' });
const entries = readEntries(path.join(dir, 'clip-lottie.json'));
const bundle = await build({ root: ROOT, configFile: false, logLevel: 'silent', build: { write: false, minify: false, assetsInlineLimit: Infinity, lib: { entry: path.join(ROOT, 'scripts', 'riv', 'browser.ts'), formats: ['iife'], name: 'animadorBrowser', fileName: 'browser' } } });
const bundleCode = (Array.isArray(bundle) ? bundle[0] : bundle).output[0].code;
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));
const browser = await chromium.launch({ executablePath, headless: true });
try {
  const context = await browser.newContext();
  await compareLottieClips({ context, root: ROOT, bundleCode, entries, check: (name, ok, detail) => console.log(`${ok ? 'OK ' : 'FALLO'} ${name} ${detail ?? ''}`) });
} finally {
  await browser.close();
}
