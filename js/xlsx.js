/* Malý zapisovač XLSX bez závislostí (ZIP bez komprese). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Xlsx = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const S = { plain: 0, label: 1, head: 2, text: 3, int: 4, date: 5, time: 6, total: 7, pct: 8, bold: 9, dec: 10 };
  const esc = v => String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const col = i => { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

  const STYLES = HEAD + `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="dd\\.mm\\.yyyy"/><numFmt numFmtId="165" formatCode="hh:mm"/></numFmts>
<fonts count="3"><font><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="16"/><name val="Calibri"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE4E9E6"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFD84D"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FF9AA5A0"/></left><right style="thin"><color rgb="FF9AA5A0"/></right><top style="thin"><color rgb="FF9AA5A0"/></top><bottom style="thin"><color rgb="FF9AA5A0"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="11">${[
    [0, 0, 0, 0], [0, 2, 3, 0, '<alignment horizontal="center" vertical="center"/>'], [0, 1, 2, 1, '<alignment horizontal="center" vertical="center" wrapText="1"/>'],
    [0, 0, 0, 1, '<alignment vertical="top" wrapText="1"/>'], [3, 0, 0, 1], [164, 0, 0, 1], [165, 0, 0, 1], [3, 1, 2, 1], [9, 0, 0, 1], [0, 1, 0, 0], [4, 0, 0, 1]
  ].map(([n, f, fi, b, al]) => `<xf numFmtId="${n}" fontId="${f}" fillId="${fi}" borderId="${b}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"${al ? ` applyAlignment="1">${al}</xf>` : '/>'}`).join('')}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

  // sheet: { name, widths, rows: [[{v, s}]], merges: ['A1:K1'], repeatRows: n, title }
  function sheetXml(sh) {
    const rows = sh.rows.map((r, i) => {
      const cells = r.map((c, j) => {
        if (c == null) return '';
        const ref = col(j) + (i + 1), st = c.s || 0;
        if (c.v == null || c.v === '') return `<c r="${ref}" s="${st}"/>`;
        return typeof c.v === 'number' ? `<c r="${ref}" s="${st}"><v>${c.v}</v></c>` : `<c r="${ref}" s="${st}" t="inlineStr"><is><t xml:space="preserve">${esc(c.v)}</t></is></c>`;
      }).join('');
      return `<row r="${i + 1}"${i === 0 ? ' ht="26" customHeight="1"' : ''}>${cells}</row>`;
    }).join('');
    const n = sh.repeatRows, pane = n ? `<pane ySplit="${n}" topLeftCell="A${n + 1}" activePane="bottomLeft" state="frozen"/>` : '';
    return HEAD + `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0">${pane}</sheetView></sheetViews><cols>${sh.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData>${sh.merges.length ? `<mergeCells count="${sh.merges.length}">${sh.merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}<pageMargins left="0.4" right="0.4" top="0.7" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/><headerFooter><oddHeader>&amp;C&amp;B${esc(sh.title)}</oddHeader><oddFooter>&amp;C${esc(sh.title)}&amp;RStrana &amp;P z &amp;N</oddFooter></headerFooter></worksheet>`;
  }

  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function zip(files) {
    const enc = new TextEncoder(), parts = [], dir = []; let off = 0;
    for (const [name, text] of files) {
      const n = enc.encode(name), d = enc.encode(text), crc = crc32(d);
      const common = v => { v.u16(20); v.u16(0x0800); v.u16(0); v.u16(0); v.u16(0x21); v.u32(crc); v.u32(d.length); v.u32(d.length); v.u16(n.length); v.u16(0); };
      const mk = (len, fn) => { const b = new Uint8Array(len), dv = new DataView(b.buffer); let p = 0; fn({ u16: x => { dv.setUint16(p, x, true); p += 2; }, u32: x => { dv.setUint32(p, x, true); p += 4; } }); return b; };
      parts.push(mk(30, v => { v.u32(0x04034b50); common(v); }), n, d);
      dir.push(mk(46, v => { v.u32(0x02014b50); v.u16(20); common(v); v.u16(0); v.u16(0); v.u16(0); v.u32(0); v.u32(off); }), n);
      off += 30 + n.length + d.length;
    }
    const size = dir.reduce((s, b) => s + b.length, 0), end = new Uint8Array(22), dv = new DataView(end.buffer);
    dv.setUint32(0, 0x06054b50, true); dv.setUint16(8, files.length, true); dv.setUint16(10, files.length, true); dv.setUint32(12, size, true); dv.setUint32(16, off, true);
    const all = [...parts, ...dir, end], out = new Uint8Array(off + size + 22); let p = 0;
    all.forEach(b => { out.set(b, p); p += b.length; });
    return out;
  }
  function build(sheets) {
    const files = [
      ['[Content_Types].xml', HEAD + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
      ['_rels/.rels', HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', HEAD + `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><definedNames>${sheets.map((s, i) => s.repeatRows ? `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${esc(s.name)}'!$1:$${s.repeatRows}</definedName>` : '').join('')}</definedNames></workbook>`],
      ['xl/_rels/workbook.xml.rels', HEAD + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', STYLES]
    ];
    sheets.forEach((s, i) => files.push([`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)]));
    return zip(files);
  }
  return { S, build };
});
