import { ImageResponse } from 'next/og';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#1d1511' }}>
        <svg viewBox="0 0 64 64" width="150" height="150">
          <path d="M31 58 11 33l8.5-12.5h23L51 33Z" fill="#b981ff" stroke="#2a0f4a" strokeWidth="2" />
          <path d="M19.5 20.5 25 33h12l5.5-12.5Z" fill="rgba(255,255,255,0.35)" />
          <path d="M14 51 46 13" stroke="#a0714f" strokeWidth="5" strokeLinecap="round" />
          <path d="M25.5 10.5c9-4.6 21.6-3.2 32 6.2l-3 2.6c-8.4-5.6-17.8-7.4-26.2-4.8Z" fill="#d9d2c7" stroke="#2b2420" strokeWidth="2" />
          <circle cx="46.5" cy="13" r="3.6" fill="#ffc93d" stroke="#2b2420" strokeWidth="1.8" />
        </svg>
      </div>
    ),
    size,
  );
}
