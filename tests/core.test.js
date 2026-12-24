const test = require('node:test'), assert = require('node:assert');
const C = require('../js/core.js');

function base(over = {}) {
  const s = {
    vehicle: { company: 'Test', ico: '', plate: '1AB 2345', make: 'Octavia', fuel: 'nafta', driver: 'Řidič', consumption: 6, tank: 50 },
    period: { from: '2025-01-01', to: '2025-12-31', odoStart: 100000, odoEnd: 125000, privateMode: 'km', privateValue: 3000 },
    days: { weekdays: [true, true, true, true, true, false, false], everyDay: false, holidays: false, exclusions: [], maxTrips: 2, earliest: '07:00', latest: '09:00', speed: 60, chainPct: 10 },
    home: { name: 'Praha', address: 'Praha' },
    places: [
      { id: 'a', name: 'Kladno', address: 'Kladno', km: 30, weight: 3, stayMin: 30, stayMax: 60, reasons: ['servis', 'porada'] },
      { id: 'b', name: 'Beroun', address: 'Beroun', km: 35, weight: 2, stayMin: 30, stayMax: 60, reasons: ['konzultace'] },
      { id: 'c', name: 'Brno', address: 'Brno', km: 205, weight: 1, stayMin: 60, stayMax: 120, reasons: ['prodej'] }],
    pairs: { 'a|b': { km: 32 } }, fuels: []
  };
  for (const k in over) s[k] = Array.isArray(over[k]) ? over[k] : { ...s[k], ...over[k] };
  return s;
}
function invariants(s, r) {
  let odo = s.period.odoStart, prev = null;
  for (const x of r.rows) {
    assert.equal(x.odoFrom, odo); odo = x.odoTo; assert.ok(x.km > 0);
    if (x.dep != null) {
      assert.ok(x.dep >= 0 && x.arr > x.dep && x.arr < 1440, JSON.stringify(x));
      if (prev && prev.date === x.date) { assert.ok(x.dep >= prev.arr); assert.equal(x.from, prev.to); }
      prev = x;
    }
  }
  assert.equal(odo, s.period.odoEnd); assert.ok(r.totals.unexplained >= 0);
  const allowed = new Set(C.eligibleDays(s));
  r.rows.filter(x => x.kind === 'služební').forEach(x => assert.ok(allowed.has(x.date)));
}

