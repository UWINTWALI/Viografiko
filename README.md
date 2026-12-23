# Folio

A résumé and CV builder that runs in the browser. You fill in a guided form,
see a live preview, and export a US Letter PDF with selectable text and
clickable links.

- Two formats (Résumé and CV) and two layouts (Classic and Campus)
- PDFs are generated locally in the browser, with embedded fonts
- Drafts are saved in the browser, or on a server if you run the backend
- No accounts, API keys, tracking scripts or external services

The example document is fictional.

## Quick start

**Browser only.** Open `Folio.html` in a modern browser. Drafts are saved in
that browser's local storage.

**With the local server.** Requires Python 3.10 or newer. Drafts are saved in
`data/folio.sqlite3`.

```sh
python server.py        # Windows: py -3 server.py, or double-click Start-Windows.bat
```

Then open http://127.0.0.1:8000. Set the `PORT` environment variable to use a
different port. The development server only listens on your own machine.

## Using Folio

1. Choose **Résumé** or **CV** and a layout. **Edit example** opens a complete
   sample; **Create** starts a blank draft.
2. Add your contact details, target role and profile links. A photo is
   optional and is center-cropped to a square.
3. Write About Me as four or five sentences, one per prompt: your role, the
   evidence, your current focus and the value you want to deliver.
4. Add projects, experience, education and skills, with one bullet per line.
   Projects can link to GitHub, a live demo, or any other page.
5. **More sections** adds volunteering, certifications, achievements,
   publications, selected work, languages, a custom section and references.
6. In **Review & export**, change the layout, use compact spacing, reorder
   sections, then export the PDF.

A résumé should fit on one page, and both formats are limited to two. Export
is blocked until the document fits. If the text uses characters outside the
embedded fonts, Folio uses the browser's print dialog instead: choose Letter,
100% scale, no margins and no headers or footers.

Use **My drafts** to keep a master copy and make tailored copies for each
application.

## Privacy and storage

- **Browser mode** keeps drafts in the browser's local storage only.
- **Server mode** stores drafts, including photos and private notes, in
  SQLite on the server. PDFs are still generated in the browser.
- Server drafts are tied to a browser cookie that lasts up to a year. There is
  no password or login, so anyone using the same browser profile can open
  them. Clearing cookies or switching browser loses access to them.
- **Back up** a draft from My drafts to get a JSON file, and restore it with
  **Import backup**. The JSON contains everything, including hidden entries,
  notes and the photo, so keep it private and share only the PDF.
- Limits: 40 drafts per browser on the server, 1.5 MB per draft. If two tabs
  edit the same draft, the older one is told to reload instead of overwriting.

## Deploying

### Static hosting (browser mode)

`Folio.html` works on its own as `index.html` on any static host. With no
backend at `/api/drafts`, the app automatically uses browser storage.

`deploy.py` rebuilds the app, runs the tests, copies the page to `site/` and
publishes it to Netlify:

```sh
npx netlify-cli login     # once
python deploy.py          # build, test and deploy to production
python deploy.py --preview    # deploy to a draft URL instead
python deploy.py --no-deploy  # build, test and copy only
```

On Windows you can double-click `Deploy-Windows.bat` instead.

### Docker (server mode)

The container runs the app with Waitress and stores drafts in a volume.

```sh
docker build -t folio .
docker run --rm -p 127.0.0.1:8000:8000 -v folio-data:/data folio
```

To deploy it, put the container behind HTTPS, serve it from the root of its
own hostname, and configure:

| Setting           | Value                                                    |
| ----------------- | -------------------------------------------------------- |
| `FOLIO_ORIGIN`    | Exact public origin, e.g. `https://resume.example.com`   |
| `PORT`            | `8000`, or the port your host assigns                    |
| `FOLIO_DB`        | `/data/folio.sqlite3`                                    |
| Persistent volume | Mounted at `/data`, writable by UID 10001                |
| Health check      | `GET /health`                                            |

Run a single instance per database. The server has no authentication, rate
limiting or automatic cleanup, and anyone with access to the database can read
the drafts. Before opening it to the public, add authentication, abuse
controls, a retention policy and backups, or put it behind an access gateway.

## Development

### Project layout

| File                       | Purpose                                              |
| -------------------------- | ---------------------------------------------------- |
| `shell.html`, `style.css`  | Page template, responsive layout and print styles    |
| `data.js`                  | Sections, fields, labels, sample data, validation    |
| `app.js`                   | Editor UI, navigation, draft storage, SVG preview    |
| `layout.js`                | Font metrics, text wrapping and pagination           |
| `pdf.js`                   | PDF writer: fonts, Unicode text, images and links    |
| `server.py`                | WSGI app: routes, browser sessions, SQLite storage   |
| `build.py`                 | Bundles everything into `Folio.html`                 |
| `deploy.py`                | Build, test and deploy to Netlify                    |
| `assets/`                  | Embedded fonts and their licenses                    |
| `examples/`                | Sample PDFs of the fictional résumé in each layout   |

`Folio.html` is generated. Edit the source files and rebuild it.

### Build and test

Rebuilding needs FontTools. Running the app does not. The JavaScript tests need
Node 20 or newer.

```sh
python -m pip install "fonttools>=4.50,<5"
python build.py
python -m unittest test_server
node test_layout.js
node test_editor.js
```

Restart the server after changing Python code.

There is also an optional end-to-end test in a real browser:

```sh
python -m pip install playwright
python -m playwright install chromium
python test_browser.py
```

## Licenses

The fonts in `assets/`, DM Sans and Liberation Serif, are both licensed under
the SIL Open Font License 1.1. Their license texts are in `assets/` and are
also embedded in `Folio.html`.
