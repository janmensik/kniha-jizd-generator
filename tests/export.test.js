const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const C = require('../js/core.js'), O = require('../js/export.js');
const st = {
  vehicle: { company: 'A & B <s.r.o.>', ico: '123', plate: '1AB 2345', make: 'Octavia', fuel: 'nafta', driver: 'Řidič', consumption: 6, tank: 50 },
  period: { from: '2025-01-01', to: '2025-12-31', odoStart: 100000, odoEnd: 125000, privateMode: 'km', privateValue: 3000 },
  days: { weekdays: [1, 1, 1, 1, 1, 0, 0], everyDay: false, holidays: false, exclusions: [], maxTrips: 2, earliest: '07:00', latest: '09:00', speed: 60, chainPct: 0 },
  home: { name: 'Praha', address: '' }, places: [{ id: 'a', name: '<img src=x>', address: '', km: 30, weight: 1, stayMin: 30, stayMax: 60, reasons: ['servis'] }], pairs: {},
  fuels: [{ date: '2025-03-03', time: '08:00', fuel: 'nafta', liters: 40, price: 1500, place: 'Kladno', odo: null, doc: '' }]
};
const r = C.generate(st, 1);
test('popisek modelu je v každé tabulce náhledu a tisku', () => {
  for (const h of [O.logHtml(st, r), O.summaryHtml(st, r), O.fuelHtml(st, r)]) {
    const tables = h.match(/<table/g).length;
    assert.equal(h.match(/modelová kniha jízd pro kontrolu/g).length, tables); assert.equal(h.match(/class="code">KNIJÍZDA/g).length, tables);
    assert.ok(!h.includes('<img')); assert.ok(!h.includes('<s.r.o.'));
  }
});
test('popisek modelu je na každém listu XLSX i v záhlaví tisku', () => {
  const out = O.workbook(st, r), text = Buffer.from(out).toString('utf8');
  assert.equal(text.split(C.LABEL).length - 1, 4 * 3); assert.equal(C.LABEL, 'KNIJÍZDA – modelová kniha jízd pro kontrolu');
  fs.writeFileSync(path.join(os.tmpdir(), 'knijizda-test.xlsx'), out);
});
test('stav tankování je v náhledu i v XLSX', () => {
  const html = O.fuelHtml(st, r), text = Buffer.from(O.workbook(st, r)).toString('utf8');
  for (const x of ['Stav', 'Vysvětlení', C.FUEL_STATUS[r.fuel.items[0].status]]) { assert.ok(html.includes(x), x); assert.ok(text.includes(x), x); }
});
