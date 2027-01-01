import { copyFileSync, mkdirSync } from 'fs'
import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

function copyBergamotWasmPlugin() {
  return {
    name: 'mrga-copy-bergamot-wasm',
    writeBundle() {
      const src = resolve(
        __dirname,
        'node_modules/@anylang/bergamot-wasm/build/bergamot-translator-worker.wasm'
      )
      const destDir = resolve(__dirname, 'out/main')
      mkdirSync(destDir, { recursive: true })
      copyFileSync(src, resolve(destDir, 'bergamot-translator-worker.wasm'))
    }
  }
}

export default defineConfig({
  main: {
    plugins: [
      externalizeDepsPlugin({ exclude: ['@anylang/bergamot-wasm'] }),
      copyBergamotWasmPlugin()
    ],
    build: {
      minify: 'esbuild',
      target: 'node22',
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/main/index.ts'),
          'translation-worker': resolve(__dirname, 'src/main/translation-worker.ts')
        }
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      minify: 'esbuild',
      target: 'node22',
      rollupOptions: {
        input: {
          'shell-preload': resolve(__dirname, 'src/preload/shell-preload.ts'),
          'reddit-preload': resolve(__dirname, 'src/preload/reddit-preload.ts')
        }
      }
    }
  },
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve(__dirname, 'src/renderer/src'),
        '@shared': resolve(__dirname, 'src/shared'),
        '@core': resolve(__dirname, 'src/core')
      }
    },
    plugins: [react()],
    build: {
      minify: 'esbuild',
      cssMinify: true,
      target: 'chrome134'
    }
  }
})
