import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
export default defineConfig({
  base: '/studio/', plugins: [vue()],
  server: { host: '127.0.0.1', port: 3163, strictPort: true, proxy: {
    '/studio/api': { target: 'http://127.0.0.1:8163', changeOrigin: true, rewrite: p => p.replace(/^\/studio/, '') }
  } }
})
