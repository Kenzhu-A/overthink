import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { devDirector } from './server/devPlugin';

// `vite build --mode single` emits one self-contained index.html.
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), devDirector(), ...(mode === 'single' ? [viteSingleFile()] : [])],
  base: './',
  build: {
    chunkSizeWarningLimit: 700, // one small game, one chunk
    rollupOptions: {
      // Notes about comments inside zod's own files; nothing here can act on them.
      onwarn: (warning, warn) => { if (warning.code !== 'INVALID_ANNOTATION' || !warning.id?.includes('node_modules')) warn(warning); },
    },
  },
}));