test('svátky', () => {
  for (const d of ['2025-04-18', '2025-04-21', '2026-04-03', '2026-04-06', '2026-12-24']) assert.ok(C.isHoliday(d), d);
  assert.ok(!C.isHoliday('2026-12-23'));
});
test('čísla a data', () => {
  assert.equal(C.parseNumber('1 735,50'), 1735.5); assert.equal(C.parseNumber('1.735,50 Kč'), 1735.5);
  assert.equal(C.parseNumber('48.20'), 48.2); assert.equal(C.parseNumber('x'), null);
  assert.equal(C.parseOdo('125.430'), 125430); assert.equal(C.parseDate('5. 1. 2026'), '2026-01-05'); assert.equal(C.parseDate('31.02.2026'), null);
});
test('rok drží tachometr, toleranci a četnosti pro mnoho seedů', () => {
  const s = base();
  for (let i = 0; i < 100; i++) {
    const r = C.generate(s, i); invariants(s, r);
    assert.ok(r.totals.unexplained <= 25000 * 0.02, `seed ${i}: ${r.totals.unexplained}`);
    r.places.forEach(p => assert.ok(Math.abs(p.share - p.wanted) < 0.12, `${p.name} ${p.share} ${p.wanted}`));
  }
});
test('stejný seed dá stejný výsledek', () => assert.deepEqual(C.generate(base(), 5), C.generate(base(), 5)));
test('každý den včetně víkendů a svátků', () => {
  const s = base({ days: { weekdays: Array(7).fill(true), everyDay: true, holidays: true } });
  for (let i = 0; i < 30; i++) { const r = C.generate(s, i); invariants(s, r); assert.equal(r.totals.usedDays, 365); assert.ok(r.totals.unexplained <= 500); }
});
test('příliš malý nájezd na každodenní provoz se ohlásí', () => {
  const s = base({ period: { odoEnd: 105000 }, days: { everyDay: true } }), r = C.generate(s, 1);
  invariants(s, r); assert.ok(r.warnings.some(w => w.includes('každý povolený den')));
});
test('příliš velký nájezd zůstane nevysvětlený', () => {
  const s = base({ period: { odoEnd: 900000 } }), r = C.generate(s, 1);
  invariants(s, r); assert.ok(r.warnings.some(w => w.includes('2 %')));
});
test('výluky, krátké období, jediná lokalita, dlouhé cesty', () => {
  const s = base({ days: { exclusions: [{ from: '2025-07-01', to: '2025-07-31' }] } });
  const r = C.generate(s, 3); invariants(s, r); assert.ok(!r.rows.some(x => x.kind === 'služební' && x.date.startsWith('2025-07')));
  const q = base({ period: { from: '2025-03-03', to: '2025-03-07', odoEnd: 100150, privateValue: 0 } }); q.places = [q.places[0]];
  const r2 = C.generate(q, 1); invariants(q, r2); assert.equal(r2.totals.trips, 120);
  const l = base({ period: { odoEnd: 200000 } }); l.places = [{ ...l.places[2], km: 520, stayMin: 60, stayMax: 150 }];
  for (let i = 0; i < 20; i++) invariants(l, C.generate(l, i));
});
test('soukromé km procentem', () => assert.deepEqual(C.targets(base({ period: { privateMode: 'pct', privateValue: 20 } })), { total: 25000, priv: 5000, business: 20000 }));
test('CSV, mapování a kontrola tankování', () => {
  const csv = C.parseCsv('\uFEFFdatum;cas;rz;palivo;litry;cena_celkem;misto;tachometr;doklad\r\n15.01.2025;07:42;1AB2345;nafta;48,20;1735,00;"Kladno; Shell";100900;F1\r\n16.01.2025;;9XX9999;nafta;40;1;Brno;;\r\nxx;;1AB2345;;;;;;\r\n20.03.2025;;;nafta;80;;Ostrava;;');
  const r = C.readFuels(csv, C.guessMapping(csv.header), '1AB 2345');
  assert.equal(r.fuels.length, 2); assert.equal(r.otherPlate, 1); assert.equal(r.errors.length, 1); assert.equal(r.fuels[0].odo, 100900);
  const s = base({ fuels: r.fuels }), g = C.generate(s, 2); invariants(s, g);
  assert.ok(g.fuel.items[1].problems.some(x => x.includes('nádrže'))); assert.ok(g.fuel.notes.some(x => x.includes('nižší')));
  const day = g.rows.filter(x => x.date === '2025-01-15'); if (day.length) assert.ok(day.some(x => x.placeId === 'a'));
  assert.equal(C.guessMapping(['Datum', 'Množství', 'Čerpací stanice']).misto, 2);
});
test('délka zastávky je náhodná a vždy v zadaném rozmezí', () => {
  const s = base({ days: { chainPct: 40, maxTrips: 3 }, period: { odoEnd: 160000 } });
  Object.assign(s.places[0], { stayMin: 20, stayMax: 40 }); Object.assign(s.places[1], { stayMin: 17, stayMax: 18 }); Object.assign(s.places[2], { stayMin: 90, stayMax: 240 });
  const seen = { a: new Set(), b: new Set(), c: new Set() };
  for (let i = 0; i < 40; i++) {
    const r = C.generate(s, i); invariants(s, r);
    r.rows.forEach((x, k) => { if (!x.placeId) return; const p = s.places.find(y => y.id === x.placeId), stay = r.rows[k + 1].dep - x.arr; assert.ok(stay >= p.stayMin && stay <= p.stayMax, `${p.name} ${stay}`); seen[p.id].add(stay); });
  }
  assert.deepEqual([...seen.a].sort(), [20, 25, 30, 35, 40]); assert.deepEqual([...seen.b].sort(), [17, 18]); assert.ok(seen.c.has(90) && seen.c.has(240));
});
test('chybné rozmezí zastávky', () => {
  for (const x of [{ stayMin: 60, stayMax: 30 }, { stayMin: null, stayMax: 30 }, { stayMin: 60, stayMax: 1300 }]) { const s = base(); Object.assign(s.places[0], x); assert.equal(C.validate(s).length, 1); }
});
test('validace', () => { const s = base(); s.places[0].km = null; s.vehicle.plate = ''; assert.equal(C.validate(s).length, 2); assert.throws(() => C.generate(s, 1)); });

