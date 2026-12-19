/** Compact solar azimuth/altitude math (Cape Coral, FL 26.56°N default) for true sun-path & shadow studies. Pure procedural, zero deps. */
export type Season = 'summer' | 'equinox' | 'winter';
export const SEASON_LABEL: Record<Season, string> = { summer: '☀️ Summer', equinox: '🌤 Spring/Fall', winter: '❄️ Winter' };
const DECL: Record<Season, number> = { summer: 23.44, equinox: 0, winter: -23.44 };
const RAD = Math.PI / 180;

/** Map presentation slider t (0..1) to solar hour (6.0 = 6 AM .. 21.0 = 9 PM).
 *  Preserves existing mood anchors: day=0.12 (~10:30 AM), golden=0.5 (~5:30 PM), evening=0.86 (~7:45 PM), night=1.0 (9:00 PM). */
export function sliderToHour(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  if (c <= 0.5) return 9.0 + (c / 0.5) * 8.5; // 9:00 AM -> 5:30 PM
  return 17.5 + ((c - 0.5) / 0.5) * 3.5;      // 5:30 PM -> 9:00 PM
}

export function fmtHour(h: number): string {
  const tot = Math.round(h * 60);
  const hh = Math.floor(tot / 60) % 24, mm = tot % 60;
  const ap = hh >= 12 ? 'PM' : 'AM';
  const h12 = hh % 12 || 12;
  return `${h12}:${String(mm).padStart(2, '0')} ${ap}`;
}

/** True solar altitude & compass azimuth (0=N, 90=E, 180=S, 270=W) in radians & degrees. */
export function solarPosition(hour: number, season: Season = 'equinox', latDeg = 26.56) {
  const lat = latDeg * RAD, dec = DECL[season] * RAD;
  const ha = (hour - 12) * 15 * RAD; // hour angle: negative AM (east), positive PM (west)
  const sinAlt = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha);
  const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
  const cosAlt = Math.max(1e-5, Math.cos(alt));
  const cosAz = (Math.sin(dec) - Math.sin(alt) * Math.sin(lat)) / (cosAlt * Math.cos(lat));
  let az = Math.acos(Math.max(-1, Math.min(1, cosAz)));
  if (ha > 0) az = 2 * Math.PI - az; // afternoon -> west
  const altDeg = alt / RAD, azDeg = az / RAD;
  return { alt, az, altDeg, azDeg, label: fmtHour(hour), afterSunset: altDeg < 2 };
}
