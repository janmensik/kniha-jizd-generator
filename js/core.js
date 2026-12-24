/* Výpočetní jádro: bez DOM, běží v prohlížeči i v Node (testy). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Core = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Povinný popisek výstupu. Nemá být volitelný: model obsahuje dopočtené
  // jízdy a bez popisku by šel zaměnit za skutečnou evidenci.
  const LABEL = 'KNIJÍZDA – modelová kniha jízd pro kontrolu';
  const TOLERANCE = 0.02;
  const DAY_MS = 86400000;
  const HARD_HOURS = 20; // víc hodin na cestě se do jednoho dne nevejde

  /* ---------- datum ---------- */
  const toMs = iso => Date.parse(iso + 'T00:00:00Z');
  const toIso = ms => new Date(ms).toISOString().slice(0, 10);
  const addDays = (iso, n) => toIso(toMs(iso) + n * DAY_MS);
  const isIso = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(toMs(s)) && toIso(toMs(s)) === s;
  const weekday = iso => (new Date(toMs(iso)).getUTCDay() + 6) % 7; // 0 = pondělí
  const fmtDate = iso => { const [y, m, d] = iso.split('-'); return `${d}.${m}.${y}`; };
  const fmtTime = min => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
  const parseTime = s => { const m = /^(\d{1,2}):(\d{2})/.exec(s || ''); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };

  function easterMonday(year) {
    const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
    return addDays(`${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`, 1);
  }
  const FIXED = ['01-01', '05-01', '05-08', '07-05', '07-06', '09-28', '10-28', '11-17', '12-24', '12-25', '12-26'];
  function isHoliday(iso) {
    if (FIXED.includes(iso.slice(5))) return true;
    const em = easterMonday(+iso.slice(0, 4));
    return iso === em || iso === addDays(em, -3);
  }

  /* ---------- čísla, text ---------- */
  function parseNumber(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    let s = String(v == null ? '' : v).replace(/[\s\u00a0\u202f]/g, '').replace(/(Kč|CZK|km|l)$/i, '');
    if (!s) return null;
    const comma = s.lastIndexOf(','), dot = s.lastIndexOf('.');
    if (comma >= 0 && dot >= 0) s = comma > dot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (comma >= 0) s = s.replace(',', '.');
    else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, '');
    return /^-?\d+(\.\d+)?$/.test(s) ? +s : null;
  }
  function parseOdo(v) { // 125.430 je u tachometru tisícový oddělovač
    const s = String(v == null ? '' : v).trim();
    return /^\d{1,3}([.,]\d{3})+$/.test(s) ? +s.replace(/[.,]/g, '') : parseNumber(s);
  }
  function parseDate(v) {
    const s = String(v == null ? '' : v).trim();
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s), y, mo, d;
    if (m) [, y, mo, d] = m;
    else if ((m = /^(\d{1,2})[./]\s*(\d{1,2})[./]\s*(\d{4}|\d{2})(?!\d)/.exec(s))) { [, d, mo, y] = m; if (y.length === 2) y = '20' + y; }
    else return null;
    const iso = `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
    return isIso(iso) ? iso : null;
  }
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const plateKey = s => norm(s).replace(/ /g, '');

  /* ---------- CSV ---------- */
  function parseCsv(text) {
    text = String(text).replace(/^\uFEFF/, '');
    const first = text.split(/\r?\n/).find(l => l.trim()) || '';
    const sep = [';', '\t', ','].map(c => [c, first.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"' && cell === '') q = true;
      else if (c === sep) { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else if (c !== '\r') cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    const clean = rows.map(r => r.map(c => c.trim())).filter(r => r.some(c => c));
    return { header: clean[0] || [], rows: clean.slice(1) };
  }
  const FUEL_FIELDS = {
    datum: ['datum', 'datum tankovani', 'date', 'datum transakce', 'datum uskutecneni'],
    cas: ['cas', 'time', 'cas transakce'],
    rz: ['rz', 'spz', 'vozidlo', 'registracni znacka'],
    palivo: ['palivo', 'druh paliva', 'phm', 'produkt', 'zbozi'],
    litry: ['litry', 'mnozstvi', 'litru', 'objem', 'mnozstvi l', 'pocet litru', 'l'],
    cena_celkem: ['cena celkem', 'cena', 'castka', 'celkem', 'cena s dph', 'celkem s dph'],
    misto: ['misto', 'cerpaci stanice', 'stanice', 'lokalita', 'mesto', 'misto tankovani'],
    tachometr: ['tachometr', 'stav tachometru', 'km', 'stav km'],
    doklad: ['doklad', 'cislo dokladu', 'uctenka', 'faktura']
  };
  // Jediný zdroj ukázky: zobrazuje ji stránka, stahuje tlačítko a test hlídá shodu s ukazky/tankovani.csv.
  const FUEL_SAMPLE = [
    'datum;cas;rz;palivo;litry;cena_celkem;misto;tachometr;doklad',
    '15.01.2026;07:42;1AB2345;nafta;48,20;1735,00;Kladno;101050;FP26-0012',
    '12.02.2026;16:05;1AB2345;nafta;51,00;1836,00;Brno;;FP26-0044',
    '03.03.2026;;;;39,75;;Plzeň;;'
  ].join('\r\n') + '\r\n';
  function guessMapping(header) {
    const h = header.map(norm), map = {};
    for (const f in FUEL_FIELDS) {
      map[f] = -1;
      for (const alias of FUEL_FIELDS[f]) { const i = h.indexOf(alias); if (i >= 0 && !Object.values(map).includes(i)) { map[f] = i; break; } }
    }
    return map;
  }
  function readFuels(csv, map, plate) {
    const fuels = [], errors = []; let otherPlate = 0;
    csv.rows.forEach((r, i) => {
      const get = f => map[f] >= 0 ? (r[map[f]] || '') : '';
      const date = parseDate(get('datum')), liters = parseNumber(get('litry')), place = get('misto');
      if (plate && get('rz') && plateKey(get('rz')) !== plateKey(plate)) { otherPlate++; return; }
      const bad = [];
      if (!date) bad.push('datum'); if (!(liters > 0)) bad.push('litry'); if (!place) bad.push('místo');
      if (bad.length) { errors.push(`Řádek ${i + 2}: chybí nebo nejde přečíst ${bad.join(', ')}.`); return; }
      const t = parseTime(get('cas'));
      fuels.push({ date, time: t == null ? '' : fmtTime(t), fuel: get('palivo'), liters, price: parseNumber(get('cena_celkem')), place, odo: parseOdo(get('tachometr')), doc: get('doklad') });
    });
    fuels.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    return { fuels, errors, otherPlate };
  }

  /* ---------- náhoda ---------- */
  function rng(seed) { // mulberry32
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  // Náhodná délka zastávky v rozmezí včetně krajů, pokud možno po pěti minutách.
  function randomStay(x, rnd) {
    const lo = Math.ceil(x.stayMin), hi = Math.max(lo, Math.floor(x.stayMax)), a = Math.ceil(lo / 5), b = Math.floor(hi / 5);
    return a <= b ? 5 * (a + Math.floor(rnd() * (b - a + 1))) : lo + Math.floor(rnd() * (hi - lo + 1));
  }
  function shuffle(arr, rnd) { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; }

  /* ---------- vstupy ---------- */
  const pairKey = (a, b) => `${a}|${b}`;
  function pairOf(state, a, b) { return state.pairs[pairKey(a, b)] || state.pairs[pairKey(b, a)] || null; }

  function targets(state) {
    const p = state.period, total = Math.round(p.odoEnd - p.odoStart);
    const priv = p.privateMode === 'pct' ? Math.round(total * (p.privateValue || 0) / 100) : Math.round(p.privateValue || 0);
    return { total, priv, business: total - priv };
  }
  // Proč se podle nastavení ten den nejezdí, prázdný text znamená běžný den jízd.
  function dayBlock(state, iso) {
    const d = state.days;
    if (d.exclusions.some(x => x.from && x.from <= iso && iso <= (x.to || x.from))) return 'výluka';
    if (!d.holidays && isHoliday(iso)) return 'státní svátek';
    return d.weekdays[weekday(iso)] ? '' : ['pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota', 'neděle'][weekday(iso)];
  }
  // V den tankování auto prokazatelně jelo, proto se počítá i mimo nastavené dny.
  function eligibleDays(state) {
    const out = [], fueled = new Set(state.fuels.map(f => f.date));
    for (let iso = state.period.from; iso <= state.period.to; iso = addDays(iso, 1)) if (fueled.has(iso) || !dayBlock(state, iso)) out.push(iso);
    return out;
  }
  function validate(state) {
    const e = [], p = state.period, d = state.days;
    if (!state.vehicle.plate.trim()) e.push('Vyplňte registrační značku vozidla.');
    if (!isIso(p.from) || !isIso(p.to)) e.push('Vyplňte začátek a konec období.');
    else if (p.from > p.to) e.push('Začátek období je později než konec.');
    else if (toMs(p.to) - toMs(p.from) > 3 * 366 * DAY_MS) e.push('Období může mít nejvýše tři roky.');
    if (p.odoStart == null || p.odoEnd == null) e.push('Vyplňte stav tachometru na začátku a na konci.');
    else if (p.odoEnd <= p.odoStart) e.push('Tachometr na konci musí být vyšší než na začátku.');
    else { const t = targets(state); if (t.priv < 0 || t.business < 0) e.push('Soukromé km musí být mezi nulou a celkovým nájezdem.'); }
    if (!d.weekdays.some(Boolean)) e.push('Vyberte alespoň jeden den v týdnu.');
    if (parseTime(d.earliest) == null || parseTime(d.latest) == null || parseTime(d.earliest) > parseTime(d.latest)) e.push('Zkontrolujte rozmezí času prvního odjezdu.');
    if (!(d.maxTrips >= 1 && d.maxTrips <= 10)) e.push('Počet cest za den musí být 1 až 10.');
    if (!(d.speed >= 10 && d.speed <= 130)) e.push('Průměrná rychlost musí být 10 až 130 km/h.');
    if (!state.home.name.trim()) e.push('Vyplňte hlavní adresu.');
    const used = state.places.filter(x => x.weight > 0);
    if (!used.length) e.push('Přidejte alespoň jednu lokalitu s četností vyšší než nula.');
    for (const x of used) {
      const n = x.name.trim() || 'Lokalita bez názvu';
      if (!x.name.trim()) e.push('Každá lokalita potřebuje název.');
      if (!(x.km > 0)) e.push(`${n}: chybí vzdálenost z hlavní adresy.`);
      if (!(x.stayMin >= 1 && x.stayMax >= 1)) e.push(`${n}: vyplňte nejkratší a nejdelší zastávku.`);
      else if (x.stayMin > x.stayMax) e.push(`${n}: nejkratší zastávka je delší než nejdelší.`);
      else if (x.km > 0 && (2 * (x.min > 0 ? x.min : x.km / d.speed * 60) + x.stayMax) / 60 > HARD_HOURS) e.push(`${n}: cesta tam a zpět s nejdelší zastávkou se nevejde do jednoho dne.`);
      if (!x.reasons.some(r => r.trim())) e.push(`${n}: chybí důvod jízdy.`);
    }
    return [...new Set(e)];
  }

  /* ---------- výběr cest ---------- */
  function buildTours(state) {
    const speed = state.days.speed, used = state.places.filter(p => p.weight > 0);
    const W = used.reduce((s, p) => s + p.weight, 0);
    const leg = (km, min) => ({ km: Math.max(1, Math.round(km)), min: Math.max(5, Math.ceil((min > 0 ? min : km / speed * 60) / 5) * 5) });
    const mk = (stops, legs, p) => ({ stops, legs, p, km: legs.reduce((s, l) => s + l.km, 0), min: legs.reduce((s, l) => s + l.min, 0) + stops.reduce((s, x) => s + x.stayMax, 0) });
    const singles = used.map(x => mk([x], [leg(x.km, x.min), leg(x.km, x.min)], x.weight / W));
    const chains = [], share = Math.min(100, Math.max(0, state.days.chainPct || 0)) / 100;
    if (share > 0) for (const a of used) for (const b of used) {
      if (a === b) continue;
      const ab = pairOf(state, a.id, b.id);
      if (!ab || !(ab.km > 0)) continue;
      const t = mk([a, b], [leg(a.km, a.min), leg(ab.km, ab.min), leg(b.km, b.min)], a.weight * b.weight);
      if (t.min / 60 <= HARD_HOURS) chains.push(t);
    }
    if (chains.length) {
      const s = chains.reduce((x, t) => x + t.p, 0);
      chains.forEach(t => { t.p = t.p / s * share; });
      singles.forEach(t => { t.p *= 1 - share; });
    }
    return singles.concat(chains).filter(t => t.p > 0);
  }
  // Posune četnosti jen tolik, aby průměrná délka cesty vyšla na potřebnou.
  function tilt(tours, mean) {
    const base = tours.reduce((s, t) => s + t.p * t.km, 0);
    const at = l => { const w = tours.map(t => t.p * Math.exp(l * (t.km - mean) / base)), s = w.reduce((a, b) => a + b, 0); return w.map(x => x / s); };
    const avg = w => w.reduce((s, x, i) => s + x * tours[i].km, 0);
    let lo = -30, hi = 30;
    for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (avg(at(m)) < mean) lo = m; else hi = m; }
    return at((lo + hi) / 2);
  }
  function pickTours(tours, target, minN, maxN, rnd) {
    const info = { shifted: false };
    if (target <= 0 || maxN <= 0) return { picked: [], info };
    const kms = tours.map(t => t.km), min = Math.min(...kms), max = Math.max(...kms);
    const mean = tours.reduce((s, t) => s + t.p * t.km, 0);
    let n = Math.min(maxN, Math.max(minN, Math.round(target / mean), 1));
    n = Math.min(n, Math.floor(target / min));
    if (n <= 0) return { picked: [], info };
    const need = Math.min(max, Math.max(min, target / n));
    let probs = tours.map(t => t.p);
    if (Math.abs(need - mean) / mean > 0.03 && max > min) { probs = tilt(tours, need); info.shifted = Math.abs(need - mean) / mean > 0.15; }
    // systematický výběr drží zadané četnosti s odchylkou nejvýše jedné cesty
    const picked = []; let acc = 0; const u = rnd();
    probs.forEach((p, i) => { const a = Math.ceil(acc * n - u - 1e-9); acc += p; const b = Math.ceil(acc * n - u - 1e-9); for (let k = a; k < b; k++) picked.push(tours[i]); });
    const cum = []; probs.reduce((s, p, i) => (cum[i] = s + p), 0);
    const draw = () => { const r = rnd() * cum[cum.length - 1]; const i = cum.findIndex(c => r <= c); return tours[i < 0 ? tours.length - 1 : i]; };
    const cost = d => d >= 0 ? d : -3 * d;
    let diff = target - picked.reduce((s, t) => s + t.km, 0);
    const good = Math.max(1, target * 0.002);
    for (let it = 0; it < 6000 && !(diff >= 0 && diff <= good); it++) {
      const c = draw(), i = Math.floor(rnd() * picked.length), mode = rnd();
      if (mode < 0.1 && picked.length < maxN) { if (cost(diff - c.km) < cost(diff)) { picked.push(c); diff -= c.km; } }
      else if (mode < 0.2 && picked.length > Math.max(1, minN)) { if (cost(diff + picked[i].km) < cost(diff)) { diff += picked[i].km; picked.splice(i, 1); } }
      else if (picked.length) { const nd = diff + picked[i].km - c.km; if (cost(nd) < cost(diff)) { picked[i] = c; diff = nd; } }
    }
    while (diff < 0 && picked.length) { // tachometr se nikdy nepřekročí
      let k = 0; picked.forEach((t, i) => { const a = picked[k].km + diff, b = t.km + diff; if ((b >= 0 && (a < 0 || b < a)) || (a < 0 && b > a)) k = i; });
      diff += picked[k].km; picked.splice(k, 1);
    }
    return { picked, info };
  }

  /* ---------- rozložení do dnů ---------- */
  function assignDays(picked, days, maxTrips, rnd) {
    const plan = new Map(days.map(d => [d, []])), dropped = [];
    const hours = d => plan.get(d).reduce((s, t) => s + t.min + 30, 0) / 60;
    const order = shuffle(picked.slice(), rnd).sort((a, b) => b.min - a.min);
    const first = shuffle(order.slice(0, days.length), rnd), extra = order.slice(days.length);
    const n = first.length, used = new Set();
    first.forEach((t, k) => {
      let i = Math.min(days.length - 1, Math.floor((k + rnd()) * days.length / n));
      while (used.has(i)) i = (i + 1) % days.length;
      used.add(i); plan.get(days[i]).push({ ...t });
    });
    for (const t of extra) {
      const free = days.filter(d => plan.get(d).length < maxTrips);
      const ok = free.filter(d => hours(d) + t.min / 60 <= 12);
      const pool = ok.length ? ok : free.filter(d => hours(d) + t.min / 60 <= HARD_HOURS);
      if (!pool.length) { dropped.push(t); continue; }
      const least = Math.min(...pool.map(d => plan.get(d).length)), best = pool.filter(d => plan.get(d).length === least);
      plan.get(best[Math.floor(rnd() * best.length)]).push({ ...t });
    }
    return { plan, dropped };
  }

  // Obec z názvu nebo adresy: část mezi čárkami bez čísel, tedy "Ulice 1, 110 00 Praha 5" dá i "praha".
  const segments = v => String(v || '').split(/[,;()]| [-–] /).map(x => norm(x.replace(/\d+/g, ' '))).filter(x => x.length >= 3 && !['cesko', 'ceska republika', 'czechia'].includes(x));
  const placeMatches = (fuelPlace, x) => {
    const f = norm(fuelPlace); if (!f) return false;
    const has = (a, b) => b.length >= 3 && (` ${a} `).includes(` ${b} `);
    return [x.name, x.address].some(v => { const n = norm(v); return n && (has(n, f) || has(f, n) || segments(v).some(p => has(f, p))); });
  };
  // Lokality, ke kterým stanice patří: podle názvu obce a podle ručního přiřazení stanic po trase.
  function stationOf(state, fuelPlace) {
    const key = norm(fuelPlace), st = state.stations || {}, manual = Object.hasOwn(st, key) ? st[key] : [];
    const auto = state.places.filter(p => p.weight > 0 && placeMatches(fuelPlace, p)).map(p => p.id), autoHome = placeMatches(fuelPlace, state.home);
    const ids = state.places.filter(p => p.weight > 0 && (auto.includes(p.id) || manual.includes(p.id))).map(p => p.id);
    return { key, auto, autoHome, manual, ids, home: autoHome || manual.includes('home') };
  }
  // Tankování jízdy nepřidává, jen přesune vhodnou cestu na den tankování.
  function alignFuels(plan, fuels, state) {
    const { everyDay, maxTrips } = state.days, dates = new Set(fuels.map(f => f.date));
    const dayMin = a => a.reduce((s, t) => s + t.min + 30, 0) / 60;
    // U hlavní adresy vyhoví kterákoli cesta. Tankování vázaná na lokalitu mají přednost, aby jim cesty nezabrala ostatní.
    const jobs = fuels.map(f => { const m = stationOf(state, f.place); return { date: f.date, ids: m.home ? [] : m.ids }; }).sort((a, b) => (a.ids.length || 1e6) - (b.ids.length || 1e6));
    for (const { date, ids } of jobs) {
      const today = plan.get(date); if (!today) continue;
      const fits = t => !ids.length || t.stops.some(s => ids.includes(s.id));
      const hit = today.find(t => fits(t) && t.pinned) || today.find(fits); if (hit) { hit.pinned = true; continue; }
      const j = today.findIndex(t => !t.pinned); let best = null;
      if (j < 0 && today.length && today.length >= maxTrips) continue;
      for (const [d, ts] of plan) {
        if (d === date) continue;
        ts.forEach((t, i) => {
          if (t.pinned || (today.length && !fits(t))) return;
          const score = Math.abs(toMs(d) - toMs(date)) / DAY_MS + (fits(t) ? 0 : 1e6) + (dates.has(d) ? 1e3 : 0) + (j < 0 && everyDay && ts.length === 1 ? 1e5 : 0);
          if (best && score >= best.score) return;
          const na = today.slice(), nb = ts.slice(); if (j < 0) { na.push(t); nb.splice(i, 1); } else { na[j] = t; nb[i] = today[j]; }
          if ((na.length > 1 && dayMin(na) > HARD_HOURS) || (nb.length > 1 && dayMin(nb) > HARD_HOURS)) return;
          best = { score, d, na, nb, t };
        });
      }
      if (best) { best.t.pinned = true; plan.set(date, best.na); plan.set(best.d, best.nb); }
    }
  }

  function splitByMonth(km, from, to) {
    const parts = [];
    for (let d = from; d <= to; d = addDays(d, 1)) { const m = d.slice(0, 7); const last = parts[parts.length - 1]; if (last && last.m === m) { last.days++; last.end = d; } else parts.push({ m, days: 1, end: d }); }
    const total = parts.reduce((s, p) => s + p.days, 0); let acc = 0, done = 0;
    parts.forEach(p => { acc += p.days; const upTo = Math.round(km * acc / total); p.km = upTo - done; done = upTo; });
    return parts;
  }

  /* ---------- hlavní výpočet ---------- */
  function generate(state, seed) {
    const errors = validate(state); if (errors.length) throw new Error(errors.join('\n'));
    const rnd = rng(seed), warnings = [], t = targets(state), days = eligibleDays(state), d = state.days;
    if (!days.length) throw new Error('V období nezbyl žádný den, kdy se smí jezdit. Upravte dny jízd nebo výluky.');
    const tours = buildTours(state);
    if (d.chainPct > 0 && state.places.filter(p => p.weight > 0).length > 1 && !tours.some(x => x.stops.length > 1)) warnings.push('Spojené cesty se nevytvořily, protože chybí vzdálenosti mezi lokalitami. Dohledejte je nebo zadejte ručně.');
    const { picked, info } = pickTours(tours, t.business, d.everyDay ? days.length : 0, days.length * d.maxTrips, rnd);
    if (info.shifted) warnings.push('Zadaným četnostem lokalit nájezd neodpovídá, poměr kratších a delších cest se proto posunul. Podíly jsou v souhrnu.');
    const { plan, dropped } = assignDays(picked, days, d.maxTrips, rnd);
    if (dropped.length) warnings.push(`${dropped.length} cest se nevešlo do dostupných dnů a zůstalo v nevysvětlených km.`);
    const inPeriod = state.fuels.filter(f => f.date >= state.period.from && f.date <= state.period.to);
    alignFuels(plan, inPeriod, state);
    const empty = days.filter(x => !plan.get(x).length).length;
    if (d.everyDay && empty) warnings.push(`Vozidlo má jezdit každý povolený den, ale na ${empty} dnů nezbyly kilometry nebo čas.`);

    const rows = [], early = parseTime(d.earliest), late = parseTime(d.latest), five = x => Math.round(x / 5) * 5;
    let tripKm = 0, lateDays = 0;
    for (const [date, ts] of plan) {
      if (!ts.length) continue;
      shuffle(ts, rnd);
      const seq = []; let clock = five(early + rnd() * (late - early));
      ts.forEach((tour, k) => {
        if (k) clock += five(15 + rnd() * 30);
        let from = state.home.name;
        tour.legs.forEach((leg, i) => {
          const stop = tour.stops[i], reasons = stop ? stop.reasons.filter(r => r.trim()) : null;
          const r = { date, dep: clock, arr: clock + leg.min, from, to: stop ? stop.name : state.home.name, placeId: stop ? stop.id : null,
            purpose: stop ? reasons[Math.floor(rnd() * reasons.length)].trim() : 'návrat', km: leg.km, kind: 'služební' };
          clock = r.arr; from = r.to; seq.push(r); tripKm += leg.km;
          if (stop) clock += randomStay(stop, rnd);
        });
      });
      let end = seq[seq.length - 1].arr;
      if (end > 1435) { const s = Math.min(seq[0].dep, end - 1435); seq.forEach(r => { r.dep -= s; r.arr -= s; }); end -= s; }
      if (end > 1320) lateDays++;
      rows.push(...seq);
    }
    if (lateDays) warnings.push(`V ${lateDays} dnech končí jízda až po 22:00. Zkontrolujte vzdálenosti a délku zastávek.`);
    const unexplained = t.business - tripKm;
    if (unexplained > t.total * TOLERANCE) warnings.push(`Nevysvětlené km přesahují 2 % nájezdu (${unexplained} km). Zadaným lokalitám a dnům nájezd neodpovídá.`);

    if (t.priv > 0) splitByMonth(t.priv, state.period.from, state.period.to).forEach(p => { if (p.km) rows.push({ date: p.end, dep: null, arr: null, from: '', to: '', purpose: 'soukromé jízdy za měsíc souhrnně', km: p.km, kind: 'soukromá' }); });
    rows.sort((a, b) => a.date.localeCompare(b.date) || (a.dep == null ? 9999 : a.dep) - (b.dep == null ? 9999 : b.dep));
    if (unexplained > 0) rows.push({ date: state.period.to, dep: null, arr: null, from: '', to: '', purpose: 'nevysvětlené km', km: unexplained, kind: 'nevysvětlené' });
    let odo = Math.round(state.period.odoStart);
    rows.forEach(r => { r.odoFrom = odo; odo += r.km; r.odoTo = odo; });

    const months = {};
    rows.forEach(r => { const m = months[r.date.slice(0, 7)] || (months[r.date.slice(0, 7)] = { business: 0, private: 0, unexplained: 0 }); m[{ 'služební': 'business', 'soukromá': 'private', 'nevysvětlené': 'unexplained' }[r.kind]] += r.km; });
    const W = state.places.reduce((s, p) => s + (p.weight > 0 ? p.weight : 0), 0), visitsAll = rows.filter(r => r.placeId).length;
    const places = state.places.filter(p => p.weight > 0).map(p => { const v = rows.filter(r => r.placeId === p.id).length; return { name: p.name, visits: v, share: visitsAll ? v / visitsAll : 0, wanted: p.weight / W }; });
    return { seed, rows, warnings, months, places, totals: { ...t, trips: tripKm, unexplained, count: [...plan.values()].reduce((s, a) => s + a.length, 0), days: days.length, usedDays: days.length - empty }, fuel: checkFuels(state, rows) };
  }

  // Nájezd, který odpovídá natankovaným litrům v období a zadané průměrné spotřebě.
  function fuelKm(state) {
    const p = state.period, used = state.fuels.filter(f => f.date >= p.from && f.date <= p.to), avg = state.vehicle.consumption;
    const liters = used.reduce((s, f) => s + f.liters, 0);
    return { count: used.length, skipped: state.fuels.length - used.length, liters, km: used.length && avg > 0 ? Math.round(liters / avg * 100) : null };
  }

  /* ---------- kontrola tankování ---------- */
  // Vrací všechna načtená tankování. Stav: problém = nesedí s modelem, poznámka = stojí za pozornost nebo doplnění.
  const FUEL_STATUS = { ok: 'v pořádku', note: 'poznámka', problem: 'problém', outside: 'mimo období' };
  function checkFuels(state, rows) {
    const v = state.vehicle, p = state.period, total = targets(state).total, nameOf = ids => [...new Set(ids)].map(id => (state.places.find(x => x.id === id) || {}).name).filter(Boolean).join(', ');
    const res = { items: [], liters: 0, price: 0, consumption: null, notes: [], count: { ok: 0, note: 0, problem: 0, outside: 0 } };
    let prev = null;
    for (const f of state.fuels) {
      const problems = [], notes = []; let info = '';
      const outside = f.date < p.from || f.date > p.to;
      if (outside) info = 'mimo zvolené období, do součtů se nepočítá';
      else {
        const visits = rows.filter(r => r.date === f.date && r.placeId).map(r => r.placeId), m = stationOf(state, f.place), block = dayBlock(state, f.date);
        if (!visits.length) problems.push('v modelu se ten den nejede');
        else {
          info = `v modelu se ten den jede na: ${nameOf(visits)}`;
          if (!m.home && !m.ids.length) notes.push('stanice není přiřazená k žádné lokalitě, místo proto nejde ověřit');
          else if (!m.home && !visits.some(id => m.ids.includes(id))) problems.push(`chybí cesta, která by odpovídala stanici (${nameOf(m.ids)})`);
        }
        if (v.tank > 0 && f.liters > v.tank) problems.push(`natankováno víc, než je objem nádrže (${v.tank} l)`);
        if (block) notes.push(`tankování mimo nastavené dny jízd (${block})`);
        if (f.odo != null) {
          if (f.odo < p.odoStart || f.odo > p.odoEnd) problems.push('tachometr je mimo zadaný rozsah');
          else {
            const before = rows.filter(r => r.date <= f.date && r.kind !== 'nevysvětlené').pop(), odo = before ? before.odoTo : p.odoStart, diff = Math.round(f.odo - odo);
            if (Math.abs(diff) > Math.max(300, total * 0.05)) problems.push(`tachometr při tankování je o ${Math.abs(diff)} km ${diff > 0 ? 'vyšší' : 'nižší'} než v modelu`);
          }
          if (prev != null && f.odo < prev) problems.push('tachometr je nižší než při předchozím tankování');
          prev = f.odo;
        }
        res.liters += f.liters; res.price += f.price || 0;
      }
      const status = outside ? 'outside' : problems.length ? 'problem' : notes.length ? 'note' : 'ok';
      res.count[status]++; res.items.push({ ...f, status, problems, notes, detail: [...problems, ...notes, info].filter(Boolean).join('; ') });
    }
    if (res.items.length === res.count.outside) return res;
    res.consumption = total > 0 ? res.liters / total * 100 : null;
    if (v.consumption > 0 && res.consumption != null) {
      const dev = res.consumption / v.consumption - 1;
      if (Math.abs(dev) > 0.15) res.notes.push(`Spotřeba podle tankování je ${res.consumption.toFixed(1).replace('.', ',')} l/100 km, tedy o ${Math.abs(Math.round(dev * 100))} % ${dev > 0 ? 'vyšší' : 'nižší'} než zadaná.`);
    }
    return res;
  }

  return { LABEL, TOLERANCE, toMs, addDays, isIso, weekday, fmtDate, fmtTime, parseTime, isHoliday, parseNumber, parseOdo, parseDate, norm, parseCsv, FUEL_FIELDS, FUEL_SAMPLE, guessMapping, readFuels, pairKey, pairOf, targets, eligibleDays, validate, generate, placeMatches, stationOf, dayBlock, FUEL_STATUS, fuelKm };
});
