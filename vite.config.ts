import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
// Serves api/director.ts during `npm run dev`; Vercel serves it in production.
const devApi = (): Plugin => ({ name: 'dev-api', configureServer(server) {
  const env = loadEnv(server.config.mode, server.config.root, '');
  for (const k of ['GEMINI_API_KEY', 'GROQ_API_KEY']) if (env[k]) process.env[k] = env[k];
  server.middlewares.use('/api/director', (req, res) => {
    let body = '';
    req.on('data', c => (body += c));
    req.on('end', async () => {
      try {
        const { POST } = await server.ssrLoadModule('/api/director.ts');
        const out: Response = await POST(new Request('http://localhost', { method: 'POST', body }));
        res.statusCode = out.status; res.setHeader('Content-Type', 'application/json'); res.end(await out.text());
      } catch (e) { console.error(e); res.statusCode = 500; res.end('{}'); }
    });
  });
} });
export default defineConfig({ plugins: [react(), tailwind(), devApi()] });
