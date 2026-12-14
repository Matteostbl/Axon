import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import {
  scanInstalledPcGames,
  launchPcGame,
  fetchSteamAchievementsForApp,
} from './server/pcScanner';

function komaPcScannerPlugin(): Plugin {
  return {
    name: 'koma-pc-scanner',
    configureServer(server) {
      server.middlewares.use('/api/scan', (_req, res) => {
        try {
          const summary = scanInstalledPcGames();
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(summary));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Scan error' }));
        }
      });

      server.middlewares.use('/api/steam-achievements/', (req, res) => {
        const appId = (req.url || '').replace(/^\//, '').split('?')[0];
        fetchSteamAchievementsForApp(appId)
          .then((result) => {
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify(result));
          })
          .catch(() => {
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ totalCount: 0, items: [] }));
          });
      });

      server.middlewares.use('/api/launch', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end('Method Not Allowed');
          return;
        }
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
        });
        req.on('end', () => {
          try {
            const payload = JSON.parse(body || '{}');
            const result = launchPcGame(payload);
            res.statusCode = result.ok ? 200 : 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify(result));
          } catch (err) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: false, message: String(err) }));
          }
        });
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), komaPcScannerPlugin()],
  server: {
    port: 5173,
    strictPort: true,
    watch: {
      ignored: ['**/release/**'],
    },
  },
});
