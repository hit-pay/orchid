/** @type { import('@storybook/vue3-vite').StorybookConfig } */

import { mergeConfig } from 'vite'

const config = {
  stories: [
    '../packages/dashboard/src/**/*.stories.@(js|jsx|mjs|ts|tsx)',
    '../packages/core/src/**/*.stories.@(js|jsx|mjs|ts|tsx)'
  ],
  addons: [
    '@storybook/addon-links',
    '@storybook/addon-essentials',
    '@storybook/addon-interactions'
  ],
  framework: {
    name: '@storybook/vue3-vite',
    options: {}
  },
  docs: {
    autodocs: 'tag'
  },
  core: {
    // Storybook's own host check, separate from Vite's: lets https://hitpay-orchid.test
    // (Yerd) reach the dev server.
    allowedHosts: ['.test']
  },
  async viteFinal(baseConfig, { configType }) {
    let basePath = '/'

    if (configType === 'PRODUCTION') {
      // Your production configuration goes here.
      basePath = '/storybook/'
    }

    return mergeConfig(baseConfig, {
      base: basePath,
      server: {
        // Served at https://hitpay-orchid.test by Yerd (.yerd.toml). HMR connects
        // through the proxy on 443 and falls back to port 6006 on localhost.
        allowedHosts: ['.test'],
        hmr: { clientPort: 443 }
      }
    })
  }
}
export default config
