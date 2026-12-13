import { resolve } from 'node:path'
import { defineConfig } from 'vite'

export default defineConfig({
  // chemins relatifs : le site marche à la racine comme sous /strates/ (GitHub Pages)
  base: './',
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      input: { index: resolve(import.meta.dirname, 'index.html'), methode: resolve(import.meta.dirname, 'methode.html') },
    },
  },
})
