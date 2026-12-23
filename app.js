// Editor UI: navigation, form rendering, draft storage and the SVG preview.
// Depends on data.js (schema), layout.js (page layout) and pdf.js (export).

const $ = s => document.getElementById(s),
  esc = escapeHtml;

// ---------------------------------------------------------------------------
// Icons and small HTML helpers
// ---------------------------------------------------------------------------

// 24x24 stroke paths, drawn with currentColor by the .ic class.
const icons = {
  right: 'M4 12h16m-6-6 6 6-6 6',
  left: 'M20 12H4m6 6-6-6 6-6',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  down: 'm6 9 6 6 6-6',
  up: 'm6 15 6-6 6 6',
  x: 'm6 6 12 12M6 18 18 6',
  check: 'm5 12 4 4L19 6',
  folder: 'M3 6Q3 4 5 4h5l2 3h7q2 0 2 2v9q0 2-2 2H5q-2 0-2-2ZM3 9h18',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 16v4h16v-4',
  resume: 'M5 3q0-1 1-1h8l5 5v14q0 1-1 1H6q-1 0-1-1ZM14 2v5h5M8.5 11H15m-6.5 4H15m-6.5 4H12',
  cv: 'M7 2h13v16H7zM4 6v15h12M10 6h7m-7 4h7m-7 4h4',
  eye: 'M2 12Q12-4 22 12 12 28 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  shield: 'm12 2 8 3v6q0 7-8 11-8-4-8-11V5ZM8 12l3 3 5-6',
  menu: 'M4 6h16M4 12h16M4 18h16',
  trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7',
  copy: 'M8 8h13v13H8ZM4 16H3V3h13v1',
  edit: 'M4 20l4-1L21 6l-3-3L5 16ZM14 7l3 3',
  image: 'M3 4h18v16H3ZM3 17l5-5 4 4 4-5 5 6M10 9a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0',
  link: 'M10 14l4-4M8 10l-3 3a4 4 0 0 0 6 6l3-3m-4-8 3-3a4 4 0 0 1 6 6l-3 3',
};
const ico = k =>
  `<svg aria-hidden="true" class="ic" viewBox="0 0 24 24"><path d="${icons[k]}"/></svg>`;
// Every button carries a data-act string. The click handler at the bottom of
// this file dispatches on it, e.g. "goto:3" or "remove:projects:0".
const btn = (action, text, klass = 'btn', icon = '') =>
  `<button data-act="${action}" class="${klass}">${icon ? ico(icon) : ''}${text}</button>`;
// Icon-only button. The label doubles as the tooltip and the accessible name.
const ib = (action, icon, label, disabled = false) =>
  `<button class="icon" type="button" data-act="${action}" aria-label="${esc(label)}" title="${esc(label)}" ${disabled ? 'disabled' : ''}>${ico(icon)}</button>`;
const docName = t => (t === 'cv' ? 'CV' : 'Résumé');
const titleOf = d =>
  clean(d.label) ||
  [clean(d.name), clean(d.target)].filter(Boolean).join(' · ') ||
  'Untitled ' + docName(d.type);

// ---------------------------------------------------------------------------
// App state
// ---------------------------------------------------------------------------

// doc is the draft being edited (null on the home screen). kind and theme are
// only the home screen's choices for the next new document.
let doc = null,
  step = 0,
  kind = 'resume',
  theme = 'classic',
  zoom = 0,
  pages = [],
  drafts = [],
  ready = false,
  server = false,
  flash,
  saving;
// Server mode bookkeeping: the last revision we saw per draft (for conflict
// detection), a promise chain so saves go out one at a time, the number of
// requests in flight, and the ids of drafts whose last save failed.
let revisions = {},
  queue = Promise.resolve(),
  pending = 0,
  errors = new Set();
const key = 'folio.drafts.v1'; // localStorage key for browser-only mode

$('drafts').innerHTML = ico('folder') + 'My drafts';
$('drafts').ariaLabel = 'My drafts';
$('export').innerHTML = ico('download') + 'Export PDF';

// Register the embedded fonts so the SVG preview uses exactly the same glyphs
// and metrics as the exported PDF.
for (const [k, f] of Object.entries(fonts)) {
  const face = new FontFace('Folio' + k, 'url(data:font/ttf;base64,' + f.data + ')');
  document.fonts.add(face);
  face.load();
}

// ---------------------------------------------------------------------------
// Toasts, dialog and storage status
// ---------------------------------------------------------------------------

