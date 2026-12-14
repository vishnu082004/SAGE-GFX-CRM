import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        // Django is the active API target for this workspace.
        '/api': {
          target:
            process.env.VITE_API_TARGET ||
            env.VITE_API_TARGET ||
            'http://127.0.0.1:8000',
          changeOrigin: true,
          timeout: 120000,
          proxyTimeout: 120000,
          configure: (proxy) => {
            proxy.on('error', (_error, _request, response) => {
              if (!response || response.headersSent) return;
              response.writeHead(503, { 'Content-Type': 'application/json' });
              response.end(
                JSON.stringify({
                  success: false,
                  message:
                    'Django API is unavailable. Check the Sage GFX backend startup terminal and http://127.0.0.1:8000/api/health.',
                  data: null,
                  code: 'API_UNAVAILABLE',
                })
              );
            });
          },
        },
      },
    },
  };
});
