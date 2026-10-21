// Compila el proceso principal y el preload de Electron a CommonJS en dist-electron/. Vite ya está en el proyecto
// (bundler del renderer): no hace falta tsc con otro módulo ni un plugin nuevo. El preload con sandbox exige CommonJS.
import { builtinModules } from 'node:module';
import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'dist-electron',
    emptyOutDir: true,
    target: 'node22',
    minify: false,
    sourcemap: false,
    lib: {
      entry: { main: 'electron/main.ts', preload: 'electron/preload.ts' },
      formats: ['cjs'],
      fileName: (_format, name) => `${name}.cjs`,
    },
    rollupOptions: {
      external: ['electron', 'electron-updater', ...builtinModules, ...builtinModules.map((m) => `node:${m}`)],
    },
  },
});
