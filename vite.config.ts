import { mkdirSync, writeFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/** Dev server only: lets the page save canvas captures to .shots/ for visual comparison. */
const shots = (): Plugin => ({
  name: 'shots',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/__shot', (req, res) => {
      const name = (new URL(req.url ?? '/', 'http://x').searchParams.get('name') ?? 'shot').replace(/[^\w-]/g, '');
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        mkdirSync('.shots', { recursive: true });
        writeFileSync(`.shots/${name}.jpg`, Buffer.concat(chunks));
        res.end('ok');
      });
    });
  },
});

export default defineConfig({
  plugins: [shots()],
  server: { port: 5188, strictPort: true, watch: { ignored: ['**/.shots/**', '**/assets-raw/**'] } },
  build: { target: 'es2022', chunkSizeWarningLimit: 2500 },
});
