import type { MetadataRoute } from 'next';
import { GAME } from '@/config';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: GAME.name,
    short_name: GAME.name,
    description: GAME.description,
    lang: 'es-UY',
    start_url: '/',
    display: 'standalone',
    background_color: '#0d0907',
    theme_color: '#0d0907',
    icons: [
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
      { src: '/apple-icon', sizes: '180x180', type: 'image/png' },
    ],
  };
}