function toast(msg) {
  clearTimeout(flash);
  $('toast').textContent = msg;
  flash = setTimeout(() => ($('toast').textContent = ''), 4600);
}
function showModal(heading, body) {
  $('dialogInside').innerHTML =
    `<div class="row"><h2>${esc(heading)}</h2>${ib('close', 'x', 'Close')}</div>` + body;
  if (!$('dialog').open) $('dialog').showModal();
}
function closeModal() {
  $('dialog').close();
}
// Updates the storage label in the header bar.
function onDevice() {
  $('local').innerHTML =
    ico(errors.size ? 'edit' : 'shield') +
    (errors.size
      ? 'Save failed'
      : pending || saving
        ? 'Saving…'
        : server
          ? doc
            ? 'Saved on server'
            : 'Server storage'
          : doc
            ? 'Saved in browser'
            : 'Browser storage');
}

// ---------------------------------------------------------------------------
// Draft storage
// ---------------------------------------------------------------------------

// Uses the server if /api/drafts answers with JSON, otherwise falls back to
// localStorage. Static hosts and file:// both end up in browser mode.
async function readDrafts() {
  if (location.protocol !== 'file:') {
    try {
      const res = await fetch('/api/drafts', { headers: { 'X-Folio': '1' }, cache: 'no-store' });
      if (res.ok && res.headers.get('Content-Type')?.includes('application/json')) {
        const a = await res.json();
        drafts = a.map(r => {
          const d = restore(r.doc);
          revisions[d.id] = r.revision;
          return d;
        });
        server = true;
      }
    } catch {}
  }
  if (!server)
    try {
      drafts = JSON.parse(localStorage.getItem(key) || '[]').map(restore);
    } catch {
      toast('Local storage is unavailable. Keep a draft backup.');
    }
  ready = true; // clicks are ignored until drafts have loaded
  home();
}

// Sends a debounced save right away, if one is waiting.
function flush() {
  if (saving) {
    clearTimeout(saving);
    saving = null;
    if (doc) commit(doc);
  }
}
// Persists draft d, or deletes it when del is true. Browser mode rewrites the
// whole list; server mode queues one request carrying the expected revision.
function commit(d, del = false) {
  if (!server) {
    try {
      localStorage.setItem(key, JSON.stringify(drafts));
      errors.clear();
    } catch {
      errors.add(d.id);
      toast('Storage full or disabled. Download a backup from My drafts.');
    }
    onDevice();
    return;
  }
  const body = del ? undefined : JSON.stringify(d),
    item = d.id;
  pending++;
  onDevice();
  queue = queue
    .then(async () => {
      const res = await fetch('/api/drafts/' + item, {
        method: del ? 'DELETE' : 'PUT',
        headers: {
          'X-Folio': '1',
          'Content-Type': 'application/json',
          'X-Revision': String(revisions[item] || 0),
        },
        body,
      });
      const v = await res.json();
      if (!res.ok) throw Error(v.error || 'Save failed');
      revisions[item] = v.revision || 0;
      errors.delete(item);
    })
    .catch(e => {
      errors.add(item);
      // A failed delete puts the draft back in the list so it isn't lost.
      if (del && !drafts.some(x => x.id === item)) drafts.push(d);
      toast(e.message + '. Check My drafts and back up your work.');
    })
    .finally(() => {
      pending--;
      onDevice();
    });
}
// Call after every edit. Server saves are debounced by 350 ms so typing
// doesn't send a request per keystroke; now=true skips the wait.
function changed(now = false) {
  if (!doc) return;
  clearTimeout(saving);
  saving = null;
  doc.updated = Date.now();
  if (!server || now) commit(doc);
  else {
    saving = setTimeout(flush, 350);
    onDevice();
  }
  $('docTitle').textContent = titleOf(doc);
}

// Don't lose a pending save when the tab closes or goes to the background.
window.addEventListener('beforeunload', e => {
  flush();
  if (pending || errors.size) {
    e.preventDefault();
    e.returnValue = '';
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) flush();
});

// ---------------------------------------------------------------------------
// Drafts dialog, file downloads and the home screen
// ---------------------------------------------------------------------------

