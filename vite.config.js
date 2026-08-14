import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    headers: {
      'X-Frame-Options': 'DENY'
    }
  },
  preview: {
    port: 4173
  }
})
