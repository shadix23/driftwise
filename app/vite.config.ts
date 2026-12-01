import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { diagnose } from './server/diagnose';

// /api/diagnose в dev и preview: ключ берётся из ../.env и не уходит в браузер
function vlmApi(env: Record<string, string>): Plugin {
  const handle = async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (!req.url?.startsWith('/api/')) return next();
    res.setHeader('Content-Type', 'application/json');
    if (req.url.startsWith('/api/health')) {
      res.end(JSON.stringify({ vlm: Boolean(env.VLM_API_KEY), model: env.VLM_MODEL || null }));
      return;
    }
    if (req.url.startsWith('/api/diagnose') && req.method === 'POST') {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      try {
        const out = await diagnose(JSON.parse(Buffer.concat(chunks).toString('utf8')), env);
        res.end(JSON.stringify(out));
      } catch (e) {
        const err = e as Error & { status?: number };
        res.statusCode = err.status ?? 500;
        res.end(JSON.stringify({ error: err.message }));
      }
      return;
    }
    next();
  };
  return {
    name: 'driftwise-vlm-api',
    configureServer: (s) => void s.middlewares.use(handle),
    configurePreviewServer: (s) => void s.middlewares.use(handle),
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, path.resolve(__dirname, '..'), '');
  return {
    plugins: [react(), tailwindcss(), vlmApi(env)],
    // landing.html: лендинг (frontend), index.html: приложение
    build: { rollupOptions: { input: { main: path.resolve(__dirname, 'index.html'), landing: path.resolve(__dirname, 'landing.html') } } },
  };
});