function listDrafts() {
  flush();
  const rows = drafts
    .slice()
    .sort((a, b) => b.updated - a.updated)
    .map(
      d => `<div class="listline">
  <button data-act="open:${d.id}"><strong>${esc(titleOf(d))}</strong><small>${docName(d.type)} · ${new Date(d.updated).toLocaleDateString()}${errors.has(d.id) ? ' · Unsaved' : ''}</small></button>
  ${ib('duplicate:' + d.id, 'copy', 'Make a copy')}${ib('backup:' + d.id, 'download', 'Download JSON backup')}${ib('delete:' + d.id, 'trash', 'Delete draft')}</div>`,
    )
    .join('');
  showModal(
    'My drafts',
    `<p class="hint">${server ? 'Drafts are stored on this server and linked to your browser cookie.' : 'Drafts are stored in this browser.'} Back up a draft before clearing browser data or switching devices. Anyone using this browser profile can open your drafts.</p>
 ${rows || '<p class="callout">Your saved documents will appear here.</p>'}
 <br><div class="row">${btn('home', 'New document', 'btn solid', 'plus')}${btn('import', 'Import backup', 'btn', 'upload')}</div>`,
  );
}
function newDoc(d) {
  flush();
  closeModal();
  drafts.unshift(d);
  doc = d;
  changed(true);
  goto(0);
}
// Triggers a download. The object URL is kept alive briefly because some
// browsers start the download asynchronously.
function saveBlob(blob, filename) {
  const a = document.createElement('a'),
    url = URL.createObjectURL(blob);
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
// "Amara Kamanzi" -> "Amara_Kamanzi_Resume". Keeps letters from any script.
function fileName(d) {
  return (
    (clean(d.name) || 'My').replace(/[^\p{L}\p{N}]+/gu, '_') +
    '_' +
    (d.type === 'cv' ? 'CV' : 'Resume')
  );
}
// Two-option segmented control, used for the layout and document type.
function switches(current, a, b, labelA, labelB, action = 'theme') {
  return `<div class="tabs">${[
    [a, labelA],
    [b, labelB],
  ]
    .map(
      ([k, label]) =>
        `<button data-act="${action}:${k}" aria-pressed="${k === current}">${action === 'theme' ? '<i class="swatch ' + k + '"></i>' : ''}${label}</button>`,
    )
    .join('')}</div>`;
}
const themeButtons = t => switches(t, 'classic', 'campus', 'Classic', 'Campus');
function home() {
  flush();
  closeModal();
  doc = null;
  zoom = 0;
  document.body.classList.remove('showpaper');
  $('editor').className = 'home';
  $('docTitle').textContent = '';
  $('export').hidden = true;
  $('progress').innerHTML = $('foot').innerHTML = '';
  const option = (k, label, sub) =>
    `<button class="option" data-act="kind:${k}" aria-pressed="${kind === k}">${ico(k)}<i>${kind === k ? ico('check') : ''}</i><strong>${label}</strong><small>${sub}</small></button>`;
  $('form').innerHTML = `<div class="eyebrow">New document</div>
 <h1>What are you creating?</h1><p class="lead">Choose a format and a layout. You can change both as you write.</p>
 <div class="options">${option('resume', 'Résumé', 'One page preferred. Two at most.')}${option('cv', 'CV', 'A fuller history in up to two pages.')}</div>
 <h3>Choose a layout</h3>${themeButtons(theme)}
 ${btn('new', 'Create ' + (kind === 'cv' ? 'CV' : 'résumé') + ico('right'), 'btn solid big')}
 <div class="center">${btn('sample', 'Edit example', 'textlink', 'edit')}<span class="dotsep">·</span>${btn('import', 'Import backup', 'textlink', 'upload')}</div>
 <div class="center mobile">${btn('preview', 'Preview layout', 'btn small', 'eye')}</div>
 ${drafts.length ? '<hr><div class="row"><small>' + drafts.length + ' saved draft' + (drafts.length === 1 ? '' : 's') + '</small>' + btn('drafts', 'Resume editing', 'textlink', 'folder') + '</div>' : ''}
 <p class="hint" style="margin-top:22px">${server ? 'Drafts save on this server for this browser.' : 'Drafts save in this browser.'} The example uses fictional details.</p>`;
  onDevice();
  renderPaper();
}

// ---------------------------------------------------------------------------
// Preview
// ---------------------------------------------------------------------------

// Draws one page of layout items as SVG. Text and links are positioned the
// same way pdf.js writes them, so the preview matches the export.
function svgPage(page, d) {
  let content = '';
  for (const r of page) {
    if (r.kind === 'rect')
      content += `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="${r.color}"/>`;
    else if (r.kind === 'photo')
      content += `<image href="${d.photo}" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}"/>`;
    else {
      const line = `<text x="${r.x}" y="${r.y}" font-size="${r.size}" font-family="Folio${r.f}" fill="${r.color}" style="white-space:pre;font-kerning:none;font-variant-ligatures:none">${esc(r.text)}</text>`;
      content += r.href
        ? `<a href="${esc(r.href)}" target="_blank" rel="noopener noreferrer">${line}<path stroke="${r.color}" stroke-width=".45" d="M${r.x} ${r.y + 1.4}h${r.w}"/></a>`
        : line;
    }
  }
  return `<div class="page"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PW} ${PH}">${content}</svg></div>`;
}
// Sizes the pages to the preview pane, or to the manual zoom level.
// 816 px is a US Letter page at 100% (8.5 in x 96 dpi).
function fit() {
  const box = $('paperScroll'),
    avail = box.clientWidth - parseFloat(getComputedStyle(box).paddingLeft) * 2 - 3;
  const w = zoom
    ? zoom * 816
    : Math.min(820, Math.max(230, avail), Math.max(485, ((box.clientHeight - 34) * PW) / PH));
  for (const page of $('papers').children) {
    page.style.width = w + 'px';
    page.style.height = (w * PH) / PW + 'px';
  }
  if ($('zoom')) $('zoom').textContent = Math.round(w / 8.16) + '%';
}
new ResizeObserver(fit).observe($('paperScroll'));

// Re-runs the layout and redraws the preview. On the home screen there is no
// draft yet, so it shows the sample document instead.
function renderPaper() {
  const d = doc || sample(kind, theme);
  pages = layout(d);
  const msg =
    pages.length > 2
      ? 'Over the two-page limit. Shorten entries or choose compact spacing in Review.'
      : pages.length === 2 && d.type === 'resume'
        ? 'Your résumé uses two pages. Aim for one when possible.'
        : '';
  $('warning').textContent = msg;
  $('toolbar').innerHTML =
    `${btn('edit', 'Back', 'btn small mobile', 'left')}<span class="tinyhide">${doc ? 'Live preview' : 'Example ' + (kind === 'cv' ? 'CV' : 'résumé')}</span><span class="spacer"></span><small>${pages.length} page${pages.length === 1 ? '' : 's'}</small><div class="group">${ib('out', 'minus', 'Zoom out')}<button id="zoom" data-act="fit" title="Fit page"></button>${ib('in', 'plus', 'Zoom in')}</div>`;
  $('papers').innerHTML = pages.map(p => svgPage(p, d)).join('');
  fit();
  if (!pages[0].length)
    $('papers').querySelector('svg').innerHTML =
      '<text x="306" y="365" text-anchor="middle" font-size="15" font-family="DM" fill="#77867d">Your details will appear here</text>';
  if (doc && $('aboutHint')) $('aboutHint').textContent = profileHint();
  if (doc && $('checks'))
    $('checks').textContent =
      issues().join(' ') || 'Ready to export. Check every detail before sending.';
}

// ---------------------------------------------------------------------------
// Writing guidance and pre-export checks
// ---------------------------------------------------------------------------

// Feedback shown under the About Me prompts.
function profileHint() {
  const s = sentences(doc),
    n = s.length;
  if (/\bstudent\b/i.test(s[0] || ''))
    return 'Lead with a professional role. Education can cover your student status.';
  if (doc.about.slice(0, 4).some(v => !clean(v)))
    return n + ' of 4–5 sentences. Complete the first four prompts in order.';
  if (s.some(line => /[!?]\s+\S|\.\s+[A-Z]/.test(line)))
    return 'Check that each field contains one sentence.';
  return n + ' sentences. Does the evidence show why your work matters?';
}
// Problems listed in Review and the export dialog. None of them block export
// except the page limit; downloadPdf handles that separately.
function issues() {
  const checks = [];
  if (!clean(doc.name)) checks.push('Add your name.');
  if (!clean(doc.email) && !clean(doc.phone) && !clean(doc.phone2))
    checks.push('Add an email or phone number.');
  if (clean(doc.email) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean(doc.email)))
    checks.push('Check your email address.');
  if (!clean(doc.target)) checks.push('Specify your target role.');
  if (!profileHint().includes('Does the evidence')) checks.push(profileHint());
  if (badLinks(doc)) checks.push('Some links are incomplete or invalid. They will be omitted.');
  if (pages.length > 2) checks.push('Reduce the document to two pages before export.');
  if (unsupported(pages).length)
    checks.push('Use browser printing for characters outside the embedded fonts.');
  return checks;
}

