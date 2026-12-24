/* Podoba výstupu: náhled/tisk v HTML a sešit XLSX. Popisek modelu je v obou napevno. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core.js'), require('./xlsx.js'));
  else root.Output = factory(root.Core, root.Xlsx);
})(typeof self !== 'undefined' ? self : this, function (Core, Xlsx) {
  'use strict';
  const { LABEL, fmtDate, fmtTime } = Core, S = Xlsx.S;
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v, d = 0) => v == null ? '' : v.toLocaleString('cs-CZ', { minimumFractionDigits: d, maximumFractionDigits: d });
  const pct = v => `${num(v * 100)} %`;
  const MONTHS = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec'];
  const monthName = m => `${MONTHS[+m.slice(5) - 1]} ${m.slice(0, 4)}`;
  const COLS = ['Datum', 'Odjezd', 'Příjezd', 'Odkud', 'Kam', 'Účel jízdy', 'Tachometr začátek', 'Tachometr konec', 'Ujeto km', 'Druh jízdy', 'Řidič'];

  function info(st) {
    const v = st.vehicle, p = st.period;
    return [['Firma', [v.company, v.ico && `IČO ${v.ico}`].filter(Boolean).join(', ')], ['Vozidlo', [v.make, v.fuel].filter(Boolean).join(', ')], ['RZ', v.plate], ['Řidič', v.driver],
      ['Období', `${fmtDate(p.from)} – ${fmtDate(p.to)}`], ['Tachometr', `${num(p.odoStart)} – ${num(p.odoEnd)} km`]].filter(x => x[1]);
  }
  const labelHtml = () => { const [code, ...rest] = LABEL.split(' – '); return `<span class="code">${esc(code)}</span> <span class="what">– ${esc(rest.join(' – '))}</span>`; };
  const thead = (st, cols) => `<thead><tr class="label"><th colspan="${cols.length}">${labelHtml()}</th></tr><tr class="info"><td colspan="${cols.length}">${info(st).map(([k, v]) => `<span>${k}: <b>${esc(v)}</b></span>`).join(' ')}</td></tr><tr>${cols.map(c => `<th scope="col">${c}</th>`).join('')}</tr></thead>`;

  function logHtml(st, r) {
    let body = '', month = '';
    const total = m => { const x = r.months[m]; return `<tr class="sum"><td colspan="8">Celkem ${monthName(m)}: služební ${num(x.business)} km, soukromé ${num(x.private)} km${x.unexplained ? `, nevysvětlené ${num(x.unexplained)} km` : ''}</td><td class="n">${num(x.business + x.private + x.unexplained)}</td><td colspan="2"></td></tr>`; };
    r.rows.forEach(x => {
      const m = x.date.slice(0, 7);
      if (m !== month) { if (month) body += total(month); month = m; }
      body += `<tr class="${x.kind === 'služební' ? '' : 'aggregate'}"><td>${fmtDate(x.date)}</td><td>${x.dep == null ? '' : fmtTime(x.dep)}</td><td>${x.arr == null ? '' : fmtTime(x.arr)}</td><td>${esc(x.from)}</td><td>${esc(x.to)}</td><td>${esc(x.purpose)}</td><td class="n">${num(x.odoFrom)}</td><td class="n">${num(x.odoTo)}</td><td class="n">${num(x.km)}</td><td>${x.kind}</td><td>${x.kind === 'služební' ? esc(st.vehicle.driver) : ''}</td></tr>`;
    });
    if (month) body += total(month);
    return `<table class="log">${thead(st, COLS)}<tbody>${body}</tbody></table>`;
  }
  function summaryHtml(st, r) {
    const t = r.totals, c1 = ['Měsíc', 'Služební km', 'Soukromé km', 'Nevysvětlené km', 'Celkem km'], c2 = ['Lokalita', 'Návštěvy', 'Podíl v modelu', 'Zadaný podíl'];
    const n = v => `<td class="n">${num(v)}</td>`;
    return `<table class="log half">${thead(st, c1)}<tbody>${Object.entries(r.months).map(([m, x]) => `<tr><td>${monthName(m)}</td>${n(x.business)}${n(x.private)}${n(x.unexplained)}${n(x.business + x.private + x.unexplained)}</tr>`).join('')}<tr class="sum"><td>Celkem</td>${n(t.trips)}${n(t.priv)}${n(t.unexplained)}${n(t.total)}</tr></tbody></table>
<table class="log half">${thead(st, c2)}<tbody>${r.places.map(p => `<tr><td>${esc(p.name)}</td>${n(p.visits)}<td class="n">${pct(p.share)}</td><td class="n">${pct(p.wanted)}</td></tr>`).join('')}</tbody></table>`;
  }
  const FCOLS = ['Datum', 'Čas', 'Palivo', 'Litry', 'Cena Kč', 'Místo', 'Tachometr', 'Doklad', 'Stav', 'Vysvětlení'];
  const fuelCount = c => ['ok', 'note', 'problem', 'outside'].filter(k => c[k]).map(k => `${Core.FUEL_STATUS[k]} ${c[k]}`).join(', ');
  function fuelHtml(st, r) {
    if (!r.fuel.items.length) return '';
    return `<table class="log">${thead(st, FCOLS)}<tbody>${r.fuel.items.map(f => `<tr class="fuel-${f.status}"><td>${fmtDate(f.date)}</td><td>${esc(f.time)}</td><td>${esc(f.fuel)}</td><td class="n">${num(f.liters, 2)}</td><td class="n">${num(f.price, 2)}</td><td>${esc(f.place)}</td><td class="n">${num(f.odo)}</td><td>${esc(f.doc)}</td><td class="status">${Core.FUEL_STATUS[f.status]}</td><td>${esc(f.detail)}</td></tr>`).join('')}<tr class="sum"><td colspan="3">Celkem v období</td><td class="n">${num(r.fuel.liters, 2)}</td><td class="n">${num(r.fuel.price, 2)}</td><td colspan="5">Stav: ${fuelCount(r.fuel.count)}${r.fuel.consumption == null ? '' : `. Spotřeba podle tankování ${num(r.fuel.consumption, 1)} l/100 km`}</td></tr></tbody></table>`;
  }

  function workbook(st, r) {
    const serial = iso => Core.toMs(iso) / 86400000 + 25569, letter = n => String.fromCharCode(64 + n);
    const c = (v, s) => ({ v, s }), infoText = info(st).map(([k, v]) => `${k}: ${v}`).join('   |   ');
    const sheet = (name, cols, widths, rows) => ({ name, widths, title: LABEL, repeatRows: 3, merges: [`A1:${letter(cols.length)}1`, `A2:${letter(cols.length)}2`],
      rows: [cols.map((_, i) => c(i ? '' : LABEL, S.label)), [c(infoText, S.bold)], cols.map(h => c(h, S.head)), ...rows] });
    const log = r.rows.map(x => [c(serial(x.date), S.date), c(x.dep == null ? '' : x.dep / 1440, S.time), c(x.arr == null ? '' : x.arr / 1440, S.time), c(x.from, S.text), c(x.to, S.text), c(x.purpose, S.text), c(x.odoFrom, S.int), c(x.odoTo, S.int), c(x.km, S.int), c(x.kind, S.text), c(x.kind === 'služební' ? st.vehicle.driver : '', S.text)]);
    log.push([c('Celkem', S.total), ...Array(7).fill(c('', S.total)), c(r.totals.total, S.total), c('', S.total), c('', S.total)]);
    const t = r.totals, sum = Object.entries(r.months).map(([m, x]) => [c(monthName(m), S.text), c(x.business, S.int), c(x.private, S.int), c(x.unexplained, S.int), c(x.business + x.private + x.unexplained, S.int)]);
    sum.push([c('Celkem', S.total), c(t.trips, S.total), c(t.priv, S.total), c(t.unexplained, S.total), c(t.total, S.total)]);
    const sheets = [sheet('Kniha jízd', COLS, [11, 8, 8, 24, 24, 30, 12, 12, 9, 13, 20], log), sheet('Souhrn', ['Měsíc', 'Služební km', 'Soukromé km', 'Nevysvětlené km', 'Celkem km'], [28, 16, 16, 18, 16], sum),
      sheet('Lokality', ['Lokalita', 'Návštěvy', 'Podíl v modelu', 'Zadaný podíl'], [34, 14, 18, 18], r.places.map(p => [c(p.name, S.text), c(p.visits, S.int), c(p.share, S.pct), c(p.wanted, S.pct)]))];
    if (r.fuel.items.length) sheets.push(sheet('Tankování', FCOLS, [11, 8, 12, 10, 12, 24, 12, 16, 14, 60], r.fuel.items.map(f => [c(serial(f.date), S.date), c(f.time, S.text), c(f.fuel, S.text), c(f.liters, S.dec), c(f.price == null ? '' : f.price, S.dec), c(f.place, S.text), c(f.odo == null ? '' : f.odo, S.int), c(f.doc, S.text), c(Core.FUEL_STATUS[f.status], S.text), c(f.detail, S.text)])));
    return Xlsx.build(sheets);
  }
  return { esc, num, logHtml, summaryHtml, fuelHtml, workbook };
});
