// Document schema, labels, sample data and validation helpers.
// The editor, the backup reader and the layout engine all read from here.

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------

// Core sections get their own editor step; the others live under "More sections".
const core = ['projects', 'experience', 'education', 'skills'];
const more = [
  'volunteering',
  'certifications',
  'achievements',
  'publications',
  'links',
  'languages',
  'custom',
];
const order = [...core, ...more]; // default section order in the document
const names = {
  contact: 'Contact details',
  about: 'About Me',
  projects: 'Projects',
  experience: 'Professional Experience',
  education: 'Education',
  skills: 'Technical Skills',
  volunteering: 'Volunteering',
  certifications: 'Certifications',
  achievements: 'Achievements',
  publications: 'Publications',
  links: 'Selected Work',
  languages: 'Languages',
  custom: 'Additional Information',
  references: 'References',
  extra: 'More sections',
  review: 'Review & export',
};
// Singular noun for one entry, used in "Add project", "Remove position" etc.
const single = {
  projects: 'project',
  experience: 'position',
  education: 'qualification',
  skills: 'skill group',
  volunteering: 'volunteer role',
  certifications: 'certificate',
  achievements: 'achievement',
  publications: 'publication',
  links: 'link',
  languages: 'language',
  custom: 'entry',
  references: 'reference',
  social: 'contact link',
};
// The editor's steps in order: 0 contact ... 6 extra, 7 review.
const stepIds = ['contact', 'about', ...core, 'extra', 'review'];
// Guidance shown under each step heading.
const tips = {
  contact:
    'Start with your name and the role you’re targeting. Only the fields you fill in will appear.',
  about:
    'Write one sentence per field. Lead with your professional identity and keep student status in Education.',
  projects:
    'Describe what you built, the tools you used and who benefited. Add links to code, a demo or a report.',
  experience:
    'Start with a specific action. What changed for your team or customers? Include numbers only when you can verify them.',
  education:
    'List the most relevant qualification first. Include your expected graduation date if you’re still enrolled.',
  skills: 'Group related tools and skills. Choose those you can demonstrate for the role.',
  extra: 'Open a section to add it. Empty entries disappear automatically.',
  review:
    'Put your strongest evidence first. Use the arrows to reorder sections or hide an entry without losing it.',
};
// The About Me step is one sentence per prompt: [label, placeholder].
const aboutFields = [
  ['Professional identity & target role', 'I’m a data analyst seeking a role in insurance.'],
  ['Evidence of your experience', 'I’ve spent two years validating claims data with SQL.'],
  ['Current focus', 'I currently focus on finding errors in claims records.'],
  ['Motivation & impact', 'I want to help insurers make fairer pricing decisions.'],
  [
    'Additional evidence or goal (optional)',
    'Add a specific result or reason for seeking this role.',
  ],
];

// ---------------------------------------------------------------------------
// Field definitions
// ---------------------------------------------------------------------------

// Each field is [key, label, placeholder, inputType?]. 'area' means a
// multi-line textarea. These shared fields are reused by several sections.
const period = ['date', 'Dates', 'Jun 2024 – Present'];
const place = ['place', 'Location', 'Kigali, Rwanda'];
const proof = [
  'points',
  'Contributions and results · one per line',
  'Start each line with an action and explain its effect.',
  'area',
];
const role = [
  ['title', 'Role', 'Data Analyst'],
  ['sub', 'Organization', 'Organization name'],
  period,
  place,
  proof,
];
// Fields per section. 'social' holds the contact links shown in the header.
const fields = {
  projects: [
    ['title', 'Project name', 'Delivery dashboard'],
    ['sub', 'Tools or role', 'Python, SQL, Tableau'],
    period,
    proof,
    ['github', 'GitHub', 'https://github.com/user/repo'],
    ['demo', 'Live demo', 'https://example.com/demo'],
  ],
  experience: role,
  volunteering: [['title', 'Volunteer role', 'Community mentor'], ...role.slice(1)],
  education: [
    ['title', 'Institution', 'University name'],
    ['sub', 'Degree or qualification', 'BSc in Computer Science'],
    period,
    place,
    ['points', 'Highlights · one per line', 'Honors, research or relevant coursework', 'area'],
  ],
  skills: [
    ['title', 'Category', 'Programming languages'],
    ['sub', 'Skills', 'Python, JavaScript, SQL'],
  ],
  certifications: [
    ['title', 'Certificate', 'Certificate name'],
    ['sub', 'Issuer', 'Issuing organization'],
    ['date', 'Date issued', 'Dec 2025'],
  ],
  achievements: [
    ['title', 'Achievement', 'Award, milestone or impact'],
    ['sub', 'Details', 'What made it significant?'],
    ['date', 'Date', '2025'],
  ],
  publications: [
    ['title', 'Title', 'Paper or article'],
    ['sub', 'Publisher or journal', 'Journal name'],
    ['date', 'Date published', 'Apr 2025'],
  ],
  languages: [
    ['title', 'Language', 'Kinyarwanda'],
    ['sub', 'Proficiency', 'Native'],
  ],
  links: [
    ['title', 'Label', 'Design portfolio'],
    ['url', 'Web address', 'https://example.com'],
    ['sub', 'Description', 'What will the reader find?'],
  ],
  social: [
    ['title', 'Label', 'GitHub'],
    ['url', 'Web address', 'https://github.com/username'],
  ],
  custom: [
    ['title', 'Title', 'Leadership role'],
    ['sub', 'Context', 'Organization'],
    period,
    proof,
  ],
  references: [
    ['title', 'Full name', 'Referee name'],
    ['sub', 'Role and organization', 'Manager, Organization'],
    ['place', 'Contact information', 'Email or phone'],
  ],
};
// Sections whose entries can carry extra labeled links.
const supportsLinks = k => !['skills', 'languages', 'links', 'social', 'references'].includes(k);

