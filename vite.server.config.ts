import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";

// Gera as regras das rotinas de e-mail para as funções em api/. As funções da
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
    ssr: "lib/email-routines.ts",
    outDir: "api/_generated",
    emptyOutDir: true,
    minify: false,
    rollupOptions: {
      output: { entryFileNames: "email-routines.mjs", banner: "// Arquivo gerado por `npm run build:server`. Não edite à mão." },
    },
  },
});