// ---------------------------------------------------------------------------
// Form fields
// ---------------------------------------------------------------------------

// Reads a value from the draft by dotted path, e.g. "projects.0.title".
// Inputs store the same path in data-field, which the input handler writes back.
function get(path) {
  return path.split('.').reduce((v, k) => v[k], doc);
}
// Text input, or a textarea when type is 'area'. wide spans both grid columns.
function field(path, label, placeholder = '', type = '', wide = false, max = 180) {
  const val = esc(get(path) || ''),
    attr = `data-field="${path}" placeholder="${esc(placeholder)}" maxlength="${max}" autocomplete="off"`;
  return `<label class="field ${wide ? 'full' : ''}">${esc(label)}${type === 'area' ? `<textarea ${attr} rows="${max > 650 ? 4 : 2}">${val}</textarea>` : `<input ${attr} type="${type || 'text'}" value="${val}">`}</label>`;
}
function check(path, label) {
  return `<label class="check"><input type="checkbox" data-field="${path}" ${get(path) ? 'checked' : ''}>${label}</label>`;
}
// Editable list of {title, url} links stored at path.
function linkEditor(path) {
  return (
    get(path)
      .map(
        (r, i) =>
          `<div class="inline">${field(path + '.' + i + '.title', 'Label', 'Portfolio')}${field(path + '.' + i + '.url', 'Link', 'https://…', 'url', false, 1024)}${ib('cut:' + path + ':' + i, 'x', 'Remove link')}</div>`,
      )
      .join('') + btn('url:' + path, 'Add link', 'textlink', 'plus')
  );
}

