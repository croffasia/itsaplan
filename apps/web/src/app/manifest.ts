import type { MetadataRoute } from 'next';
import { connection } from 'next/server';
import { serverBrand } from '@/cloud';

// Makes the app installable: Add to Dock in Safari, Install in Chrome and Edge,
// Add to Home Screen on a phone. The colours are the light theme's `--background`;
// the browser chrome follows the viewport `themeColor` in the root layout instead,
// which also covers the dark theme. It is read as the app runs, so it carries the
// instance's name and icon, never the building machine's.
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  await connection();
  const brand = await serverBrand();
  return {
    name: brand.name,
    short_name: brand.name,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#fafafa',
    theme_color: '#fafafa',
    icons: brand.icon
      ? [{ src: brand.icon, sizes: 'any', purpose: 'any' }]
      : [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: '/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
  };
}
