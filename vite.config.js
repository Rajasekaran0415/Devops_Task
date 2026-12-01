import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In production, Nginx answers /health. This tiny plugin does the same for
// `npm run dev` and `npm run preview`, so the dashboard works on your laptop too.
function healthEndpoint() {
  const handler = (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify({ status: 'ok', service: 'devops-dashboard' }));
  };
  return {
    name: 'local-health-endpoint',
    configureServer(server) {
      server.middlewares.use('/health', handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use('/health', handler);
    },
  };
}

function localApiEndpoints() {
  const deployment = readFileSync(new URL('./public/api/deployment.json', import.meta.url));
  const pipeline = readFileSync(new URL('./public/api/pipeline.json', import.meta.url));

  const handler = (body) => (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.end(body);
  };

  const routes = [
    ['/api/deployment', handler(deployment)],
    ['/api/deployment.json', handler(deployment)],
    ['/api/pipeline', handler(pipeline)],
    ['/api/pipeline.json', handler(pipeline)],
  ];

  const install = (server) => {
    routes.forEach(([path, routeHandler]) => server.middlewares.use(path, routeHandler));
  };

  return {
    name: 'local-dashboard-endpoints',
    configureServer: install,
    configurePreviewServer: install,
  };
}

export default defineConfig({
  plugins: [react(), healthEndpoint(), localApiEndpoints()],
  server: { host: true, port: 5173 },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.js'],
    include: ['tests/**/*.test.{js,jsx}'],
  },
});
