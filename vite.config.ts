import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    // Los worktrees de agentes viven en .claude/ y duplicarían la suite.
    exclude: [...configDefaults.exclude, '.claude/**'],
  },
  server: { port: 5280, strictPort: true, host: '127.0.0.1', watch: { ignored: ['**/.claude/**'] } },
});
