// Pintado de PNG con una página de Chrome sin ventana (playwright-core, ya en el repo). Se abre en el primer render y se reutiliza.
import { existsSync } from 'node:fs';
import type { Browser, Page } from 'playwright-core';
import type { Artboard } from '../src/model/types';
import type { FrameRenderer, RenderRequest } from './server';
import type { RenderAssets, RenderPageApi } from './renderPage';
import { documentFamilies } from '../src/text/fonts';

/** Dónde buscar Chrome, por orden: CHROME_PATH y las rutas habituales de cada plataforma. */
export function chromeCandidates(platform: string, env: Record<string, string | undefined>): string[] {
  const candidates: (string | undefined)[] = [env.CHROME_PATH];
  if (platform === 'win32') {
    for (const base of [env.ProgramFiles ?? 'C:/Program Files', env['ProgramFiles(x86)'] ?? 'C:/Program Files (x86)', env.LOCALAPPDATA]) {
      if (base) candidates.push(`${base}/Google/Chrome/Application/chrome.exe`);
    }
  } else if (platform === 'darwin') {
    candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
  } else {
    candidates.push('/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser');
  }
  return candidates.filter((c): c is string => Boolean(c));
}

export class BrowserRenderer implements FrameRenderer {
  private browser: Browser | null = null;
  private page: Promise<Page> | null = null;

  constructor(private readonly pageUrl: string) {}

  private async open(): Promise<Page> {
    const executablePath = chromeCandidates(process.platform, process.env).find((candidate) => existsSync(candidate));
    const { chromium } = await import('playwright-core');
    try {
      // Sin ruta conocida, playwright busca el Chrome instalado por su cuenta (channel 'chrome').
      this.browser = await chromium.launch(executablePath ? { executablePath, headless: true } : { channel: 'chrome', headless: true });
    } catch (error) {
      throw new Error(`No se puede pintar: no se encontró Chrome (${error instanceof Error ? error.message.split('\n')[0] : String(error)}). Instálalo o define CHROME_PATH con la ruta de su ejecutable.`);
    }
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
