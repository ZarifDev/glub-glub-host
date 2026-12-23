import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

const build = { minify: true }

export default defineConfig({
  main: { build },
  preload: { build },
  renderer: {
    // The CSS minifier rejects a pseudo-element after ::picker(select).
    build: { ...build, cssMinify: false },
    plugins: [react()]
  }
})