// ---------------------------------------------------------------------------
// Editor steps
// ---------------------------------------------------------------------------

// Step 1: name, contact details, photo and profile links.
function contact() {
  return `<div class="grid">
 ${field('name', 'Full name', 'Your full name', '', true, 110)}
 ${field('target', 'Target role', 'e.g. Data Analyst Intern', '', true, 110)}
 ${field('email', 'Email', 'name@example.com', 'email') + field('phone', 'Phone', '+250 …', 'tel')}
 ${field('city', 'Location', 'City, country') + field('phone2', 'Second phone (optional)', '+254 …', 'tel')}</div>
 <hr><div class="row"><div><h3>Profile photo</h3><small>Optional · square crop</small></div>${doc.photo ? `<img class="thumb" alt="Profile" src="${doc.photo}">` : ''}<div class="smallrow">${btn('photo', doc.photo ? 'Replace' : 'Add photo', 'btn small', 'image')}${doc.photo ? ib('clearphoto', 'x', 'Remove photo') : ''}</div></div>
 <input hidden type="file" id="photo" accept="image/png,image/jpeg,image/webp">
 <hr><h3>Contact links</h3><p class="hint">LinkedIn, a personal website or any public profile.</p>${linkEditor('social')}
 <details><summary>Application notes <small>Private</small></summary><div class="inner">${field('notes', 'Job description or priorities', 'What does this employer need?', 'area', true, 3000)}<small>Saved in your draft and backup only. Never printed.</small></div></details>`;
}
function moveButtons(path, i) {
  const n = get(path).length;
  return (
    ib('move:' + path + ':' + i + ':-1', 'up', 'Move up', !i) +
    ib('move:' + path + ':' + i + ':1', 'down', 'Move down', i === n - 1)
  );
}
// One card per entry in section k (projects, experience, ...), built from the
// field list in data.js, followed by an "Add" button.
function entries(k) {
  const item = single[k],
    arr = doc[k];
  return (
    arr
      .map((r, i) => {
        const path = k + '.' + i;
        return `<div class="card" id="row-${k}-${i}">
   <div class="row"><strong>${item[0].toUpperCase() + item.slice(1)} ${i + 1}</strong><div class="smallrow">${moveButtons(k, i)}${ib('remove:' + k + ':' + i, 'trash', 'Remove ' + item)}</div></div>
   <div class="grid">${fields[k].map(([f, l, p, t]) => field(path + '.' + f, l, p, t || (['github', 'demo', 'url'].includes(f) ? 'url' : ''), f === 'title' || f === 'points' || (f === 'sub' && k !== 'links') || f === 'url' || (f === 'date' && k === 'projects'), t ? 3500 : ['url', 'github', 'demo'].includes(f) ? 1024 : 300)).join('')}</div>
   ${supportsLinks(k) ? linkEditor(path + '.urls') : ''}
   <div style="margin-top:9px">${check(path + '.hidden', 'Hide this ' + item + ' in the document')}</div>
  </div>`;
      })
      .join('') +
    `<div style="margin-top:15px">${btn('add:' + k, 'Add ' + item, 'btn', 'plus')}</div>`
  );
}
// "More sections" step: each optional section sits in a collapsible group.
// References only show their entries once the employer has asked for them.
function extra() {
  return [...more, 'references']
    .map(
      k => `<details data-group="${k}"><summary>${names[k]}<small>${doc[k].length || 'Optional'}</small></summary><div class="inner">
  ${k === 'custom' ? field('customTitle', 'Section heading', 'Leadership', '', true, 40) : ''}
  ${k === 'references' ? check('refs', 'The employer requested references') : ''}
  ${k === 'links' ? '<p class="hint">Link to articles, talks, portfolios or other work.</p>' : ''}
  ${k !== 'references' || doc.refs ? entries(k) : ''}</div></details>`,
    )
    .join('');
}
// Last step: checks, draft name, format, layout and section order. Only
// sections that currently have content can be reordered.
function review() {
  const shown = doc.order.filter(k => rowsFor(doc, k).length);
  return `<div class="callout" id="checks"></div>
 <div class="grid">${field('label', 'Draft name (private)', 'My general résumé', '', true, 100)}</div>
 <h3>Document type</h3>${switches(doc.type, 'resume', 'cv', 'Résumé', 'CV', 'type')}
 <br><h3>Layout</h3>${themeButtons(doc.theme)}<br>${check('compact', 'Use compact spacing')}
 <hr><h3>Section order</h3><p class="hint">Contact details and About Me stay at the top. Requested references stay last.</p>
 ${shown
   .map(
     (
       k,
       i,
     ) => `<div class="listline"><button data-act="jump:${k}">${k === 'custom' ? esc(doc.customTitle || names[k]) : names[k]}</button>
 ${ib('order:' + k + ':-1', 'up', 'Move ' + names[k] + ' up', !i)}${ib('order:' + k + ':1', 'down', 'Move ' + names[k] + ' down', i === shown.length - 1)}</div>`,
   )
   .join('')}
 <hr><div class="row">${btn('duplicate:' + doc.id, 'Tailor a copy', 'btn small', 'copy')}${btn('backup:' + doc.id, 'Draft backup', 'btn small', 'download')}</div>
 <p class="hint" style="margin-top:12px">Make a separate version for a role or keep a JSON backup for another browser.</p>`;
}
// Rebuilds the form for the current step. With preserve=true it keeps the
// scroll position and open sections, so re-rendering after an edit doesn't
// make the page jump. newGroup opens and scrolls to that optional section.
function renderForm(preserve = false, newGroup = '') {
  const pos = $('formScroll').scrollTop,
    open = preserve
      ? [...document.querySelectorAll('details[open]')].map(e => e.dataset.group)
      : [];
  const k = stepIds[step];
  $('editor').className = '';
  $('export').hidden = false;
  $('docTitle').textContent = titleOf(doc);
  $('progress').innerHTML =
    `<div class="navrow"><span>${docName(doc.type)} &nbsp; / &nbsp; Step ${step + 1} of ${stepIds.length}</span>${btn('sections', 'All sections', 'textlink', 'menu')}</div>
 <div class="track">${stepIds.map((id, i) => `<button title="${names[id]}" aria-label="${names[id]}" data-act="goto:${i}" class="${i === step ? 'active' : i < step ? 'filled' : ''}"></button>`).join('')}</div>`;
  let body = '';
  if (k === 'contact') body = contact();
  else if (k === 'about')
    body = `<div class="grid">${aboutFields.map(([l, p], i) => field('about.' + i, i + 1 + '. ' + l, p, 'area', true, 600)).join('')}</div><div id="aboutHint" class="callout"></div>`;
  else if (k === 'extra') body = extra();
  else if (k === 'review') body = review();
  else {
    // Open core sections with one blank entry ready to fill in.
    if (!doc[k].length && !preserve) doc[k].push(empty());
    body = entries(k);
  }
  $('form').innerHTML = `<h2>${names[k]}</h2><p class="lead">${tips[k]}</p>` + body;
  $('foot').innerHTML =
    btn(step ? 'goto:' + (step - 1) : 'home', step ? 'Back' : 'Home', 'btn plain', 'left') +
    btn('preview', 'Preview', 'btn small mobile', 'eye') +
    btn(
      k === 'review' ? 'export' : 'goto:' + (step + 1),
      k === 'review' ? 'Export PDF' : step === 6 ? 'Review' + ico('right') : 'Next' + ico('right'),
      'btn solid',
      k === 'review' ? 'download' : '',
    );
  for (const el of document.querySelectorAll('details'))
    if (open.includes(el.dataset.group) || (newGroup && newGroup === el.dataset.group))
      el.open = true;
  $('formScroll').scrollTop = preserve ? pos : 0;
  if (newGroup)
    document
      .querySelector('details[data-group="' + newGroup + '"]')
      ?.scrollIntoView({ block: 'start' });
  renderPaper();
  onDevice();
}
function goto(i, group = '') {
  closeModal();
  document.body.classList.remove('showpaper');
  step = i;
  renderForm(false, group);
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

// Builds the PDF in the browser. Falls back to the print dialog when the text
// contains characters the embedded fonts can't draw. Step 7 is Review.
function downloadPdf(print) {
  flush();
  renderPaper();
  if (!clean(doc.name)) {
    toast('Add your name before exporting.');
    goto(0);
    return;
  }
  if (pages.length > 2) {
    goto(7);
    toast('Reduce the document to two pages. Try compact spacing.');
    return;
  }
  const html = pages.map(p => svgPage(p, doc)).join('');
  if (print || unsupported(pages).length) {
    $('printout').innerHTML = html;
    closeModal();
    window.print();
    return;
  }
  saveBlob(createPdf(pages, doc.photo), fileName(doc) + '.pdf');
  closeModal();
}
function exportDialog() {
  renderPaper();
  const notes = issues(),
    alt = unsupported(pages).length > 0;
  if (!clean(doc.name) || pages.length > 2) {
    downloadPdf(false);
    return;
  }
  showModal(
    'Export ' + docName(doc.type),
    `<p>${esc(fileName(doc))}.pdf · ${pages.length} page${pages.length > 1 ? 's' : ''} · US Letter</p>${notes.length ? '<p class="callout help">' + esc(notes.join(' ')) + '</p>' : ''}
 <p class="lead">${alt ? 'Choose Save as PDF in the print dialog. Check the preview for font support.' : 'Your PDF includes clickable links and selectable text.'}</p>
 ${btn(alt ? 'print' : 'pdf', alt ? 'Print / Save as PDF' : 'Download PDF', 'btn solid big', 'download')}
 <div class="row">${btn('goto:7', 'Review details', 'textlink', 'edit')}${alt ? '' : btn('print', 'Print', 'textlink')}</div>`,
  );
}

// ---------------------------------------------------------------------------
// Photos and file inputs
// ---------------------------------------------------------------------------

// Center-crops an image to a 384x384 JPEG on a white background. pdf.js
// embeds the result as-is, so photos are always JPEG at this size.
function normalizeImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = c.height = 384;
      const g = c.getContext('2d'),
        s = Math.min(img.width, img.height);
      g.fillStyle = 'white';
      g.fillRect(0, 0, 384, 384);
      g.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 384, 384);
      resolve(c.toDataURL('image/jpeg', 0.88));
    };
    img.onerror = () => reject(Error('Cannot read this image.'));
    img.src = src;
  });
}
function fileData(file) {
  return new Promise((res, rej) => {
    const reader = new FileReader();
    reader.onload = () => res(reader.result);
    reader.onerror = rej;
    reader.readAsDataURL(file);
  });
}

