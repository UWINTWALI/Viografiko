// Page layout engine. Turns a draft into a list of pages, each a flat list of
// positioned items ({kind: 'text' | 'rect' | 'photo', x, y, ...}). The SVG
// preview and the PDF writer both draw from this, so they always match.
//
// All measurements are in PDF points (1/72 in). y grows downwards here;
// pdf.js flips it. Font keys come from build.py:
//   r / b / i  Liberation Serif regular, bold, italic  (Classic layout)
//   s / t      DM Sans regular, bold                    (Campus layout)

const PW = 612, // US Letter width
  PH = 792; // US Letter height

// Glyph advance width in 1/1000 em. Unknown characters get a typical width
// so the layout stays sensible; unsupported() reports them separately.
const units = (f, ch) => fonts[f].w[fonts[f].glyph[ch.codePointAt(0)]] ?? 650;
const widthOf = (v, f, z) => (Array.from(v).reduce((n, ch) => n + units(f, ch), 0) * z) / 1000;
// Greedy word wrap to max points wide. A word longer than a whole line is
// broken between characters (long URLs, for example).
function wrap(v, max, f, z) {
  const result = [];
  let line = '',
    w = 0;
  for (const word of clean(v).split(' ')) {
    if (!word) continue;
    const part = (line ? ' ' : '') + word,
      size = widthOf(part, f, z);
    if (w + size <= max) {
      line += part;
      w += size;
      continue;
    }
    if (line) {
      result.push(line);
      line = '';
      w = 0;
    }
    for (const c of word) {
      const dx = (units(f, c) * z) / 1000;
      if (w + dx > max && line) {
        result.push(line);
        line = '';
        w = 0;
      }
      line += c;
      w += dx;
    }
  }
  if (line) result.push(line);
  return result;
}

