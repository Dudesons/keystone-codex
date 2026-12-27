import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { configDefaults } from 'vitest/config'
import { codexData } from './src/build/codexData'
import { mapCards } from './src/build/mapCards'
import { siteHead } from './src/build/siteHead'

export default defineConfig({
  // Relatif, pour que le build fonctionne aussi bien en local qu'en sous-chemin GitHub Pages.
  base: './',
  plugins: [react(), tailwindcss(), codexData(), mapCards(), siteHead()],
  test: {
    projects: [
      {
        // The application suite, unchanged: node by default, jsdom where a file asks for it.
        extends: true,
        test: {
          name: 'app',
          // A git worktree may sit under .claude/; its copies of every test file would
          // otherwise run beside the real ones, against a frozen checkout. `relay/` is
          // excluded here because it belongs to the project below, which runs in workerd.
          exclude: [...configDefaults.exclude, '.claude/**', 'relay/**', 'e2e/**'],
          // The mapCards plugin's images live in Vite's cache, under node_modules, whose files
          // Vitest hands to Node, which cannot import an image. Inlined, Vite's own asset handling
          // answers for them, as it does in development and in the build.
          server: { deps: { inline: [/[\\/]map-cards[\\/]/] } },
        },
      },
      './relay/vitest.config.ts',
    ],
  },
})
