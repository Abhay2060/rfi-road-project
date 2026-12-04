import { defineConfig } from 'vite';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  define: { __VERCEL_BUILD__: JSON.stringify(process.env.VERCEL === '1') },
  server: { host: 'localhost', port: 5173, strictPort: true },
});
