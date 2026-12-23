/* Vzdálenosti přes openrouteservice (HeiGIT). Odesílají se jen adresy, resp. souřadnice. */
(function () {
  'use strict';
  const BASE = 'https://api.heigit.org';
  async function call(url, opt) {
    let res;
    try { res = await fetch(url, opt); } catch (e) { throw new Error('Službu openrouteservice se nepodařilo kontaktovat. Zkontrolujte připojení, nebo zadejte km ručně.'); }
    if (res.status === 401 || res.status === 403) throw new Error('Služba klíč nepřijala. Zkontrolujte klíč openrouteservice.');
    if (res.status === 429) throw new Error('Je vyčerpaný limit dotazů. Zkuste to později, nebo zadejte km ručně.');
    if (!res.ok) throw new Error(`Služba vrátila chybu ${res.status}. Zkuste to znovu, nebo zadejte km ručně.`);
    return res.json();
  }
  async function geocode(address, key) {
    const j = await call(`${BASE}/pelias/v1/search?${new URLSearchParams({ api_key: key, text: address, size: '1' })}`);
    const f = j.features && j.features[0];
    if (!f) return null;
    return { lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], label: f.properties.label || '' };
  }
  // Vrací matice km a minut; nedostupná dvojice je null.
  async function matrix(points, key) {
    const j = await call(`${BASE}/openrouteservice/v2/matrix/driving-car`, { method: 'POST', headers: { Authorization: key, 'Content-Type': 'application/json' }, body: JSON.stringify({ locations: points.map(p => [p.lon, p.lat]), metrics: ['distance', 'duration'], units: 'km' }) });
    return { km: j.distances, min: j.durations.map(r => r.map(x => x == null ? null : x / 60)) };
  }
  window.Distance = { geocode, matrix, MAX: 50 };
})();
