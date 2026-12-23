// Minimal PDF 1.7 writer that runs entirely in the browser.
//
// Text is written as glyph ids in Type0/CIDFontType2 fonts with the whole
// TrueType file embedded, plus a ToUnicode map so the text stays selectable
// and searchable. Links become URI annotations. Objects 1 and 2 are reserved
// for the catalog and the page tree, which are filled in at the end.

function createPdf(pages, photo) {
  // --- Helpers -------------------------------------------------------------
  const enc = new TextEncoder(),
    bytes = s => enc.encode(s);
  const base64 = data => Uint8Array.from(atob(data), c => c.charCodeAt(0));
  const objects = [null, null, null];
  const add = v => objects.push(v) - 1; // returns the new object number
  const stream = (props, data) => [
    bytes(`<< ${props} /Length ${data.length} >>\nstream\n`),
    data,
    bytes('\nendstream'),
  ];
  const hex = n => n.toString(16).toUpperCase().padStart(4, '0');
  const num = n => String(Math.round(n * 1000) / 1000); // 3 decimals is plenty
  const refs = [],
    faceRefs = {},
    used = {};
  // "#rrggbb" -> "r g b rg" fill color operator.
  const color = s =>
    s
      .slice(1)
      .match(/../g)
      .map(v => num(parseInt(v, 16) / 255))
      .join(' ') + ' rg\n';

  // --- Fonts ---------------------------------------------------------------
  // Collect the glyphs used per font (glyph id -> code point) so each font
  // only lists the widths and Unicode mappings it actually needs.
  for (const page of pages)
    for (const r of page)
      if (r.kind === 'text') {
        const f = fonts[r.f],
          set = (used[r.f] ??= new Map());
        for (const ch of r.text) {
          const c = ch.codePointAt(0);
          set.set(f.glyph[c], c);
        }
      }
  for (const [key, set] of Object.entries(used)) {
    const f = fonts[key],
      raw = base64(f.data);
    const file = add(stream('/Length1 ' + raw.length, raw));
    const desc = add(
      `<< /Type /FontDescriptor /FontName /${f.name} /Flags ${f.angle ? 98 : 32} /FontBBox [${f.box.join(' ')}] /ItalicAngle ${f.angle} /Ascent ${f.ascent} /Descent ${f.descent} /CapHeight ${f.cap} /StemV 90 /FontFile2 ${file} 0 R >>`,
    );
    const ids = [...set.keys()].sort((a, b) => a - b);
    const widths = ids.map(g => g + ' [' + f.w[g] + ']').join(' ');
    const cid = add(
      `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${f.name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${desc} 0 R /CIDToGIDMap /Identity /W [${widths}] >>`,
    );
    // ToUnicode CMap. bfchar blocks are limited to 100 entries, so chunk them.
    let cmap =
      '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Folio-' +
      key +
      ' def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n';
    for (let i = 0; i < ids.length; i += 90) {
      const part = ids.slice(i, i + 90);
      cmap +=
        part.length +
        ' beginbfchar\n' +
        part.map(g => '<' + hex(g) + '> <' + hex(set.get(g)) + '>').join('\n') +
        '\nendbfchar\n';
    }
    cmap += 'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend';
    const map = add(stream('', bytes(cmap)));
    faceRefs[key] = add(
      `<< /Type /Font /Subtype /Type0 /BaseFont /${f.name} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${map} 0 R >>`,
    );
  }

  // --- Photo ---------------------------------------------------------------
  // app.js always stores photos as a 384x384 JPEG, which PDF can embed as-is.
  let imageRef = '';
  if (photo) {
    const jpg = base64(photo.split(',')[1]);
    const im = add(
      stream(
        '/Type /XObject /Subtype /Image /Width 384 /Height 384 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode',
        jpg,
      ),
    );
    imageRef = '/XObject << /Head ' + im + ' 0 R >>';
  }
  const resources = `<< /Font << ${Object.entries(faceRefs)
    .map(([k, i]) => '/' + k + ' ' + i + ' 0 R')
    .join(' ')} >> ${imageRef} >>`;

  // --- Pages ---------------------------------------------------------------
  // The layout measures y from the top; PDF measures from the bottom.
  for (const page of pages) {
    let body = '';
    const ann = [];
    for (const r of page) {
      const x = num(r.x),
        y = num(PH - r.y);
      if (r.kind === 'text') {
        const data = Array.from(r.text, ch => hex(fonts[r.f].glyph[ch.codePointAt(0)])).join('');
        body +=
          color(r.color) + `BT /${r.f} ${num(r.size)} Tf 1 0 0 1 ${x} ${y} Tm <${data}> Tj ET\n`;
        if (r.href) {
          // Clickable area plus a thin underline, matching the SVG preview.
          // The URI is hex-encoded so no characters need escaping.
          const dest = [...bytes(r.href)].map(c => c.toString(16).padStart(2, '0')).join('');
          ann.push(
            add(
              `<< /Type /Annot /Subtype /Link /Rect [${x} ${num(+y - 2)} ${num(r.x + r.w)} ${num(+y + r.size)}] /Border [0 0 0] /A << /S /URI /URI <${dest}> >> >>`,
            ) + ' 0 R',
          );
          body += `${x} ${num(+y - 1.4)} ${num(r.w)} 0.45 re f\n`;
        }
      } else if (r.kind === 'rect')
        body += color(r.color) + `${x} ${num(+y - r.h)} ${num(r.w)} ${num(r.h)} re f\n`;
      else body += `q ${r.w} 0 0 ${r.h} ${x} ${num(+y - r.h)} cm /Head Do Q\n`;
    }
    const content = add(stream('', bytes(body)));
    refs.push(
      add(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources ${resources} /Contents ${content} 0 R /Annots [${ann.join(' ')}] >>`,
      ) + ' 0 R',
    );
  }
  // --- File assembly -------------------------------------------------------
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Count ${pages.length} /Kids [${refs.join(' ')}] >>`;
  const chunks = [],
    offsets = [];
  let pos = 0; // byte offset, needed for the cross-reference table
  function emit(s) {
    const v = typeof s === 'string' ? bytes(s) : s;
    chunks.push(v);
    pos += v.length;
  }
  // The second line's high-bit bytes tell tools the file is binary.
  emit('%PDF-1.7\n%âãÏÓ\n');
  for (let i = 1; i < objects.length; i++) {
    offsets.push(pos);
    emit(i + ' 0 obj\n');
    const o = objects[i];
    if (Array.isArray(o)) o.forEach(emit);
    else emit(o);
    emit('\nendobj\n');
  }
  const start = pos;
  emit('xref\n0 ' + objects.length + '\n0000000000 65535 f \n');
  for (const n of offsets) emit(String(n).padStart(10, '0') + ' 00000 n \n');
  emit(`trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(chunks, { type: 'application/pdf' });
}
