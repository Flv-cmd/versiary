import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Настройки под Tauri: фиксированный порт и без слежения за src-tauri.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  build: {
    target: "es2022",
  },
});
