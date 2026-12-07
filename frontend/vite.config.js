import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The API base URL comes from VITE_BASE_URL (frontend/.env locally; /api/v1 when
// the backend serves this website on the same origin). To host under a sub-path,
// build with e.g. `npm run build -- --base=/aria/`; the router reads the same base.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    }
  }
});
