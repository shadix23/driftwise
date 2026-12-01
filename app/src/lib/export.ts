// Экспорт предписания для оператора дрона: GeoJSON, KML (DJI SmartFarm и Google Earth читают KML), CSV.
// Снимок привязан к центру участка (lat, lon) и его размерам в метрах.
import type { DriftParams, Plan, Scene } from '../engine/types';

type Row = { n: number; lat: number; lon: number; tlat: number; tlon: number; liters: number; heading: number };

function rows(plan: Plan, scene: Scene, cols: number): Row[] {
  const cellM = scene.widthM / cols;
  const kx = 111320 * Math.cos((scene.lat * Math.PI) / 180);
  const ky = 110540;
  const geo = (c: number, r: number) => ({
    lon: scene.lon + ((c + 0.5) * cellM - scene.widthM / 2) / kx,
    lat: scene.lat - ((r + 0.5) * cellM - scene.heightM / 2) / ky,
  });
  return plan.route.map((i, n) => {
    const p = plan.points[i];
    const a = geo(p.col, p.row);
    const b = geo(p.hitCol, p.hitRow);
    const heading = ((Math.atan2(p.hitCol - p.col, -(p.hitRow - p.row)) * 180) / Math.PI + 360) % 360;
    return { n: n + 1, lat: a.lat, lon: a.lon, tlat: b.lat, tlon: b.lon, liters: p.liters, heading: Math.round(heading) };
  });
}

function save(name: string, text: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function exportPlan(kind: 'geojson' | 'kml' | 'csv', plan: Plan, scene: Scene, cols: number, drift: DriftParams) {
  const rs = rows(plan, scene, cols);
  const base = `driftwise-${scene.id}`;
  const meta = { release_h_m: drift.releaseH, droplet: drift.droplet, wind_ms: drift.wind, wind_from_deg: drift.windDir };
  if (kind === 'geojson') {
    const fc = {
      type: 'FeatureCollection',
      properties: { scene: scene.title, ...meta },
      features: [
        { type: 'Feature', properties: { name: 'route' }, geometry: { type: 'LineString', coordinates: rs.map((r) => [r.lon, r.lat]) } },
        ...rs.map((r) => ({
          type: 'Feature',
          properties: { n: r.n, liters: +r.liters.toFixed(2), heading_deg: r.heading, target: [+r.tlon.toFixed(7), +r.tlat.toFixed(7)], ...meta },
          geometry: { type: 'Point', coordinates: [+r.lon.toFixed(7), +r.lat.toFixed(7)] },
        })),
      ],
    };
    save(`${base}.geojson`, JSON.stringify(fc, null, 1), 'application/geo+json');
  } else if (kind === 'kml') {
    const pts = rs
      .map((r) => `<Placemark><name>${r.n}</name><description>${r.liters.toFixed(2)} л, курс ${r.heading}°, высота ${drift.releaseH} м</description><Point><coordinates>${r.lon.toFixed(7)},${r.lat.toFixed(7)},${drift.releaseH}</coordinates></Point></Placemark>`)
      .join('\n');
    const line = rs.map((r) => `${r.lon.toFixed(7)},${r.lat.toFixed(7)},${drift.releaseH}`).join(' ');
    save(
      `${base}.kml`,
      `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>DriftWise: ${scene.title}</name>\n<Placemark><name>Маршрут</name><LineString><altitudeMode>relativeToGround</altitudeMode><coordinates>${line}</coordinates></LineString></Placemark>\n${pts}\n</Document></kml>`,
      'application/vnd.google-earth.kml+xml',
    );
  } else {
    save(`${base}.csv`, ['n,lat,lon,target_lat,target_lon,liters,heading_deg', ...rs.map((r) => [r.n, r.lat.toFixed(7), r.lon.toFixed(7), r.tlat.toFixed(7), r.tlon.toFixed(7), r.liters.toFixed(2), r.heading].join(','))].join('\n'), 'text/csv');
  }
}
