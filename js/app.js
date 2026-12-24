(function () {
  'use strict';
  const C = window.Core, O = window.Output, esc = O.esc, $ = id => document.getElementById(id);
  // Klíče úložiště mají původní název aplikace, aby po přejmenování nezmizela uložená data.
  const KEY = 'grenko.state', RKEY = 'grenko.result', OKEY = 'grenko.orsKey', RVER = 3; // RVER zvýšit, když se změní výpočet
  const FREQ = [[0, 'nejezdí se'], [1, 'výjimečně'], [3, 'občas'], [6, 'často'], [10, 'velmi často']];
  const DAYS = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'];
  const uid = () => 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
  const newPlace = () => ({ id: uid(), name: '', address: '', km: null, min: null, auto: false, geo: null, weight: 3, stayMin: 30, stayMax: 90, reasons: ['konzultace s klientem'] });

  function defaults() {
    const y = new Date().getFullYear();
    return {
      vehicle: { company: '', ico: '', plate: '', make: '', fuel: 'nafta', driver: '', consumption: null, tank: null },
      period: { from: `${y}-01-01`, to: `${y}-12-31`, odoStart: null, odoEnd: null, privateMode: 'km', privateValue: 0 },
      days: { weekdays: [true, true, true, true, true, false, false], everyDay: false, holidays: false, exclusions: [], maxTrips: 2, earliest: '07:00', latest: '09:00', speed: 60, chainPct: 10 },
      home: { name: '', address: '', geo: null }, places: [newPlace()], pairs: {}, stations: {}, fuels: []
    };
  }
  // Starší data mají jednu délku zastávky, která se losovala s odchylkou 20 %.
  function stayRange(p, num) {
    const old = num(p.stay);
    if (old > 0 && p.stayMin === undefined && p.stayMax === undefined) { const r = k => Math.max(5, Math.round(old * k / 5) * 5); return { stayMin: r(0.8), stayMax: r(1.2) }; }
    return { stayMin: num(p.stayMin), stayMax: num(p.stayMax) };
  }
  // Převezme jen známá pole se správným typem, záloha může být poškozená nebo cizí.
  function normalize(raw) {
    const d = defaults(), obj = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {}, arr = x => Array.isArray(x) ? x : [];
    const str = x => typeof x === 'string' ? x : '', num = x => typeof x === 'number' && isFinite(x) ? x : null;
    const geo = g => g && num(g.lon) != null && num(g.lat) != null ? { q: str(g.q), lon: g.lon, lat: g.lat, label: str(g.label) } : null;
    raw = obj(raw);
    for (const part of ['vehicle', 'period', 'days']) for (const k in d[part]) {
      const v = obj(raw[part])[k], def = d[part][k];
      if (def === null) d[part][k] = num(v); else if (typeof v === typeof def && !Array.isArray(def)) d[part][k] = v;
    }
    if (arr(obj(raw.days).weekdays).length === 7) d.days.weekdays = raw.days.weekdays.map(Boolean);
    d.days.exclusions = arr(obj(raw.days).exclusions).map(obj).map(x => ({ from: str(x.from), to: str(x.to), note: str(x.note) }));
    const h = obj(raw.home); d.home = { name: str(h.name), address: str(h.address), geo: geo(h.geo) };
    d.places = arr(raw.places).map(obj).map(p => ({ id: str(p.id) || uid(), name: str(p.name), address: str(p.address), km: num(p.km), min: num(p.min), auto: !!p.auto, geo: geo(p.geo), weight: Math.max(0, num(p.weight) || 0), ...stayRange(p, num), reasons: arr(p.reasons).map(str) }));
    for (const k in obj(raw.pairs)) { const p = obj(raw.pairs[k]); if (num(p.km) > 0) d.pairs[k] = { km: p.km, min: num(p.min), auto: !!p.auto }; }
    const ids = new Set(['home', ...d.places.map(x => x.id)]);
    for (const [k, v] of Object.entries(obj(raw.stations))) { const list = [...new Set(arr(v))].filter(x => ids.has(x)); if (C.norm(k) && list.length) d.stations[C.norm(k)] = list; }
    d.fuels = arr(raw.fuels).map(obj).filter(f => C.isIso(f.date) && num(f.liters) > 0).map(f => ({ date: f.date, time: str(f.time), fuel: str(f.fuel), liters: f.liters, price: num(f.price), place: str(f.place), odo: num(f.odo), doc: str(f.doc) }));
    return d;
  }
  const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  function store(k, v) { try { localStorage.setItem(k, v); } catch (e) { notice('Prohlížeč data neuložil. Uložte si zálohu do souboru.', true); } }

  let state = normalize(load(KEY) || defaults()), result = null, csv = null, outdated = false;
  try { // výsledek se počítá znovu ze zadání a seedu, takže nemůže být podvržený ani poškozený
    const saved = load(RKEY); if (saved && saved.version !== RVER) outdated = true; else if (saved) { const st = normalize(saved.state); result = { state: st, data: C.generate(st, saved.seed) }; }
  } catch (e) { result = null; }

  function notice(text, error) { const n = $('notice'); n.textContent = text; n.className = 'notice' + (error ? ' error' : ''); n.hidden = !text; }
  function save() { store(KEY, JSON.stringify(state)); derived(); }
  function derived() {
    const p = state.period;
    if (p.odoStart != null && p.odoEnd > p.odoStart) { const t = C.targets(state); $('targetInfo').textContent = `Nájezd ${O.num(t.total)} km, z toho služební ${O.num(t.business)} km a soukromé ${O.num(t.priv)} km.`; } else $('targetInfo').textContent = '';
    $('fuelInfo').textContent = state.fuels.length ? `Načteno ${state.fuels.length} tankování, celkem ${O.num(state.fuels.reduce((s, f) => s + f.liters, 0), 2)} l.` : 'Zatím není načtené žádné tankování.';
    $('fuelClear').hidden = !state.fuels.length;
    $('fuelKm').hidden = !state.fuels.length; $('fuelKm').innerHTML = state.fuels.length ? fuelKmHtml() : '';
    renderStations();
    $('stale').hidden = !result || JSON.stringify(result.state) === JSON.stringify(state);
  }
  function fuelKmHtml() {
    const p = state.period, f = C.fuelKm(state);
    if (!f.count) return 'Doporučený nájezd nejde spočítat, žádné tankování nespadá do zvoleného období.';
    if (f.km == null) return 'Pro doporučený nájezd vyplňte u vozidla spotřebu (l/100 km).';
    let s = `<strong>Doporučený nájezd: ${O.num(f.km)} km.</strong> Odpovídá ${O.num(f.liters, 2)} l natankovaným v období při spotřebě ${show(state.vehicle.consumption)} l/100 km.`;
    if (f.skipped) s += ` Tankování mimo období (${f.skipped}) se nepočítají.`;
    if (p.odoStart != null && p.odoEnd > p.odoStart) {
      const total = C.targets(state).total, diff = total - f.km;
      s += diff ? ` Zadaný nájezd podle tachometru je ${O.num(total)} km, tedy o ${O.num(Math.abs(diff))} km ${diff > 0 ? 'vyšší' : 'nižší'}.` : ' Zadaný nájezd podle tachometru je stejný.';
    } else if (p.odoStart != null) s += ` Tachometr na konci by byl ${O.num(p.odoStart + f.km)} km.`;
    return s;
  }
  function download(data, name, type) {
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([data], { type }));
    a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  /* ---------- formulář ---------- */
  const show = v => v == null ? '' : String(v).replace('.', ',');
  function readNum(el, type) { const v = type === 'odo' ? C.parseOdo(el.value) : C.parseNumber(el.value); el.classList.toggle('bad', el.value.trim() !== '' && (v == null || v < 0)); return v != null && v >= 0 ? v : null; }
  document.querySelectorAll('[data-bind]').forEach(el => {
    const [a, b] = el.dataset.bind.split('.');
    el.addEventListener('input', () => {
      state[a][b] = el.type === 'checkbox' ? el.checked : el.dataset.type ? readNum(el, el.dataset.type) : el.value;
      if (a === 'home') { dropAuto(null); renderPlaces(true); }
      save();
    });
  });
  function fill() {
    document.querySelectorAll('[data-bind]').forEach(el => { const [a, b] = el.dataset.bind.split('.'), v = state[a][b]; el.classList.remove('bad'); if (el.type === 'checkbox') el.checked = v; else el.value = el.type === 'number' ? (v == null ? '' : v) : el.dataset.type ? show(v) : v; });
    renderDays(); renderExclusions(); renderPlaces(); renderPairs(); derived();
  }
  function renderDays() { $('weekdays').innerHTML = DAYS.map((d, i) => `<label><input type="checkbox" data-day="${i}"${state.days.weekdays[i] ? ' checked' : ''}> ${d}</label>`).join(''); }
  $('weekdays').addEventListener('change', e => { state.days.weekdays[+e.target.dataset.day] = e.target.checked; save(); });
  $('presetWork').onclick = () => { state.days.weekdays = DAYS.map((_, i) => i < 5); state.days.holidays = false; state.days.everyDay = false; fill(); save(); };
  $('presetAll').onclick = () => { state.days.weekdays = DAYS.map(() => true); state.days.holidays = true; state.days.everyDay = true; fill(); save(); };

  function renderExclusions() { $('exclusions').innerHTML = state.days.exclusions.map((x, i) => `<div class="line" data-i="${i}"><label>Od<input type="date" data-f="from" value="${esc(x.from)}"></label><label>Do<input type="date" data-f="to" value="${esc(x.to)}"></label><label>Poznámka<input data-f="note" value="${esc(x.note)}"></label><button type="button" data-del>Odebrat</button></div>`).join(''); }
  $('exclusions').addEventListener('input', e => { state.days.exclusions[+e.target.closest('[data-i]').dataset.i][e.target.dataset.f] = e.target.value; save(); });
  $('exclusions').addEventListener('click', e => { if (e.target.dataset.del === undefined) return; state.days.exclusions.splice(+e.target.closest('[data-i]').dataset.i, 1); renderExclusions(); save(); });
  $('addExclusion').onclick = () => { state.days.exclusions.push({ from: '', to: '', note: '' }); renderExclusions(); save(); };

  const query = x => (x.address.trim() || x.name.trim());
  const geoNote = x => x.geo && x.geo.q === query(x) ? `Nalezeno: ${x.geo.label}` : '';
  // soft: jen doplní dopočtené hodnoty, aby psaní do tabulky neztratilo kurzor
  function renderPlaces(soft) {
    $('homeGeo').textContent = geoNote(state.home);
    if (soft) { state.places.forEach((p, i) => { const tr = $('places').tBodies[0].rows[i]; if (tr) { tr.querySelector('small').textContent = geoNote(p); const km = tr.querySelector('[data-f=km]'); if (km !== document.activeElement) km.value = show(p.km); } }); return; }
    $('places').tBodies[0].innerHTML = state.places.map((p, i) => {
      const opts = FREQ.some(f => f[0] === p.weight) ? FREQ : [...FREQ, [p.weight, `váha ${show(p.weight)}`]];
      return `<tr data-i="${i}"><td><input data-f="name" aria-label="Název lokality" value="${esc(p.name)}"></td><td><input data-f="address" aria-label="Adresa lokality" value="${esc(p.address)}"><small>${esc(geoNote(p))}</small></td><td><input data-f="km" aria-label="Kilometry tam" inputmode="decimal" value="${show(p.km)}"></td><td><select data-f="weight" aria-label="Jak často">${opts.map(([v, t]) => `<option value="${v}"${v === p.weight ? ' selected' : ''}>${t}</option>`).join('')}</select></td><td><div class="range"><input data-f="stayMin" aria-label="Nejkratší zastávka v minutách" inputmode="numeric" value="${show(p.stayMin)}"><span>až</span><input data-f="stayMax" aria-label="Nejdelší zastávka v minutách" inputmode="numeric" value="${show(p.stayMax)}"></div></td><td><textarea data-f="reasons" aria-label="Důvody jízdy" rows="2">${esc(p.reasons.join('\n'))}</textarea></td><td><button type="button" data-del>Odebrat</button></td></tr>`;
    }).join('');
  }
  // Po změně adresy už dohledané vzdálenosti neplatí. Ručně zadané zůstávají.
  function dropAuto(place) {
    if (!place) state.places.forEach(p => { if (p.auto && !(state.home.geo && state.home.geo.q === query(state.home))) { p.km = null; p.min = null; p.auto = false; } });
    else if (!(place.geo && place.geo.q === query(place))) {
      if (place.auto) { place.km = null; place.min = null; place.auto = false; }
      for (const k in state.pairs) if (state.pairs[k].auto && k.split('|').includes(place.id)) delete state.pairs[k];
    }
  }
  $('places').addEventListener('input', e => {
    const f = e.target.dataset.f, p = state.places[+e.target.closest('tr').dataset.i]; if (!f) return;
    if (f === 'km') { p.km = readNum(e.target); p.min = null; p.auto = false; }
    else if (f === 'stayMin' || f === 'stayMax') p[f] = readNum(e.target);
    else if (f === 'weight') p.weight = +e.target.value;
    else if (f === 'reasons') p.reasons = e.target.value.split('\n').filter(x => x.trim());
    else { p[f] = e.target.value; dropAuto(p); renderPlaces(true); }
    renderPairs(); save();
  });
  $('places').addEventListener('click', e => {
    if (e.target.dataset.del === undefined) return;
    const [p] = state.places.splice(+e.target.closest('tr').dataset.i, 1);
    for (const k in state.pairs) if (k.split('|').includes(p.id)) delete state.pairs[k];
    for (const k in state.stations) { state.stations[k] = state.stations[k].filter(x => x !== p.id); if (!state.stations[k].length) delete state.stations[k]; }
    renderPlaces(); renderPairs(); save();
  });
  $('addPlace').onclick = () => { state.places.push(newPlace()); renderPlaces(); renderPairs(); save(); $('places').tBodies[0].lastElementChild.querySelector('input').focus(); };

  function renderPairs() {
    if (!$('pairsBox').open) return;
    let h = ''; const P = state.places;
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const x = C.pairOf(state, P[i].id, P[j].id); h += `<label class="pair"><span>${esc(P[i].name || 'bez názvu')} – ${esc(P[j].name || 'bez názvu')}</span><input data-a="${i}" data-b="${j}" inputmode="decimal" placeholder="km" value="${x ? show(x.km) : ''}"></label>`; }
    $('pairs').innerHTML = h || '<p class="hint">Přidejte alespoň dvě lokality.</p>';
  }
  $('pairsBox').addEventListener('toggle', renderPairs);
  $('pairs').addEventListener('input', e => {
    const a = state.places[+e.target.dataset.a].id, b = state.places[+e.target.dataset.b].id, v = readNum(e.target);
    delete state.pairs[C.pairKey(b, a)]; if (v > 0) state.pairs[C.pairKey(a, b)] = { km: v, min: null, auto: false }; else delete state.pairs[C.pairKey(a, b)];
    save();
  });

  /* ---------- vzdálenosti ---------- */
  try { $('orsKey').value = localStorage.getItem(OKEY) || ''; } catch (e) { /* úložiště nemusí být dostupné */ }
  $('orsKey').addEventListener('change', e => store(OKEY, e.target.value.trim()));
  $('lookup').onclick = async () => {
    const key = $('orsKey').value.trim(), btn = $('lookup'), st = state, places = st.places.filter(query);
    if (!key) return notice('Vložte klíč openrouteservice, nebo zadejte vzdálenosti ručně.', true);
    if (!query(st.home) || !places.length) return notice('Vyplňte hlavní adresu a alespoň jednu lokalitu.', true);
    if (places.length >= Distance.MAX) return notice(`Najednou lze dohledat nejvýše ${Distance.MAX - 1} lokalit.`, true);
    btn.disabled = true;
    try {
      const pts = [st.home, ...places], asked = pts.map(query), missing = [];
      for (let i = 0; i < pts.length; i++) {
        notice(`Vyhledávám adresy: ${i + 1} z ${pts.length}`);
        if (pts[i].geo && pts[i].geo.q === asked[i]) continue;
        const g = await Distance.geocode(asked[i], key);
        if (g) pts[i].geo = { q: asked[i], ...g }; else { pts[i].geo = null; missing.push(asked[i]); }
      }
      if (!st.home.geo) throw new Error('Hlavní adresu se nepodařilo najít. Upřesněte ji.');
      const ok = pts.filter(p => p.geo && p.geo.q === query(p));
      if (ok[0] !== st.home || ok.length < 2) throw new Error('Žádnou lokalitu se nepodařilo najít. Upřesněte adresy.');
      notice('Počítám vzdálenosti po silnici');
      const m = await Distance.matrix(ok.map(p => p.geo), key); let kept = 0, noRoute = 0;
      for (let i = 1; i < ok.length; i++) {
        const p = ok[i], km = m.km[0][i];
        if (p.km > 0 && !p.auto) kept++; else if (km > 0) { p.km = Math.round(km * 10) / 10; p.min = m.min[0][i]; p.auto = true; } else noRoute++;
        for (let j = i + 1; j < ok.length; j++) { const old = C.pairOf(st, p.id, ok[j].id); if (old && !old.auto) continue; if (m.km[i][j] > 0) { delete st.pairs[C.pairKey(ok[j].id, p.id)]; st.pairs[C.pairKey(p.id, ok[j].id)] = { km: Math.round(m.km[i][j] * 10) / 10, min: m.min[i][j], auto: true }; } }
      }
      const parts = ['Vzdálenosti jsou dohledané. Zkontrolujte pod adresami, že služba našla správná místa.'];
      if (kept) parts.push(`Ručně zadané km zůstaly u ${kept} lokalit.`); if (missing.length) parts.push(`Nenalezeno: ${missing.join('; ')}.`); if (noRoute) parts.push(`Bez trasy po silnici: ${noRoute}.`);
      notice(parts.join(' '), missing.length > 0 || noRoute > 0);
    } catch (e) { notice(e.message, true); }
    btn.disabled = false; renderPlaces(); renderPairs(); save();
  };

  /* ---------- tankování ---------- */
  const NAMES = { datum: 'Datum', cas: 'Čas', rz: 'RZ', palivo: 'Palivo', litry: 'Litry', cena_celkem: 'Cena celkem', misto: 'Místo', tachometr: 'Tachometr', doklad: 'Doklad' };
  $('fuelFile').addEventListener('change', async e => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    const buf = await file.arrayBuffer(); let text = new TextDecoder('utf-8').decode(buf);
    if (text.includes('\uFFFD')) text = new TextDecoder('windows-1250').decode(buf);
    csv = C.parseCsv(text); if (!csv.rows.length) { csv = null; $('fuelMap').innerHTML = ''; return notice('Soubor neobsahuje žádné řádky s daty.', true); }
    const map = C.guessMapping(csv.header);
    $('fuelMap').innerHTML = `<h3>Přiřazení sloupců, ${esc(file.name)}</h3><div class="grid">${Object.keys(NAMES).map(f => `<label>${NAMES[f]}${['datum', 'litry', 'misto'].includes(f) ? ' (povinné)' : ''}<select data-map="${f}"><option value="-1">nepoužít</option>${csv.header.map((h, i) => `<option value="${i}"${map[f] === i ? ' selected' : ''}>${esc(h || `sloupec ${i + 1}`)}</option>`).join('')}</select></label>`).join('')}</div><p><button type="button" id="fuelLoad">Načíst tankování</button></p>`;
    $('fuelLoad').onclick = () => {
      const m = {}; document.querySelectorAll('[data-map]').forEach(s => { m[s.dataset.map] = +s.value; });
      if (m.datum < 0 || m.litry < 0 || m.misto < 0) return notice('Přiřaďte sloupce pro datum, litry a místo.', true);
      const r = C.readFuels(csv, m, state.vehicle.plate); state.fuels = r.fuels; csv = null; $('fuelMap').innerHTML = '';
      const msg = [`Načteno ${r.fuels.length} tankování.`]; if (r.otherPlate) msg.push(`Přeskočeno ${r.otherPlate} řádků s jinou RZ.`); if (r.errors.length) msg.push(r.errors.slice(0, 5).join(' ') + (r.errors.length > 5 ? ` A dalších ${r.errors.length - 5} chyb.` : ''));
      notice(msg.join(' '), r.errors.length > 0 || !r.fuels.length); save();
    };
  });
  $('fuelExample').textContent = C.FUEL_SAMPLE;
  $('fuelSample').onclick = () => download('\uFEFF' + C.FUEL_SAMPLE, 'vzor-tankovani.csv', 'text/csv');
  $('fuelClear').onclick = () => { if (confirm('Odebrat načtené tankování?')) { state.fuels = []; save(); } };

  // Stanice po trase leží mimo obce lokalit, proto je k nim jde přiřadit ručně.
  function renderStations() {
    const box = $('stations'), seen = new Map(), nameOf = id => id === 'home' ? 'hlavní adresa' : (state.places.find(p => p.id === id) || {}).name || 'bez názvu';
    for (const f of state.fuels) { const k = C.norm(f.place); if (!k) continue; const x = seen.get(k) || { place: f.place, n: 0, m: C.stationOf(state, f.place) }; x.n++; seen.set(k, x); }
    const list = [...seen.values()].map(x => ({ ...x, open: !x.m.home && !x.m.ids.length })).sort((a, b) => b.open - a.open || b.n - a.n || a.place.localeCompare(b.place, 'cs'));
    box.hidden = !list.length; if (!list.length) { $('stationRows').innerHTML = ''; return; }
    const open = list.filter(x => x.open).length;
    $('stationInfo').textContent = open ? `Bez přiřazení: ${open} z ${list.length} stanic.` : 'Všechny stanice jsou přiřazené.';
    $('stationRows').innerHTML = list.map(({ place, n, m }) => {
      const auto = [...(m.autoHome ? ['home'] : []), ...m.auto], free = [['home', 'hlavní adresa (kterákoli cesta)'], ...state.places.filter(p => p.weight > 0 && p.name.trim()).map(p => [p.id, p.name])].filter(([id]) => !auto.includes(id) && !m.manual.includes(id));
      return `<tr data-key="${esc(m.key)}"><td>${esc(place)}</td><td>${n}×</td><td>${auto.map(id => `<span class="chip">${esc(nameOf(id))} <small>podle názvu</small></span>`).join('')}${m.manual.filter(id => !auto.includes(id)).map(id => `<span class="chip">${esc(nameOf(id))} <button type="button" data-unlink="${esc(id)}" aria-label="Zrušit přiřazení ${esc(nameOf(id))}">×</button></span>`).join('')}${free.length ? `<select aria-label="Přiřadit stanici ${esc(place)}"><option value="">přiřadit…</option>${free.map(([id, t]) => `<option value="${esc(id)}">${esc(t)}</option>`).join('')}</select>` : ''}</td></tr>`;
    }).join('');
  }
  function linkStation(key, change) {
    const list = change(Object.hasOwn(state.stations, key) ? state.stations[key] : []); if (list.length) state.stations[key] = list; else delete state.stations[key];
    save(); const tr = [...$('stationRows').rows].find(r => r.dataset.key === key), s = tr && tr.querySelector('select'); if (s) s.focus();
  }
  $('stationRows').addEventListener('change', e => { const id = e.target.value; if (id) linkStation(e.target.closest('tr').dataset.key, l => [...l, id]); });
  $('stationRows').addEventListener('click', e => { const id = e.target.dataset.unlink; if (id) linkStation(e.target.closest('tr').dataset.key, l => l.filter(x => x !== id)); });

  /* ---------- výsledek ---------- */
  function renderResult() {
    $('result').hidden = !result; if (!result) return;
    const { state: st, data: r } = result, t = r.totals;
    $('facts').textContent = `${O.num(t.count)} cest v ${O.num(t.usedDays)} dnech, služebně ${O.num(t.trips)} km, soukromě ${O.num(t.priv)} km. Nevysvětlené km: ${O.num(t.unexplained)} (${O.num(t.unexplained / t.total * 100, 1)} % nájezdu).`;
    $('warnings').innerHTML = [...r.warnings, ...r.fuel.notes].map(w => `<li>${esc(w)}</li>`).join('');
    $('paper').innerHTML = O.logHtml(st, r) + O.summaryHtml(st, r) + O.fuelHtml(st, r);
  }
  $('generate').onclick = () => {
    const box = $('errors'); let errors = C.validate(state);
    if (!errors.length) try {
      const seed = crypto.getRandomValues(new Uint32Array(1))[0], st = JSON.parse(JSON.stringify(state));
      result = { state: st, data: C.generate(st, seed) }; store(RKEY, JSON.stringify({ version: RVER, seed, state: st }));
    } catch (e) { errors = e.message.split('\n'); }
    box.innerHTML = errors.map(e => `<li>${esc(e)}</li>`).join(''); box.hidden = !errors.length;
    if (!errors.length) { notice(''); renderResult(); derived(); $('result').scrollIntoView({ behavior: 'smooth' }); }
  };
  const fileName = st => `KNIJIZDA-model-${st.vehicle.plate.replace(/[^\p{L}\p{N}]/gu, '')}-${st.period.from}-${st.period.to}`;
  $('xlsx').onclick = () => download(O.workbook(result.state, result.data), fileName(result.state) + '.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  $('print').onclick = () => { const t = document.title; document.title = fileName(result.state); window.print(); document.title = t; };

  /* ---------- záloha ---------- */
  $('backup').onclick = () => download(JSON.stringify({ app: 'knijizda', version: 1, state }, null, 2), `KNIJIZDA-zaloha-${state.vehicle.plate.replace(/[^\p{L}\p{N}]/gu, '') || 'vozidlo'}.json`, 'application/json');
  $('restore').addEventListener('change', async e => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    let j; try { j = JSON.parse(await file.text()); } catch (x) { j = null; }
    if (!j || !['knijizda', 'grenko'].includes(j.app) || !j.state) return notice('Soubor není záloha této aplikace.', true);
    if (!confirm('Obnovit zálohu? Současné zadání se přepíše.')) return;
    state = normalize(j.state); clearResult(); fill(); save(); notice('Záloha je obnovená.');
  });
  function clearResult() { result = null; try { localStorage.removeItem(RKEY); } catch (e) { /* nic */ } renderResult(); $('errors').hidden = true; }
  $('newVehicle').onclick = () => {
    if (!confirm('Začít s novým vozidlem? Lokality, firma a nastavení dnů zůstanou, údaje vozidla, kilometry, tankování a výsledek se smažou.')) return;
    const d = defaults(), p = state.period; state.vehicle = { ...d.vehicle, company: state.vehicle.company, ico: state.vehicle.ico }; state.period = { ...d.period, from: p.from, to: p.to }; state.fuels = [];
    clearResult(); fill(); save();
  };
  fill(); renderResult();
  if (outdated) notice('Výpočet se změnil, dříve vygenerovanou knihu proto vygenerujte znovu. Zadání zůstalo.');
})();
