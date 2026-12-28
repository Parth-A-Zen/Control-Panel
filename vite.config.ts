import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  root: 'src/browser',
  plugins: [
    react(),
    {
      name: 'reload-on-change',
      // Patching a tab in place can leave it with a mix of old and new pages.
      hotUpdate() {
        this.environment.hot.send({ type: 'full-reload' })
        return []
      },
    },
  ],
  // Older targets rewrite light-dark() so that it ignores the theme picked in Customize.
  build: { cssTarget: 'chrome123', outDir: '../../dist', emptyOutDir: true },
})
