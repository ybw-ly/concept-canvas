import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Vite 8 用 Rolldown 打包：manualChunks 对象形式已移除，分包走 output.codeSplitting.groups
// 依据：Vite 8 迁移指南 + Rolldown OutputOptions.codeSplitting
const NM = /node_modules[\\/]/
const PDFJS = /node_modules[\\/]pdfjs-dist[\\/]/

export default defineConfig({
  plugins: [react()],
  base: './',
  server: { port: 5179 },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react-vendor', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 30 },
            { name: 'flow-vendor', test: /node_modules[\\/]@xyflow[\\/]/, priority: 20 },
            // pdfjs-dist 只在打开电子书时动态 import，必须留在懒加载块里，不能被 vendor 组提前吞掉
            { name: 'vendor', test: (id: string) => NM.test(id) && !PDFJS.test(id), priority: 10 },
          ],
        },
      },
    },
  },
})
