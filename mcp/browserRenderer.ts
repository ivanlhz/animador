// Pintado de PNG con una página de Chrome sin ventana (playwright-core, ya en el repo). Se abre en el primer render y se reutiliza.
import { existsSync } from 'node:fs';
import type { Browser, Page } from 'playwright-core';
import type { Artboard } from '../src/model/types';
import type { FrameRenderer, RenderRequest } from './server';
import type { RenderAssets, RenderPageApi } from './renderPage';
import { documentFamilies } from '../src/text/fonts';

const DEFAULT_CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';

export class BrowserRenderer implements FrameRenderer {
  private browser: Browser | null = null;
  private page: Promise<Page> | null = null;

  constructor(private readonly pageUrl: string) {}

  private async open(): Promise<Page> {
    const executablePath = [process.env.CHROME_PATH, DEFAULT_CHROME].find((candidate): candidate is string => Boolean(candidate) && existsSync(candidate!));
    if (!executablePath) throw new Error('No se puede pintar: no hay Chrome en C:/Program Files/Google/Chrome. Define CHROME_PATH con su ejecutable.');
    const { chromium } = await import('playwright-core');
    this.browser = await chromium.launch({ executablePath, headless: true });
    const page = await this.browser.newPage();
    page.on('pageerror', (error) => console.error(`[render] ${error.message}`));
    await page.goto(this.pageUrl);
    await page.waitForFunction(() => 'animadorMcp' in window);
    return page;
  }

  async render({ document, artboard, scale }: RenderRequest): Promise<Uint8Array> {
    // Si el arranque falla (sin Chrome) el siguiente render lo vuelve a intentar.
    this.page ??= this.open().catch((error) => {
      this.page = null;
      throw error;
    });
    const page = await this.page;
    const base64 = await page.evaluate(
      ([assets, board, factor]) => (window as unknown as { animadorMcp: RenderPageApi }).animadorMcp.render(assets, board, factor),
      [{ fonts: document.fonts, images: document.images, families: documentFamilies(document) }, artboard, scale] as [RenderAssets, Artboard, number],
    );
    return Buffer.from(base64, 'base64');
  }

  async close(): Promise<void> {
    const browser = this.browser;
    this.browser = null;
    this.page = null;
    await browser?.close();
  }
}
