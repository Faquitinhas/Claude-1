import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { GAME, LEVELS } from '@/config';

export const alt = `${GAME.name}: ${GAME.tagline}`;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const STRATA = ['#3a291d', '#654530', '#8a5236', '#ad7c50', '#69625d', '#2c282a', '#3d150c', '#1d0b2c'];

// Bungee (OFL), copiada en assets/ para que el build la encuentre siempre.
const bungee = await readFile(join(process.cwd(), 'assets/fonts/bungee-latin-400-normal.woff'));

export default async function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: '#0d0907' }}>
        <div style={{ display: 'flex', flexDirection: 'column', padding: '64px 72px 0', flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
            <svg viewBox="0 0 64 64" width="150" height="150">
              <path d="M31 60 10 33l9-13h24l9 13Z" fill="#b981ff" stroke="#2a0f4a" strokeWidth="2" />
              <path d="M19 20 25 33h12l6-13Z" fill="rgba(255,255,255,0.35)" />
              <path d="M13 52 47 12" stroke="#a0714f" strokeWidth="5" strokeLinecap="round" />
              <path d="M26 9.5c9-4.6 21.6-3.2 32 6.2l-3 2.6c-8.4-5.6-17.8-7.4-26.2-4.8Z" fill="#d9d2c7" stroke="#2b2420" strokeWidth="2" />
              <circle cx="47" cy="12" r="3.6" fill="#ffc93d" stroke="#2b2420" strokeWidth="1.8" />
            </svg>
            <div style={{ fontFamily: 'Bungee', fontSize: 132, color: '#f3e9dc', lineHeight: 1 }}>{GAME.name}</div>
          </div>
          <div style={{ marginTop: 30, fontFamily: 'Bungee', fontSize: 40, color: '#ffc93d', lineHeight: 1.2, maxWidth: 1000 }}>
            {GAME.tagline}
          </div>
          <div style={{ display: 'flex', gap: 14, marginTop: 34 }}>
            {LEVELS.map((l) => (
              <div key={l.key} style={{ width: 64, height: 64, borderRadius: 14, background: l.color, border: '4px solid rgba(0,0,0,0.35)' }} />
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', height: 120 }}>
          {STRATA.map((c) => (
            <div key={c} style={{ flex: 1, background: c }} />
          ))}
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: 'Bungee', data: bungee, style: 'normal', weight: 400 }] },
  );
}