test('ukázka CSV se načte celá a shoduje se se souborem v ukazky', () => {
  const file = require('node:fs').readFileSync(require('node:path').join(__dirname, '../ukazky/tankovani.csv'), 'utf8');
  const lines = s => s.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  assert.deepEqual(lines(file), lines(C.FUEL_SAMPLE));
  const csv = C.parseCsv(C.FUEL_SAMPLE), r = C.readFuels(csv, C.guessMapping(csv.header), '1AB 2345');
  assert.deepEqual(r.errors, []); assert.equal(r.otherPlate, 0);
  assert.deepEqual(r.fuels.map(f => [f.date, f.liters, f.place, f.odo]), [['2026-01-15', 48.2, 'Kladno', 101050], ['2026-02-12', 51, 'Brno', null], ['2026-03-03', 39.75, 'Plzeň', null]]);
});

test('formáty CSV slíbené v popisu', () => {
  for (const d of ['15.01.2026', '15.1.2026', '15/01/2026', '2026-01-15']) assert.equal(C.parseDate(d), '2026-01-15');
  for (const text of ['misto\tlitry\tdatum\nKladno\t48,2\t15.1.2026', 'misto,litry,datum\nKladno,48.2,2026-01-15']) {
    const csv = C.parseCsv(text), r = C.readFuels(csv, C.guessMapping(csv.header), '1AB2345');
    assert.deepEqual(r.errors, []); assert.equal(r.fuels[0].liters, 48.2);
  }
});

test('doporučený nájezd podle tankování a spotřeby', () => {
  const fuels = [{ date: '2024-12-31', liters: 40 }, { date: '2025-01-01', liters: 48.2 }, { date: '2025-12-31', liters: 51 }];
  const r = C.fuelKm(base({ fuels }));
  assert.equal(r.count, 2); assert.equal(r.skipped, 1); assert.equal(r.km, 1653);
  assert.equal(C.fuelKm(base({ fuels, vehicle: { consumption: null } })).km, null);
  assert.equal(C.fuelKm(base({ fuels, vehicle: { consumption: 0 } })).km, null);
  assert.equal(C.fuelKm(base({ fuels: fuels.slice(0, 1) })).km, null);
});

