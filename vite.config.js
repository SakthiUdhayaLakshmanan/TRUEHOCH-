import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Local-only: serve the Vercel functions in /api from the Vite dev server,
 * so `npm run dev` works end-to-end without `vercel dev`.
 * (On Vercel the files in /api run as real serverless functions.)
 */
function localApi() {
  return {
    name: 'local-vercel-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url, 'http://localhost');
        const name = url.pathname.match(/^\/api\/([\w-]+)$/)?.[1];
        if (!name || name.startsWith('_')) return next();
        try {
          const file = pathToFileURL(path.resolve('api', `${name}.js`)).href + `?t=${Date.now()}`;
          const { default: handler } = await import(file);
          let raw = '';
          for await (const chunk of req) raw += chunk;
          try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = raw; }
          res.status = code => { res.statusCode = code; return res; };
          await handler(req, res);
        } catch (e) {
          if (e.code === 'ERR_MODULE_NOT_FOUND') return next();
          console.error(`[api/${name}]`, e);
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: e.message }));
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // make server-only variables (SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, …) from .env visible to the local API
  Object.assign(process.env, loadEnv(mode, process.cwd(), ''));
  return {
    plugins: [react(), localApi()],
    server: { port: 3000 },
  };
});
