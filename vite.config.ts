import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import basicSsl from '@vitejs/plugin-basic-ssl';

const root = import.meta.dirname;

export default defineConfig(({ mode }) => ({
  // `npm run dev:lan` serves over HTTPS on the local network so a real phone
  // can open the pad page (motion sensors need a secure context).
  plugins: mode === 'lan' ? [basicSsl()] : [],
  resolve: {
    alias: {
      planchette: resolve(root, 'kit/src/index.ts'),
      hallowand: resolve(root, 'kit/src/index.ts'),
    },
  },
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        main: resolve(root, 'index.html'),
        pad: resolve(root, 'kit/pad/index.html'),
        lastRide: resolve(root, 'apps/last-ride/index.html'),
        clicker: resolve(root, 'apps/clicker/index.html'),
        workshop: resolve(root, 'kit/workshop/index.html'),
        blog: resolve(root, 'blog/index.html'),
        hallowand: resolve(root, 'kit/src/standalone.ts'),
      },
      // The hosted kit keeps its exports and a fixed, un-hashed address. Every other name is Vite's default.
      preserveEntrySignatures: 'exports-only',
      output: {
        entryFileNames: (chunk) => (chunk.name === 'hallowand' ? 'kit/hallowand.js' : 'assets/[name]-[hash].js'),
      },
    },
  },
}));
