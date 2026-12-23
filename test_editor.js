// Editor tests: drives the app's event handlers through a minimal fake DOM.
// Node 20+. Covers state changes and preview content, not visual rendering.
// Run `python build.py` first, since this loads the code from Folio.html.
const vm = require('node:vm'),
  fs = require('node:fs'),
  assert = require('node:assert/strict');
const src = fs
  .readFileSync(__dirname + '/Folio.html', 'utf8')
  .split('<script>')[1]
  .split('</script>')[0];
const noop = () => {},
  nodes = {},
  handlers = {},
  storage = {};

// Every element is a plain object, created on first lookup by id.
function el(id) {
  if (!nodes[id])
    nodes[id] = {
      id,
      style: {},
      dataset: {},
      innerHTML: '',
      textContent: '',
      classList: { add: noop, remove: noop },
      open: false,
      showModal() {
        this.open = true;
      },
      close() {
        this.open = false;
      },
      querySelector: () => el('svg'),
      focus: noop,
      scrollIntoView: noop,
      append: noop,
      click: noop,
      remove: noop,
      clientHeight: 820,
      clientWidth: 960,
      children: [],
      replaceChildren: noop,
    };
  return nodes[id];
}
const document = {
  body: el('body'),
  fonts: { add: noop },
  getElementById: el,
  createElement: el,
  querySelectorAll: () => [],
  querySelector: () => null,
  addEventListener: (name, f) => (handlers[name] = f),
};
const ctx = vm.createContext({
  crypto: globalThis.crypto,
  URL,
  TextEncoder,
  atob,
  Blob,
  console,
  document,
  window: { addEventListener: noop },
  getComputedStyle: () => ({ paddingLeft: '25px' }),
  location: { protocol: 'file:' },
  localStorage: { getItem: k => storage[k], setItem: (k, v) => (storage[k] = v) },
  FontFace: class {
    load() {}
  },
  ResizeObserver: class {
    observe() {}
  },
  setTimeout: noop,
  clearTimeout: noop,
});
// location is file:, so the app uses the fake localStorage above.
vm.runInContext(src, ctx);

// Helpers: read app state, click a data-act button, type into a field.
const get = s => vm.runInContext(s, ctx);
const click = act => handlers.click({ target: { closest: () => ({ dataset: { act } }) } });
const fill = (field, value) =>
  handlers.input({ target: { dataset: { field }, type: 'text', value } });
const preview = () => el('papers').innerHTML;

// Walk through every step of a new CV, then export, copy and reopen it.
assert.ok(el('form').innerHTML.includes('What are you creating?'));
click('kind:cv');
click('theme:campus');
click('new');
assert.equal(get('doc.type'), 'cv');
assert.equal(get('doc.theme'), 'campus');
fill('name', 'Elise & <friends>');
fill('target', 'Research Analyst');
assert.ok(preview().includes('ELISE &amp; &lt;FRIENDS&gt;'));
click('goto:1');
for (let i = 0; i < 4; i++) fill('about.' + i, 'Test ' + i);
assert.ok(preview().includes('Test 0. Test 1. Test 2. Test 3.'));
click('goto:2');
fill('projects.0.title', 'Portfolio');
fill('projects.0.demo', 'https://example.org');
assert.ok(preview().includes('Live Demo') && !preview().includes('GitHub'));
click('add:projects');
fill('projects.1.title', 'Prototype');
click('move:projects:1:-1');
assert.equal(get('doc.projects[0].title'), 'Prototype');
click('goto:3');
fill('experience.0.title', 'Research Analyst');
click('goto:4');
click('goto:5');
click('goto:6');
click('add:volunteering');
assert.ok(!preview().includes('VOLUNTEERING'));
fill('volunteering.0.title', 'Tutor');
assert.ok(preview().includes('VOLUNTEERING'));
click('url:volunteering.0.urls');
fill('volunteering.0.urls.0.title', 'Materials');
fill('volunteering.0.urls.0.url', 'https://example.org/tools');
assert.ok(preview().includes('Materials'));
click('goto:7');
click('order:experience:-1');
assert.ok(preview().indexOf('PROFESSIONAL EXPERIENCE') < preview().indexOf('PROJECTS'));
click('export');
assert.ok(el('dialogInside').innerHTML.includes('Download PDF'));
click('pdf');
click('drafts');
const original = get('doc.id');
click('duplicate:' + original);
fill('name', 'New Name');
assert.equal(get('drafts.length'), 2);
click('open:' + original);
assert.ok(get('doc.name').includes('Elise'));
click('home');
click('sample');
assert.ok(preview().includes('AMARA'));
console.log('Editor events and draft copying passed.');
