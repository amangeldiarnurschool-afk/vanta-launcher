import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    assetsInlineLimit:0,
    outDir:'out/web',
    target:'chrome140',
    rollupOptions:{
      onwarn(warning, warn) {
        // This is a client-only bundle. Framer's React Server Components markers have no effect here.
        if (warning.code==='MODULE_LEVEL_DIRECTIVE' && warning.message.includes('use client')) return
        warn(warning)
      },
      output:{manualChunks:{react:['react','react-dom'],motion:['framer-motion']}}
    }
  },
  esbuild:{jsx:'automatic'}
})
