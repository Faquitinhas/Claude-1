import type { Metadata, Viewport } from 'next';
import '@fontsource/bungee/latin-400.css';
import '@fontsource/bungee/latin-ext-400.css';
import '@fontsource-variable/rubik/index.css';
import './globals.css';
import { GAME } from '@/config';

export const metadata: Metadata = {
  metadataBase: new URL(GAME.siteUrl),
  title: {
    default: `${GAME.name} · ${GAME.tagline}`,
    template: `%s · ${GAME.name}`,
  },
  description: GAME.description,
  applicationName: GAME.name,
  openGraph: {
    title: GAME.name,
    description: GAME.description,
    siteName: GAME.name,
    locale: 'es_UY',
    type: 'website',
  },
  twitter: { card: 'summary_large_image', title: GAME.name, description: GAME.description },
  appleWebApp: { capable: true, title: GAME.name, statusBarStyle: 'black-translucent' },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: '#0d0907',
  colorScheme: 'dark',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="es-UY" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
