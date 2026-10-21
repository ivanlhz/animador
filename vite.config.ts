import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { configDefaults, defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
const FONT_DIRS = ['src/text/fonts', 'src/text/fonts/catalog'];

/**
 * La SIL OFL exige que su texto viaje con las fuentes. Los .woff entran en el build porque el código los pide, pero
 * los OFL-*.txt no, así que se emiten a dist/licenses/ junto a LICENSE y THIRD_PARTY_NOTICES.md.
 */
function bundleLicenses(): Plugin {
  return {
    name: 'animador:licenses',
    apply: 'build',
    generateBundle() {
      for (const dir of FONT_DIRS) {
        for (const file of readdirSync(dir).filter((f) => /^OFL-.*\.txt$/.test(f))) {
          this.emitFile({ type: 'asset', fileName: `licenses/${file}`, source: readFileSync(path.join(dir, file)) });
        }
      }
      for (const file of ['LICENSE', 'THIRD_PARTY_NOTICES.md']) {
        this.emitFile({ type: 'asset', fileName: `licenses/${file}`, source: readFileSync(file) });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), bundleLicenses()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  test: {
    environment: 'jsdom',
    // Los worktrees de agentes viven en .claude/ y duplicarían la suite.
    exclude: [...configDefaults.exclude, '.claude/**'],
    // Las fuentes incluidas se cargan con fetch en el navegador; en los tests, del disco.
    setupFiles: ['scripts/register-fonts-node.ts'],
  },
  server: { port: 5280, strictPort: true, host: '127.0.0.1', watch: { ignored: ['**/.claude/**'] } },
});
