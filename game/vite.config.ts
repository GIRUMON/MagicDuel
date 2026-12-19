import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { cp } from 'node:fs/promises';

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [{ name: 'local-assets', apply: 'build', async closeBundle() {
    await cp(fileURLToPath(new URL('./assets', import.meta.url)), fileURLToPath(new URL('./dist-web/assets', import.meta.url)), { recursive: true });
    await cp(fileURLToPath(new URL('./rules.html', import.meta.url)), fileURLToPath(new URL('./dist-web/rules.html', import.meta.url)));
  } }],
  build: {
    rollupOptions: {
      input: {
        index: fileURLToPath(new URL('./index.html', import.meta.url)),
        showcase: fileURLToPath(new URL('./showcase.html', import.meta.url)),
      },
    },
    outDir: 'dist-web',
    emptyOutDir: true,
    target: 'es2022',
  },
});
