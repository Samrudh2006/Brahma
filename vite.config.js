import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  // The Pages mirror serves from /Brahma/. Vite's preload helper bakes this
  // value into the bundle, so without it every lazy chunk is requested at the
  // domain root and 404s. The workflow sets VITE_BASE for the mirror build.
  base: process.env.VITE_BASE || '/',
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@components': path.resolve(__dirname, './src/components'),
      '@data': path.resolve(__dirname, './src/data'),
      '@styles': path.resolve(__dirname, './src/styles'),
      '@hooks': path.resolve(__dirname, './src/hooks'),
      '@store': path.resolve(__dirname, './src/store'),
      '@api': path.resolve(__dirname, './src/api'),
      '@utils': path.resolve(__dirname, './src/utils'),
    }
  },
  build: {
    rollupOptions: {
      output: {
        // One 1.7 MB entry chunk meant every code change re-downloaded React,
        // the markdown renderer and the icon set. Split them so they cache
        // across deploys and the entry stays small.
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'zustand'],
          'vendor-markdown': ['react-markdown', 'remark-gfm', 'rehype-highlight', 'highlight.js'],
          'vendor-icons': ['lucide-react'],
        }
      }
    }
  },
  server: {
    port: 3000,
    open: true,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
        secure: false,
      }
    }
  }
});
