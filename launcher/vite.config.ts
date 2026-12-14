import { resolve } from 'node:path'
import { defineConfig } from 'vite'

// Two pages: the launcher, and the trophy popup the launcher opens over the
// game (src-tauri/src/trophies/popup.rs).
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        trophyPopup: resolve(import.meta.dirname, 'trophy-popup.html'),
      },
    },
  },
})
