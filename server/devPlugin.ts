import { loadEnv, type Plugin } from 'vite';

const KEYS = ['GEMINI_API_KEY', 'GROQ_API_KEY'];

/** Serves api/director.ts from `npm run dev`, so real AI works locally without the Vercel CLI. */
export function devDirector(): Plugin {
  return {
    name: 'overthink-dev-director',
    apply: 'serve',
    configureServer(server) {
      // Keys go to this Node process only. They are never defined in client code.
      const env = loadEnv(server.config.mode, server.config.root, KEYS);
      for (const key of KEYS) if (env[key]) process.env[key] ??= env[key];

      server.middlewares.use('/api/director', async (req, res) => {
        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) chunks.push(chunk as Buffer);
          const site = req.headers['sec-fetch-site'];
          const request = new Request('http://localhost/api/director', {
            method: req.method,
            headers: typeof site === 'string' ? { 'sec-fetch-site': site } : {},
            body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
          });
          const api = await server.ssrLoadModule('/api/director.ts');
          const response: Response = req.method === 'POST' ? await api.POST(request) : new Response('Method Not Allowed', { status: 405 });
          res.statusCode = response.status;
          response.headers.forEach((value, name) => res.setHeader(name, value));
          res.end(await response.text());
        } catch (error) {
          server.config.logger.error(`[director] ${error instanceof Error ? error.message : error}`);
          res.statusCode = 500;
          res.end();
        }
      });
    },
  };
}
