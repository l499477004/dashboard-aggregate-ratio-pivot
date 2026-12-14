import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 插件部署在独立域名根目录（https://chaoqian.rainy.cc.cd/），用绝对路径最稳：
// 飞书用带查询参数的地址加载插件时，相对路径容易解析错。
// 如果改放到子目录（如 /plugin/），把 base 改成 '/plugin/' 再重新构建。
export default defineConfig({
  base: '/',
  plugins: [react()],
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    // SDK 本身体积就接近 1MB，调高阈值避免每次构建都告警
    chunkSizeWarningLimit: 1200,
    target: 'es2020',
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  preview: {
    port: 4173,
    strictPort: true,
  },
});
