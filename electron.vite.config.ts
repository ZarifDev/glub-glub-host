import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

const build = { minify: true }

export default defineConfig({
  main: { build },
  preload: { build },
  renderer: {
    build,
    plugins: [react()]
  }
})
