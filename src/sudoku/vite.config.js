import { defineConfig } from 'vite';
import puterLocalhost from '../../dev/puter-localhost.mjs';

export default defineConfig({
  plugins: [puterLocalhost('sudoku')],
  // Relative asset URLs so a build can be dropped at any path — including a
  // Puter app subdirectory — without a rebuild.
  base: './',
  build: {
    target: 'es2022',
  },
  server: {
    // Packaged archives in the project root are not sources; watching them
    // fails outright on Windows while another program holds the file open.
    watch: { ignored: ['**/*.zip'] },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    setupFiles: ['tests/setup.js'],
  },
});