function layout(d) {
  // --- Theme metrics -------------------------------------------------------
  const campus = d.theme === 'campus',
    tight = d.compact;
  const margin = tight ? 30 : 37,
    top = tight ? 27 : 34,
    bottom = PH - top,
    W = PW - 2 * margin;
  const regular = campus ? 's' : 'r',
    strong = campus ? 't' : 'b',
    italic = campus ? 's' : 'i';
  // z is the body font size, lh the body line height.
  const z = (campus ? 10.1 : 11.1) - (tight ? 0.65 : 0),
    lh = z * (tight ? 1.16 : 1.24);
  const ink = '#17191c',
    accent = campus ? '#b71a38' : ink,
    navy = '#152f50';

  // --- Drawing primitives --------------------------------------------------
  // y is the cursor on the current page; next() starts a new page.
  const pages = [[]];
  let y = top;
  const current = () => pages[pages.length - 1];
  const next = () => {
    pages.push([]);
    y = top;
  };
  const rect = (x, y, w, h, color) => current().push({ kind: 'rect', x, y, w, h, color });
  function put(text, x, y, f = regular, size = z, color = ink, href = '') {
    if (!text) return;
    current().push({ kind: 'text', text, x, y, f, size, color, href, w: widthOf(text, f, size) });
  }
  const center = (text, left, w, f, size, color, yy) =>
    put(text, left + (w - widthOf(text, f, size)) / 2, yy, f, size, color);

  // --- Header: photo, name, target role and contact line -------------------
  // A photo takes a 62 pt square on the left and pushes the header text right.
  const headerW = W - (d.photo ? 76 : 0),
    left = margin + (d.photo ? 76 : 0);
  if (d.photo) current().push({ kind: 'photo', x: margin, y: top, w: 62, h: 62 });
  function heading(value, f, size, color) {
    for (const line of wrap(value, headerW, f, size)) {
      if (y + size * 1.2 > bottom) next();
      if (campus) put(line, left, y + size * 0.88, f, size, color);
      else center(line, left, headerW, f, size, color, y + size * 0.88);
      y += size * 1.15;
    }
  }
  heading(campus ? clean(d.name).toUpperCase() : d.name, strong, campus ? 20 : 26, accent);
  heading(d.target, campus ? strong : italic, campus ? 11.2 : 12.3, campus ? navy : ink);

  // [label, href] pairs. Phones and emails become tel: and mailto: links.
  const contacts = [
    ...[d.phone, d.phone2].map(p => [
      clean(p),
      clean(p).replace(/[^+\d]/g, '') ? 'tel:' + clean(p).replace(/[^+\d]/g, '') : '',
    ]),
    [
      clean(d.email),
      /^[^\s@]+@[^\s@]+$/.test(clean(d.email)) ? 'mailto:' + encodeURI(clean(d.email)) : '',
    ],
    [clean(d.city), ''],
    ...rowsFor(d, 'social').map(l => [clean(l.title) || shortURL(l.url), web(l.url)]),
  ].filter(([s]) => s);

  // Lays out [label, url] items as "a  |  b  |  c", wrapping onto as many
  // lines as needed. mid=true centers each line (the Classic header).
  function linkLines(items, x, max, size, mid = false) {
    let line = [],
      w = 0;
    const lines = [],
      gap = widthOf('   |   ', regular, size);
    for (const [label, url] of items)
      for (const val of wrap(label, max, regular, size)) {
        const wd = widthOf(val, regular, size);
        if (line.length && w + gap + wd > max) {
          lines.push({ line, w });
          line = [];
          w = 0;
        }
        if (w) w += gap;
        line.push({ val, url, off: w });
        w += wd;
      }
    if (line.length) lines.push({ line, w });
    return lines.map(({ line, w }) => ({
      h: size * 1.36,
      draw(base) {
        const start = x + (mid ? (max - w) / 2 : 0);
        line.forEach(({ val, url, off }, i) => {
          if (i) put('|', start + off - gap * 0.57, base + size, regular, size, '#777777');
          put(val, start + off, base + size, regular, size, campus ? navy : ink, url);
        });
      },
    }));
  }
  if (contacts.length) y += 2;
  for (const line of linkLines(contacts, left, headerW, z - 0.7, !campus)) {
    if (y + line.h > bottom) next();
    line.draw(y);
    y += line.h;
  }
  if (d.photo) y = Math.max(y, top + 62);
  if (y > top) y += tight ? 1 : 4;

  // --- Content blocks ------------------------------------------------------
  // Everything below the header is measured first and placed afterwards.
  // A "line" is {h, draw(y)}: its height plus a function that emits the
  // items at a given y. An entry is an array of lines; a section is a title
  // plus a list of entries.
  const sections = [];
  function section(title, groups) {
    const nonempty = groups.filter(g => g.length);
    if (nonempty.length) sections.push({ title, groups: nonempty });
  }
  // Wrapped paragraph, optionally with a bullet hanging to the left of x.
  function para(text, opts = {}) {
    const {
      x = 0,
      indent = 0,
      f = regular,
      size = z,
      bullet = false,
      href = '',
      limit = W - x,
    } = opts;
    return wrap(text, limit - indent, f, size).map((s, i) => ({
      h: lh,
      draw(base) {
        if (i === 0 && bullet) put('•', margin + x - 10, base + z * 0.9, regular, z);
        put(s, margin + x, base + z * 0.9, f, size, ink, href);
      },
    }));
  }
  // Text a on the left and b right-aligned on the same row, e.g. a job title
  // and its dates. b may use up to 39% of the width; both sides wrap.
  function pair(a, b, f = strong, size = z, rf = regular) {
    a = clean(a);
    b = clean(b);
    if (!a && !b) return [];
    const x = campus ? 0 : 6,
      full = W - x,
      side = Math.min(full * 0.39, widthOf(b, rf, z - 0.35));
    const A = wrap(a, full - (b ? side + 11 : 0), f, size);
    const B = wrap(b, Math.max(side + 0.01, 1), rf, z - 0.35);
    return Array.from({ length: Math.max(A.length, B.length) }, (_, i) => ({
      h: lh + 0.45,
      draw(base) {
        if (A[i]) put(A[i], margin + x, base + z * 0.93, f, size);
        if (B[i])
          put(B[i], PW - margin - widthOf(B[i], rf, z - 0.35), base + z * 0.93, rf, z - 0.35);
      },
    }));
  }
  // Builds the lines for one entry r of section k. Each section type has its
  // own heading style; bullet points and links follow in the same way for all.
  function group(k, r) {
    const title = clean(r.title),
      sub = clean(r.sub),
      date = clean(r.date),
      place = clean(r.place);
    let lines = [],
      inlineCertLinks = false;
    if (['skills', 'languages'].includes(k)) {
      // "Category: items" with the items indented past the bold label, unless
      // the label is too long, in which case it's a plain paragraph.
      const label = title + (title && sub ? ': ' : '');
      const sep = widthOf(label, strong, z) + 1;
      if (label && sub && sep < W * 0.55) {
        const parts = wrap(sub, W - 6 - sep, regular, z);
        lines = parts.map((txt, i) => ({
          h: lh,
          draw(base) {
            if (i === 0) put(label, margin + 5, base + z * 0.9, strong, z);
            put(txt, margin + 5 + sep, base + z * 0.9);
          },
        }));
      } else lines = para(label + sub, { x: 5 });
    } else if (k === 'links') {
      lines = para(title || shortURL(r.url), { x: 5, f: strong, href: web(r.url) }).concat(
        para(sub, { x: 5 }),
      );
    } else if (k === 'education') {
      lines = pair(title, place).concat(pair(sub, date, italic, z, italic));
    } else if (['experience', 'volunteering'].includes(k)) {
      lines = pair(title, date).concat(pair(sub, place, italic, z, italic));
    } else if (k === 'references') {
      lines = pair(title, place).concat(para(sub, { x: 6 }));
    } else if (k === 'certifications') {
      // Certificates put their links on the right next to the date
      // ("2024  |  Verify") when they fit; otherwise they get the usual
      // link line underneath.
      const certLinks = entryLinks(r)
        .filter(l => web(l.url))
        .map(l => ({ label: clean(l.title) || shortURL(l.url), url: web(l.url) }));
      const sep = '  |  ',
        linkSize = z - 0.35,
        sepWidth = widthOf(sep, regular, linkSize);
      const dateWidth = widthOf(date, regular, linkSize);
      const linksWidth =
        certLinks.reduce((n, l) => n + widthOf(l.label, regular, linkSize), 0) +
        Math.max(0, certLinks.length - 1) * sepWidth;
      const rightWidth = dateWidth + (date && certLinks.length ? sepWidth : 0) + linksWidth;
      if (certLinks.length && rightWidth <= W * 0.55) {
        inlineCertLinks = true;
        const x = campus ? 0 : 6,
          full = W - x,
          rightStart = PW - margin - rightWidth;
        const A = wrap(
          [title, sub].filter(Boolean).join(' — '),
          Math.max(1, full - rightWidth - 11),
          strong,
          z,
        );
        lines = Array.from({ length: Math.max(A.length, 1) }, (_, i) => ({
          h: lh + 0.45,
          draw(base) {
            if (A[i]) put(A[i], margin + x, base + z * 0.93, strong, z);
            if (i === 0) {
              let cursor = rightStart;
              if (date) {
                put(date, cursor, base + z * 0.93, regular, linkSize);
                cursor += dateWidth;
                if (certLinks.length) {
                  put(sep, cursor, base + z * 0.93, regular, linkSize);
                  cursor += sepWidth;
                }
              }
              certLinks.forEach((link, index) => {
                if (index) {
                  put(sep, cursor, base + z * 0.93, regular, linkSize);
                  cursor += sepWidth;
                }
                put(link.label, cursor, base + z * 0.93, regular, linkSize, ink, link.url);
                cursor += widthOf(link.label, regular, linkSize);
              });
            }
          },
        }));
      } else lines = pair([title, sub].filter(Boolean).join(' — '), date, strong, z);
    } else {
      const join = k === 'projects' ? '  |  ' : ' — ';
      lines = pair([title, sub].filter(Boolean).join(join), date, strong, z);
    }
    // One bullet per line. Users often type their own "-" or "•", so strip it.
    for (const b of str(r.points).split('\n')) {
      lines.push(...para(clean(b).replace(/^[-•●*]\s*/, ''), { x: 21, bullet: true }));
    }
    const links = entryLinks(r)
      .filter(l => web(l.url))
      .map(l => [clean(l.title) || shortURL(l.url), web(l.url)]);
    if (!inlineCertLinks) lines.push(...linkLines(links, margin + 6, W - 6, z - 0.6));
    return lines;
  }

  // About Me always comes first and references always come last.
  section('About Me', [para(sentences(d).join(' '), { f: regular })]);
  for (const k of [...d.order, 'references']) {
    const title = k === 'custom' && clean(d.customTitle) ? clean(d.customTitle) : names[k];
    section(
      title,
      rowsFor(d, k).map(r => group(k, r)),
    );
  }
  // --- Pagination ----------------------------------------------------------
  // hh is the height of a section heading, space the gap above it.
  const hh = campus ? 19 : 18,
    space = tight ? 5 : 9;

  // Section heading: a colored band (Campus) or text over a rule (Classic).
  // Long titles shrink to fit the width.
  function band(t) {
    const text = t.toUpperCase(),
      face = campus ? 't' : 'r';
    const size = Math.min(campus ? 10.6 : 12.4, (W - 10) / Math.max(1, widthOf(text, face, 1)));
    if (campus) {
      rect(margin, y, W, 14, t === 'Education' || t === 'About Me' ? navy : accent);
      put(text, margin + 4, y + 10.7, face, size, '#ffffff');
    } else {
      put(text, margin, y + 10, face, size);
      rect(margin, y + 12.6, W, 0.55, ink);
    }
    y += hh;
  }
  const height = arr => arr.reduce((n, r) => n + r.h, 0);
  for (const { title, groups } of sections) {
    // Don't leave a heading stranded at the bottom of a page: require room
    // for the first entry (or its first three lines if it's very long).
    const start = height(groups[0]);
    const req = start < 180 ? start : height(groups[0].slice(0, 3));
    if (y + space + hh + req > bottom) next();
    if (y > top) y += space;
    band(title);
    groups.forEach((lines, index) => {
      let gap = index
        ? title === 'Technical Skills' || title === 'Languages'
          ? 0
          : tight
            ? 3
            : 5.5
        : 0;
      // Move a whole entry to the next page rather than splitting it, as
      // long as it fits on one page. The heading repeats on the new page.
      const h = height(lines);
      if (index && y + gap + h > bottom && h <= bottom - top - hh) {
        next();
        band(title);
        gap = 0;
      }
      y += gap;
      for (let i = 0; i < lines.length; i++) {
        const ln = lines[i];
        if (y + ln.h > bottom) {
          next();
          band(title);
        }
        ln.draw(y);
        y += ln.h;
      }
    });
  }
  return pages;
}

// Characters on the pages that the embedded fonts can't draw. When there are
// any, the app exports through the browser's print dialog instead.
function unsupported(pages) {
  const missing = new Set();
  for (const page of pages)
    for (const r of page)
      if (r.kind === 'text')
        for (const ch of r.text)
          if (fonts[r.f].glyph[ch.codePointAt(0)] === undefined) missing.add(ch);
  return [...missing];
}
