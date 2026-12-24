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
    allowedHosts: ['hitpay-orchid.test']
  },
  async viteFinal(baseConfig, { configType }) {
    let basePath = '/'

    if (configType === 'PRODUCTION') {
      // Your production configuration goes here.
      basePath = '/storybook/'
    }

    const config = mergeConfig(baseConfig, {
      base: basePath,
      server: {
        // Served at https://hitpay-orchid.test by Yerd (.yerd.toml).
        allowedHosts: ['hitpay-orchid.test']
      }
    })

    // Storybook pins the HMR client to its own port (6006). Clear it so the client
    // takes the port from the page: 6006 on localhost, 443 through Yerd.
    if (config.server?.hmr) delete config.server.hmr.port

    return config
  }
}
export default config