// ---------------------------------------------------------------------------
// String and URL helpers
// ---------------------------------------------------------------------------

const str = v => (typeof v === 'string' ? v : '');
// Collapses whitespace and control characters into single spaces.
const clean = v =>
  str(v)
    .normalize('NFC')
    .replace(/[\x00-\x20\u007f]+/g, ' ')
    .trim();
const escapeHtml = v =>
  String(v ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
// Returns a normalized http(s) URL, or '' if the value isn't a usable public
// link. Bare domains get https:// added; other schemes (javascript:, mailto:)
// and URLs with credentials are rejected.
function web(v) {
  const s = clean(v);
  if (!s || /\s/.test(s) || (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^https?:\/\//i.test(s))) return '';
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s);
    return u.hostname.includes('.') &&
      !u.username &&
      !u.password &&
      ['https:', 'http:'].includes(u.protocol)
      ? u.href
      : '';
  } catch {
    return '';
  }
}
// "https://www.example.com/me/" -> "example.com/me", for links without a label.
const shortURL = v =>
  clean(v)
    .replace(/^https?:\/\/(www\.)?/i, '')
    .replace(/\/$/, '');

// ---------------------------------------------------------------------------
// Drafts
// ---------------------------------------------------------------------------

// Draft ids look like "123-456-789". server.py only accepts this shape.
const id = () => [...crypto.getRandomValues(new Uint32Array(3))].join('-');
const empty = () => ({ hidden: false, urls: [] });

function blank(type = 'resume', theme = 'classic') {
  const d = {
    id: id(),
    type,
    theme,
    label: '',
    name: '',
    phone: '',
    phone2: '',
    email: '',
    city: '',
    target: '',
    notes: '',
    photo: '',
    about: ['', '', '', '', ''],
    compact: false,
    refs: false,
    customTitle: '',
    order: [...order],
    updated: Date.now(),
  };
  for (const k of Object.keys(fields)) d[k] = [];
  return d;
}

// Rebuilds a draft from untrusted JSON (backups, server data, localStorage).
// Only known keys are copied, strings are length-limited and the photo must
// be a JPEG data URL, so a bad file can't inject anything unexpected.
function restore(o) {
  if (!o || !['resume', 'cv'].includes(o.type) || !Array.isArray(o.about))
    throw Error('Unknown draft format.');
  const d = blank(o.type, o.theme === 'campus' ? 'campus' : 'classic');
  for (const k of [
    'label',
    'name',
    'phone',
    'phone2',
    'city',
    'email',
    'target',
    'notes',
    'customTitle',
  ])
    d[k] = str(o[k]).slice(0, 3000);
  if (/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(o.photo) && o.photo.length < 650000)
    d.photo = o.photo;
  d.about = d.about.map((_, i) => str(o.about[i]).slice(0, 600));
  // Keep the saved order, drop unknown sections, append any that are missing.
  d.order = [
    ...new Set([
      ...(Array.isArray(o.order) ? o.order.filter(k => order.includes(k)) : []),
      ...order,
    ]),
  ];
  d.compact = o.compact === true;
  d.refs = o.refs === true;
  if (/^\d+-\d+-\d+$/.test(o.id)) d.id = o.id;
  if (Number.isFinite(o.updated)) d.updated = o.updated;
  for (const k of Object.keys(fields)) {
    if (!Array.isArray(o[k])) continue;
    d[k] = o[k].slice(0, 60).map(row => {
      const r = empty();
      r.hidden = row.hidden === true;
      for (const [f] of fields[k]) r[f] = str(row[f]).slice(0, 3500);
      if (supportsLinks(k) && Array.isArray(row.urls))
        r.urls = row.urls
          .slice(0, 12)
          .map(l => ({ title: str(l.title).slice(0, 300), url: str(l.url).slice(0, 1024) }));
      return r;
    });
  }
  return d;
}

// The fictional example behind "Edit example" and the home screen preview.
function sample(type, theme) {
  const d = blank(type, theme);
  Object.assign(d, {
    name: 'Amara Kamanzi',
    target: 'Data Analyst',
    email: 'amara@example.com',
    city: 'Kigali, Rwanda',
    phone: '+250 700 000 000',
    label: 'Sample · Data Analyst',
    social: [
      { title: 'Portfolio', url: 'https://example.com/portfolio' },
      { title: 'GitHub', url: 'https://example.com/code' },
    ],
    about: [
      'I’m a data analyst with three years of experience in retail operations.',
      'I built a sales reporting tool that replaced six weekly spreadsheets with one dashboard.',
      'I currently focus on spotting stock shortages before they affect customers.',
      'I want to help retail teams decide what to order and when to restock.',
      '',
    ],
    projects: [
      {
        title: 'Stock Availability Dashboard',
        sub: 'SQL, Power BI',
        date: 'Mar – May 2026',
        points:
          'Combined sales and inventory records from 12 stores to flag products at risk of selling out.\nBuilt a weekly view that helped buyers prioritize replenishment by store.',
        github: 'https://github.com/example/stock-dashboard',
        demo: 'https://example.com/dashboard',
      },
      {
        title: 'Delivery Time Analysis',
        sub: 'Python, pandas',
        date: 'Nov 2025',
        points:
          'Analyzed 8,400 deliveries to identify routes with frequent delays.\nPresented three scheduling changes to the dispatch team.',
      },
    ],
    experience: [
      {
        title: 'Data Analyst',
        sub: 'Hillside Retail',
        place: 'Kigali, Rwanda',
        date: 'Jan 2025 – Present',
        points:
          'Automated weekly sales reports, reducing preparation time from four hours to 30 minutes.\nWorked with store managers to track returns and spot recurring product issues.',
      },
      {
        title: 'Junior Reporting Analyst',
        sub: 'Summit Distribution',
        place: 'Kigali, Rwanda',
        date: 'Sep 2023 – Dec 2024',
        points:
          'Reconciled monthly order records and investigated discrepancies with the finance team.\nCreated a shared data dictionary so analysts used consistent definitions across reports.',
      },
    ],
    education: [
      {
        title: 'Valley University',
        sub: 'Bachelor of Science in Statistics',
        date: '2019 – 2023',
        place: 'Kigali, Rwanda',
      },
    ],
    skills: [
      { title: 'Analysis', sub: 'SQL, Python, pandas, Excel' },
      { title: 'Visualization', sub: 'Power BI, Tableau, Matplotlib' },
    ],
    volunteering: [
      {
        title: 'Data mentor',
        sub: 'Community Data Club',
        date: '2024 – Present',
        points: 'Guide 15 new analysts through monthly workshops using public datasets.',
      },
    ],
    certifications: [{ title: 'Data Visualization', sub: 'Valley University', date: '2024' }],
  });
  if (type === 'cv') {
    d.achievements = [{ title: 'Teaching award', sub: 'Community Data Club', date: '2025' }];
    d.languages = [
      { title: 'English', sub: 'Fluent' },
      { title: 'Kinyarwanda', sub: 'Native' },
    ];
  }
  return restore(d);
}

// ---------------------------------------------------------------------------
// Queries used by the editor and the layout
// ---------------------------------------------------------------------------

// Entries of section k that will actually print: not hidden and not empty.
// Link-only sections need a valid URL to count.
const rowsFor = (d, k) =>
  k === 'references' && !d.refs
    ? []
    : d[k].filter(
        r =>
          !r.hidden &&
          (k === 'links' || k === 'social'
            ? web(r.url)
            : fields[k].some(([f]) => clean(r[f])) || r.urls?.some(l => web(l.url))),
      );
// About Me prompts as sentences, adding a full stop where one is missing.
function sentences(d) {
  return d.about
    .map(clean)
    .filter(Boolean)
    .map(v => (/[.!?…]["’”)]?$/.test(v) ? v : v + '.'));
}
// All links on an entry: the GitHub and demo fields first, then extra links.
function entryLinks(r) {
  return [
    ...(clean(r.github) ? [{ title: 'GitHub', url: r.github }] : []),
    ...(clean(r.demo) ? [{ title: 'Live Demo', url: r.demo }] : []),
    ...(r.urls || []),
  ];
}
// Counts links that have text but no valid URL. They are left out of the
// document, so Review warns about them.
function badLinks(d) {
  let n = 0;
  for (const k of Object.keys(fields)) {
    if (k === 'references' && !d.refs) continue;
    for (const r of d[k].filter(x => !x.hidden))
      for (const l of ['links', 'social'].includes(k) ? [r] : entryLinks(r))
        if ((clean(l.title) || clean(l.url)) && !web(l.url)) n++;
  }
  return n;
}
