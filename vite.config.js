import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Host 0.0.0.0 so the dev/preview server works inside Docker, on a VPS,
// and behind Arena's live-preview proxy — not just on localhost.
export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: false,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    strictPort: false,
    // Accept the Arena live-preview proxy host (and any other proxy host)
    // — the app itself is a static bundle with no server-side auth.
    allowedHosts: true,
  },
});