test('tankování ve svátek a na stanici po trase dostane správnou cestu', () => {
  const fuels = [['2026-02-14', 'Tank ONO, Sukorady (Martinovice 21)'], ['2026-04-03', 'AVIA XPress, Praha - Zličín'], ['2026-10-17', 'Tank ONO, Církvice 227']].map(([date, place]) => ({ date, place, time: '', fuel: 'nafta', liters: 40, price: null, odo: null, doc: '' }));
  const s = base({ fuels, period: { from: '2026-01-01', to: '2026-12-31' }, home: { name: 'Sídlo firmy', address: 'Ulice 1, 110 00 Praha 1' } });
  const none = C.generate(s, 1).fuel.items;
  assert.equal(none[0].status, 'note'); assert.ok(none[0].detail.includes('stanice není přiřazená')); assert.deepEqual(none[1].notes, ['tankování mimo nastavené dny jízd (státní svátek)']);
  s.stations = { [C.norm(fuels[0].place)]: ['c'], [C.norm(fuels[2].place)]: ['b', 'c'] };
  for (const everyDay of [false, true]) for (let i = 0; i < 100; i++) {
    s.days.everyDay = everyDay;
    const r = C.generate(s, i), on = d => r.rows.filter(x => x.date === d).map(x => x.placeId); invariants(s, r);
    assert.ok(on('2026-02-14').includes('c')); assert.ok(on('2026-04-03').length); assert.ok(on('2026-10-17').some(x => x === 'b' || x === 'c'));
    assert.deepEqual(r.fuel.items.map(f => [f.status, ...f.problems, ...f.notes]), [['note', 'tankování mimo nastavené dny jízd (sobota)'], ['note', 'tankování mimo nastavené dny jízd (státní svátek)'], ['note', 'tankování mimo nastavené dny jízd (sobota)']]);
    // km i skladba cest zůstanou, přesun mění jen dny
    const t = C.generate({ ...s, stations: {} }, i); assert.equal(t.totals.trips, r.totals.trips); assert.deepEqual(t.places, r.places);
    if (everyDay) assert.equal(r.totals.usedDays, Math.min(r.totals.count, r.totals.days)); // přesun žádný den nevyprázdní
  }
});

test('hodně tankování i více za den: přesuny drží pravidla dne', () => {
  const names = ['Kladno', 'Beroun', 'Brno', 'Praha', 'Neznámá'], fuels = [];
  for (let k = 0; k < 60; k++) fuels.push({ date: C.addDays('2025-01-02', k * 6 - (k % 7 === 0 && k ? 6 : 0)), place: names[k % 5], time: '', fuel: '', liters: 30, price: null, odo: null, doc: '' });
  for (let i = 0; i < 30; i++) {
    const s = base({ fuels }), r = C.generate(s, i); invariants(s, r);
    assert.ok(!r.fuel.items.some(f => f.problems.includes('v modelu se ten den nejede')));
    const perDay = {}; r.rows.filter(x => x.purpose === 'návrat').forEach(x => { perDay[x.date] = (perDay[x.date] || 0) + 1; });
    assert.ok(Math.max(...Object.values(perDay)) <= 2);
  }
});

test('obec se pozná z adresy, ulice ani číslo ne', () => {
  assert.ok(C.placeMatches('AVIA XPress, Praha - Zličín', { name: 'Sídlo', address: 'Dlouhá 1, 110 00 Praha 1' }));
  assert.ok(!C.placeMatches('Tank ONO, Církvice 227', { name: 'Klient', address: 'Dlouhá 227, 500 02 Hradec Králové' }));
  assert.ok(!C.placeMatches('Shell, Brno', { name: '', address: '' }));
});

test('tabulka tankování má všechna tankování se stavem', () => {
  const F = (date, place, liters = 30) => ({ date, place, time: '', fuel: '', liters, price: 100, odo: null, doc: '' });
  const s = base({ fuels: [F('2024-12-30', 'Kladno'), F('2025-03-03', 'Kladno'), F('2025-04-18', 'Praha'), F('2025-05-05', 'Neznámá'), F('2025-06-03', 'Kladno', 80), F('2026-01-02', 'Brno')] });
  const f = C.generate(s, 4).fuel;
  assert.deepEqual(f.items.map(x => x.status), ['outside', 'ok', 'note', 'note', 'problem', 'outside']);
  assert.ok(f.items[1].detail.includes('Kladno')); assert.deepEqual(f.count, { ok: 1, note: 2, problem: 1, outside: 2 });
  assert.equal(f.liters, 170); assert.equal(f.price, 400); assert.ok(f.items.every(x => x.detail));
  const only = C.generate(base({ fuels: [F('2024-12-30', 'Kladno')] }), 1).fuel; assert.equal(only.items.length, 1); assert.equal(only.consumption, null);
});
