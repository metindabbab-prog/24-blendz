import { ImageResponse } from 'next/og';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BUSINESS, SERVICE, describeSchedule } from '@/config/business';
import { getLogoAsset } from '@/lib/brand-asset';
import { getScheduleForDisplay } from '@/lib/schedule';

/*
 * Rendered per request, not at build time. The card prints the opening hours,
 * and those are editable in the dashboard — a prerendered card would keep
 * advertising whatever was true the day the site was deployed. It also means
 * the build never needs a database connection.
 */
export const dynamic = 'force-dynamic';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = `${BUSINESS.name} — ${SERVICE.name} ${SERVICE.priceSek} kr i ${BUSINESS.city}`;

/** Inlines the logo as a data URI; the renderer cannot fetch from the filesystem. */
function logoDataUri(): string | null {
  try {
    const asset = getLogoAsset();
    const file = readFileSync(join(process.cwd(), 'public', asset.src.replace(/^\//, '')));
    const mime = asset.src.endsWith('.svg')
      ? 'image/svg+xml'
      : asset.src.endsWith('.webp')
        ? 'image/webp'
        : asset.src.endsWith('.png')
          ? 'image/png'
          : 'image/jpeg';
    return `data:${mime};base64,${file.toString('base64')}`;
  } catch {
    // A missing logo must not break the social card.
    return null;
  }
}

export default async function OpengraphImage() {
  const logo = logoDataUri();
  const hours = describeSchedule(await getScheduleForDisplay());

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: '#08080A',
          padding: 72,
          color: '#F1EEE7',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} width={112} height={112} alt="" style={{ objectFit: 'contain' }} />
          ) : null}
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: 30, letterSpacing: 10, color: '#8C8C96' }}>BARBER</div>
            <div style={{ fontSize: 30, letterSpacing: 10, color: '#8C8C96' }}>
              {BUSINESS.city.toUpperCase()}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: 128, fontWeight: 800, letterSpacing: -2, lineHeight: 1 }}>
            24 BLENDZ
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 28, marginTop: 24 }}>
            <div style={{ fontSize: 56, fontWeight: 700 }}>{SERVICE.name.toUpperCase()}</div>
            <div style={{ fontSize: 56, fontWeight: 700, color: '#C6A664' }}>
              {`${SERVICE.priceSek} KR`}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ height: 3, width: '100%', background: '#8A744A', marginBottom: 24 }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 28, color: '#B4B4BD' }}>
            <div style={{ display: 'flex' }}>{hours.hours}</div>
            <div style={{ display: 'flex' }}>{`${BUSINESS.venue}, ${BUSINESS.city}`}</div>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
