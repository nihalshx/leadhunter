import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const alias = {
  '@shared': resolve(__dirname, 'shared'),
  '@': resolve(__dirname, 'src')
}

export default defineConfig({
  main: {
    resolve: { alias },
    // Two entries: the app, and the offline-AI background process (out/main/llm-worker.js).
    build: { lib: { entry: { main: resolve(__dirname, 'electron/main.ts'), 'llm-worker': resolve(__dirname, 'electron/ai/llmWorker.ts') } } }
  },
  preload: {
    resolve: { alias },
    build: { lib: { entry: resolve(__dirname, 'electron/preload.ts') } }
  },
  renderer: {
    root: resolve(__dirname, 'src'),
    resolve: { alias },
    build: { rolldownOptions: { input: resolve(__dirname, 'src/index.html') } },
    // Voice notes run speech-to-text in a module worker.
    worker: { format: 'es' },
    plugins: [react(), tailwindcss()]
  }
})
