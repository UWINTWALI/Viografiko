// Layout and PDF tests. Node 20+ only. Run `python build.py` first: the tests
// use the code embedded in Folio.html, which is exactly what users get.
//
// Set FOLIO_SAMPLES=<folder> to also write the test documents out as PDFs.
const fs = require('node:fs'),
  assert = require('node:assert/strict'),
  vm = require('node:vm');
const src = fs
  .readFileSync(__dirname + '/Folio.html', 'utf8')
  .split('<script>')[1]
  .split('</script>')[0];

// Load everything before app.js (data, layout and PDF code). app.js needs a
// real DOM, so it's cut off at its header comment.
const appStart = src.indexOf('// Editor UI:');
assert.ok(appStart > 0, 'app.js header comment not found in Folio.html');
const context = vm.createContext({
  crypto: globalThis.crypto,
  URL,
  TextEncoder,
  atob,
  Blob,
  console,
});
vm.runInContext(
  src.slice(0, appStart) +
    '\nthis.api={blank,restore,sample,layout,createPdf,unsupported,web,entryLinks};',
  context,
);
const { blank, restore, sample, layout, createPdf, unsupported, web } = context.api;
const words = p =>
  p
    .flat()
    .map(o => o.text)
    .filter(Boolean)
    .join(' ');

async function main() {
  // The sample fits the page limits in every format and layout, and nothing
  // is drawn outside the margins.
  for (const type of ['resume', 'cv'])
    for (const theme of ['classic', 'campus']) {
      const d = sample(type, theme),
        p = layout(d);
      console.log(
        type,
        theme,
        p.length,
        'page(s)',
        p.map(pg => pg.at(-1).y),
        unsupported(p),
      );
      assert.ok(p.length <= 2);
      if (type === 'resume') assert.equal(p.length, 1);
      assert.equal(unsupported(p).length, 0);
      assert.ok(words(p).indexOf('ABOUT ME') < words(p).indexOf('PROJECTS'));
      if (process.env.FOLIO_SAMPLES)
        fs.writeFileSync(
          process.env.FOLIO_SAMPLES + '/' + type + theme + '.pdf',
          Buffer.from(await createPdf(p).arrayBuffer()),
        );
      for (const page of p)
        for (const r of page)
          assert.ok(r.x >= 20 && r.x + r.w <= 592 && r.y < 770, 'overflow ' + JSON.stringify(r));
    }

  // Certificate links sit on the same row as the date.
  const cert = blank();
  cert.certifications = [
    {
      title: 'Data Scientist',
      sub: 'Blossom Academy',
      date: 'Feb 2026',
      urls: [{ title: 'View certificate', url: 'https://example.org/cert' }],
    },
  ];
  const certPage = layout(cert).flat(),
    certDate = certPage.find(r => r.text === 'Feb 2026'),
    certLink = certPage.find(r => r.text === 'View certificate');
  assert.ok(certDate && certLink);
  assert.equal(certDate.y, certLink.y);
  assert.equal(certLink.href, 'https://example.org/cert');

  // Blank entries in every section must not change the output at all.
  const d = blank();
  d.name = 'Éric M. Müller';
  d.target = 'Data Analyst';
  const noOpt = JSON.stringify(layout(d));
  for (const k of [...d.order, 'social', 'references'])
    d[k] = [{ title: '   ', urls: [{ title: '', url: '' }] }];
  assert.equal(JSON.stringify(layout(d)), noOpt);

  // Every combination of GitHub and demo links on a project.
  d.projects = [{ title: 'Mapping', sub: 'React', points: 'Drew a map.', urls: [] }];
  for (const git of [false, true])
    for (const live of [false, true]) {
      d.projects[0].github = git ? 'https://github.com/example/map' : '';
      d.projects[0].demo = live ? 'https://example.org/demo' : '';
      const pdf = layout(restore(d)),
        s = words(pdf);
      assert.equal(s.includes('GitHub'), git);
      assert.equal(s.includes('Live Demo'), live);
      assert.equal(pdf.flat().filter(o => o.href).length, Number(git) + Number(live));
      assert.ok(!pdf.flat().some(o => o.text === '|' && !(git && live)));
    }

  // Hidden entries, references only on request, and the photo slot.
  d.volunteering[0].title = 'Mentor';
  assert.ok(words(layout(d)).includes('VOLUNTEERING'));
  d.volunteering[0].hidden = true;
  assert.ok(!words(layout(d)).includes('VOLUNTEERING'));
  d.references = [{ title: 'Professor' }];
  assert.ok(!words(layout(d)).includes('Professor'));
  d.refs = true;
  assert.ok(words(layout(d)).includes('Professor'));
  d.photo = 'test';
  assert.equal(layout(d)[0][0].kind, 'photo');
  d.photo = '';
  assert.equal(layout(d)[0][0].kind, 'text');

  // URL validation.
  assert.equal(web('javascript:alert(0)'), '');
  assert.equal(web('https://example.org/a?b=2'), 'https://example.org/a?b=2');
  assert.equal(web('github.com/user/abc'), 'https://github.com/user/abc');

  // Long content flows onto a second page, and past the limit without
  // losing any lines (the app then blocks export).
  d.projects[0].points = Array.from({ length: 72 }, (_, i) => 'Task ' + i).join('\n');
  let pp = layout(d);
  assert.equal(pp.length, 2);
  assert.ok(words(pp).includes('Task 71'));
  if (process.env.FOLIO_SAMPLES)
    fs.writeFileSync(
      process.env.FOLIO_SAMPLES + '/two.pdf',
      Buffer.from(await createPdf(pp).arrayBuffer()),
    );
  d.projects[0].points = 'Testing a longer entry.\n'.repeat(146);
  pp = layout(d);
  assert.ok(pp.length > 2);
  assert.equal(pp.flat().filter(o => o.text === 'Testing a longer entry.').length, 146);
  console.log(
    'Optional sections, references, four link combinations, photo and pagination passed.',
  );
}
main().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
