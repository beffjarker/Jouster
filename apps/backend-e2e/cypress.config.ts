import { nxE2EPreset } from '@nx/cypress/plugins/cypress-preset';
import { defineConfig } from 'cypress';

export default defineConfig({
  e2e: {
    ...nxE2EPreset(__filename, {
      cypressDir: 'src',
      webServerCommands: {
        default: 'npm --prefix apps/backend start',
      },
      ciWebServerCommand: 'npm --prefix apps/backend start',
      ciBaseUrl: 'http://localhost:3001',
    }),
    baseUrl: 'http://localhost:3001',
    video: false,
  },
});