// Handles the hidden photo and backup-import file inputs.
document.addEventListener('change', async e => {
  const t = e.target,
    file = t.files?.[0];
  if (!file) return;
  t.value = ''; // so picking the same file again still fires change
  try {
    if (t.id === 'photo') {
      // Remember which draft asked for the photo, in case the user switches
      // drafts while the image is still being processed.
      const here = doc;
      if (file.size > 12000000 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
        throw Error('Choose a PNG, JPG or WebP under 12 MB.');
      const img = await normalizeImage(await fileData(file));
      if (here === doc) {
        doc.photo = img;
        changed();
        renderForm(true);
      }
    } else if (t.id === 'import') {
      closeModal();
      if (file.size > 1500000) throw Error('Choose a Folio JSON file under 1.5 MB.');
      // restore() validates the backup. A fresh id means an import never
      // overwrites an existing draft.
      const data = restore(JSON.parse(await file.text()));
      data.id = id();
      if (data.photo) data.photo = await normalizeImage(data.photo);
      newDoc(data);
      toast('Backup imported as a new document.');
    }
  } catch (ex) {
    toast(ex.message || 'Unable to read the file.');
  }
});

// ---------------------------------------------------------------------------
// Event handling
// ---------------------------------------------------------------------------

// Every form control writes straight into the draft through its data-field
// path. Checkboxes can show or hide parts of the form, so they re-render it.
document.addEventListener('input', e => {
  const t = e.target,
    path = t.dataset.field;
  if (!path || !doc) return;
  const parts = path.split('.'),
    last = parts.pop(),
    parent = parts.length ? get(parts.join('.')) : doc;
  parent[last] = t.type === 'checkbox' ? t.checked : t.value;
  changed();
  if (t.type === 'checkbox') renderForm(true);
  else renderPaper();
});
// Swaps two items in place. Out-of-range indexes are ignored.
function reverseOrder(arr, a, b) {
  if (a >= 0 && b >= 0 && a < arr.length && b < arr.length) [arr[a], arr[b]] = [arr[b], arr[a]];
}
// One delegated click handler for the whole app. data-act is "action:arg..."
// and the arguments are split into b, c and h.
document.addEventListener('click', e => {
  const button = e.target.closest('[data-act]');
  if (!button || !ready) return;
  const [a, b, c, h] = button.dataset.act.split(':');
  const find = () => drafts.find(d => d.id === b);
  switch (a) {
    case 'home':
      home();
      break;
    case 'close':
      closeModal();
      break;
    case 'drafts':
      listDrafts();
      break;
    case 'kind':
      kind = b;
      home();
      break;
    case 'theme':
      if (doc) {
        doc.theme = b;
        changed();
        renderForm(true);
      } else {
        theme = b;
        home();
      }
      break;
    case 'type':
      doc.type = b;
      changed();
      renderForm(true);
      break;
    case 'sample':
      newDoc(sample(kind, theme));
      toast('Fictional example. Replace the details before use.');
      break;
    case 'new':
      newDoc(blank(kind, theme));
      break;
    case 'import':
      $('import').click();
      break;
    case 'photo':
      $('photo').click();
      break;
    case 'clearphoto':
      doc.photo = '';
      changed();
      renderForm(true);
      break;
    case 'open':
      flush();
      doc = find();
      goto(0);
      break;
    case 'duplicate': {
      const d = restore(find());
      d.id = id();
      d.label = titleOf(d).slice(0, 85) + ' · Copy';
      newDoc(d);
      toast('New copy created. The original is unchanged.');
      break;
    }
    case 'delete':
      showModal(
        'Delete draft?',
        `<p>Remove “${esc(titleOf(find()))}” from your drafts?</p><br><div class="row">${btn('drafts', 'Cancel')}${btn('erase:' + b, 'Delete draft', 'btn danger', 'trash')}</div>`,
      );
      break;
    case 'erase': {
      const d = find();
      drafts = drafts.filter(v => v.id !== b);
      if (doc?.id === b) {
        doc = null;
        home();
      }
      commit(d, true);
      listDrafts();
      break;
    }
    case 'backup':
      saveBlob(
        new Blob([JSON.stringify(find(), null, 2)], { type: 'application/json' }),
        fileName(find()) + '.json',
      );
      break;
    case 'goto':
      goto(+b);
      break;
    case 'jump':
      // Core sections have their own step; the rest live under step 6.
      goto(core.includes(b) ? stepIds.indexOf(b) : 6, b);
      break;
    case 'sections':
      showModal(
        'All sections',
        stepIds
          .map(
            (k, i) =>
              `<div class="listline">${btn('goto:' + i, i + 1 + '. &nbsp;' + names[k], '')}${i === step ? ico('check') : ico('right')}</div>`,
          )
          .join(''),
      );
      break;
    case 'add': {
      if (doc[b].length >= 60) {
        toast('Up to 60 entries per section.');
        break;
      }
      doc[b].push(empty());
      changed();
      renderForm(true);
      const row = $('row-' + b + '-' + (doc[b].length - 1));
      row.scrollIntoView({ block: 'nearest' });
      row.querySelector('input')?.focus();
      break;
    }
    case 'url':
      if (get(b).length >= (b === 'social' ? 60 : 12)) toast('This link list is full.');
      else {
        get(b).push({ title: '', url: '' });
        changed();
        renderForm(true);
        document
          .querySelector('[data-field="' + b + '.' + (get(b).length - 1) + '.title"]')
          ?.focus();
      }
      break;
    case 'cut':
      get(b).splice(+c, 1);
      changed();
      renderForm(true);
      break;
    case 'remove':
      // Only ask for confirmation when the entry has something in it.
      if (fields[b].some(([f]) => clean(doc[b][c][f])) || doc[b][c].urls.length)
        showModal(
          'Remove ' + single[b] + '?',
          `<p>This will remove the entry from your draft.</p><br><div class="row">${btn('close', 'Cancel')}${btn('drop:' + b + ':' + c, 'Remove', 'btn danger')}</div>`,
        );
      else {
        doc[b].splice(+c, 1);
        changed();
        renderForm(true);
      }
      break;
    case 'drop':
      closeModal();
      doc[b].splice(+c, 1);
      changed();
      renderForm(true);
      break;
    case 'move':
      reverseOrder(get(b), +c, +c + +h);
      changed();
      renderForm(true);
      break;
    case 'order': {
      // Hidden empty sections stay in doc.order, so swap with the next
      // visible neighbour rather than the adjacent array item.
      const visible = doc.order.filter(k => rowsFor(doc, k).length);
      reverseOrder(
        doc.order,
        doc.order.indexOf(b),
        doc.order.indexOf(visible[visible.indexOf(b) + +c]),
      );
      changed();
      renderForm(true);
      break;
    }
    case 'preview':
      document.body.classList.add('showpaper');
      fit();
      break;
    case 'edit':
      document.body.classList.remove('showpaper');
      break;
    case 'in':
    case 'out':
      zoom = Math.min(
        1.65,
        Math.max(0.28, (zoom || parseInt($('zoom').textContent) / 100) + (a === 'in' ? 0.1 : -0.1)),
      );
      fit();
      break;
    case 'fit':
      zoom = 0;
      fit();
      break;
    case 'export':
      exportDialog();
      break;
    case 'pdf':
    case 'print':
      downloadPdf(a === 'print');
      break;
  }
});

// Printing uses a hidden copy of the pages (see the print styles in style.css),
// so Ctrl+P works too, not just the Print button.
window.addEventListener('beforeprint', () => {
  if (doc && pages.length <= 2) $('printout').innerHTML = pages.map(p => svgPage(p, doc)).join('');
  else $('printout').textContent = 'Open a draft with two pages or fewer to print.';
});
window.addEventListener('afterprint', () => $('printout').replaceChildren());

readDrafts();
