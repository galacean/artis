import { chromium } from '../../packages/artis/node_modules/playwright/index.mjs';

export function launchBrowser() {
  return chromium.launch({
    channel: process.env.ARTIS_BROWSER_CHANNEL, headless: true,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
  });
}
