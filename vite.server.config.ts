import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";

// Gera as regras das rotinas de e-mail e da importação para as funções em api/. As funções da
// Vercel não resolvem o atalho "@/", por isso o arquivo é compilado e versionado.
// Depois de alterar lib/, rode `npm run build:server`; a verificação no GitHub
// falha se o arquivo gerado estiver desatualizado.
export default defineConfig({
  publicDir: false,
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./", import.meta.url)),
    },
  },
  build: {
    ssr: true,
    outDir: "api/_generated",
    emptyOutDir: true,
    minify: false,
    rollupOptions: {
      input: {
        "email-routines": "lib/email-routines.ts",
        "import-parse": "lib/import-parse.ts", "manejo-parse": "lib/manejo-parse.ts", "manejo-model": "lib/manejo-model.ts", "plot-base": "lib/plot-base.ts", "seed-plan": "lib/seed-plan.ts", "manejo-coverage": "lib/manejo-coverage.ts", "herbicide-positioning": "lib/herbicide-positioning.ts", "planning-log": "lib/planning-log.ts", "planning-sheets": "lib/planning-sheets.ts",
      },
      // O xlsx vem do node_modules da função, sem ser copiado para cá.
      external: ["xlsx"],
      output: {
        entryFileNames: "[name].mjs",
        chunkFileNames: "shared.mjs",
        banner: "// Arquivo gerado por `npm run build:server`. Não edite à mão.",
      },
    },
  },
});
