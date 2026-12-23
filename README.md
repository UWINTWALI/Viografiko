# Folio

A résumé and CV editor with a JavaScript frontend, a Python backend and a SQLite draft store. The browser generates PDFs locally. The included example is fictional. No API keys, external fonts, tracking scripts or AI services are needed.

## Run on Windows

1. Extract the whole ZIP. Open the Folio folder.
2. For the complete app, install Python 3.10 or newer if necessary. Double-click **Start-Windows.bat** or open PowerShell in that folder and run the command below.
3. Open [http://127.0.0.1:8000](http://127.0.0.1:8000). Keep the terminal open. Press Ctrl+C to stop the server.

```powershell
py -3 server.py
```

On macOS or Linux, run `python3 server.py` from this folder. If port 8000 is busy, use `$env:PORT = "8080"` in PowerShell before starting and visit port 8080. The local server only listens on your own machine.

For a quick offline version, open **Folio.html** directly in a modern browser. You can also publish just this file as index.html for a browser-only version. Use a dedicated site root. The browser checks for a compatible backend at /api/drafts when loaded over HTTP. It uses browser storage if that endpoint is unavailable. Check the storage label and export a backup before switching modes.

## Create a document

1. Choose Résumé or CV and select Classic or Campus. Try **Edit example** to see a complete fictional document. **Create** opens a blank draft.
2. Add contact information, your target role and any profile links. Photos are optional. Photos are center-cropped to a 384 by 384 pixel square. Removing the photo restores the full header width.
3. Use four or five sentences for About Me. State your role, evidence, current focus in sentence three, and the value you want to deliver. Use an optional fifth sentence for a goal or result. Include verifiable facts. The prompts guide you and never invent achievements.
4. Add projects, jobs, education and skills. Use one line per bullet. A project may include GitHub, a live demo, both or neither. Additional labeled links support reports, portfolios and other work. Use public HTTP or HTTPS links. Empty items and unchecked references stay out of the document.
5. **More sections** includes volunteering, certifications, achievements, publications, selected work, languages, a custom section, and references only if requested. In **Review & export**, change the layout, compact spacing, and section order. You can return to an entry and hide it while preserving it in the draft.
6. **Export PDF** creates a US Letter PDF. A résumé aims for one page. Both formats have a two-page limit. Overflow blocks export until you reduce the content. The two formats share the same fields so you can change formats without losing entries. For characters outside the embedded fonts, the app offers your browser's print dialog. Choose Letter, 100% scale, no margins, no browser headers or footers, then check the preview. English and Latin-script documents are the primary use case.
7. Keep a master draft. In **My drafts**, use the copy icon to tailor a version for a different job. Name the copy in Review. The link and PDF buttons work from a full browser window. Some embedded file viewers disable scripts and downloads.

## Where information goes

- Local server mode saves drafts in data/folio.sqlite3. Online server mode sends drafts, including photos and private application notes, to the server you choose. PDF composition stays in the browser. The offline HTML file uses this browser's local storage only.
- The server groups drafts by a browser cookie lasting up to a year. This is a browser workspace without a password or cross-device login. Other users of the same browser profile can access the drafts. Changing browser, host or device or clearing cookies can disconnect you from saved drafts. A backup is the portable way to transfer work.
- Use the download icon in **My drafts** to save JSON. Open **Import backup** to restore a separate copy. The JSON contains personal data, hidden entries, notes, and photos. Share the PDF with employers and keep the JSON private. Delete unwanted drafts in My drafts before clearing cookies. Clearing cookies alone does not erase the server database.
- A revision conflict protects against saving an outdated copy in another tab. Download a JSON backup before reloading. Each browser workspace can save up to 40 server drafts, with a 1.5 MB limit per draft. Browser storage limits vary. Keep a backup when a save warning appears.

## Host the complete app

The container uses Waitress and a writable volume. The built-in Python development server is for local use. With Docker installed, run these commands in the extracted Folio folder to test the container on your own computer.

```sh
docker build -t folio .
docker run --rm -p 127.0.0.1:8000:8000 -v folio-data:/data folio
```

For a single-instance deployment, publish the container through a reverse proxy or container host with HTTPS. Point the site's root at the application. Keep /api/drafts on that same origin. Set the following options on your host.

| Setting | Value |
| --- | --- |
| FOLIO_ORIGIN | Exact public origin, for example https://resume.example.com with no trailing path |
| PORT | 8000 or the internal HTTP port assigned by the host |
| FOLIO_DB | /data/folio.sqlite3 |
| Persistent volume | Mount at /data with write access for UID 10001 |
| Health check | GET /health |

Use an isolated hostname and persistent storage. Use an access gateway for a private deployment. Before allowing untrusted public use, set up appropriate user authentication, abuse controls, retention and deletion policies, and protected database backups. This version uses anonymous browser workspaces. It has no account recovery, rate limiting or automatic cleanup of abandoned drafts. Anyone with access to the server database can read the records. Run a single application instance per SQLite volume. No public website is created by extracting the ZIP.

## Change the source

| File | Responsibility |
| --- | --- |
| shell.html and style.css | Page structure, responsive layout and print styles |
| data.js | Field definitions, labels, sample data, backup validation |
| app.js | Navigation, editor, draft storage, image handling and SVG preview |
| layout.js | Font metrics, wrapping, section placement and page limits |
| pdf.js | PDF objects, Unicode text, image placement and clickable links |
| server.py | WSGI routes, browser sessions, version checks and SQLite |
| assets/ | Embedded fonts and their license notices |
| build.py | Builds the portable Folio.html from source |

Run these commands after editing the frontend. Only rebuilding requires FontTools. The packaged application runs without it. Restart the server after changing Python code.

```sh
python -m pip install "fonttools>=4.50,<5"
python build.py
python -m unittest test_server
node test_layout.js
node test_editor.js
```

Use python3 or py -3 in place of python where appropriate. Node 20 or newer is only used for the JavaScript tests. The editor test uses a minimal DOM adapter. The backend test runs a temporary server and database. See test_browser.py for an optional Chromium end-to-end check. The app's built-in layouts take inspiration from the two supplied templates. No third-party applicant résumé is included.

To run the optional browser check in a test environment, run the following commands. It uses a temporary local server and a fresh browser profile.

```sh
python -m pip install playwright
python -m playwright install chromium
python test_browser.py
```

The examples folder contains a fictional résumé rendered with each layout. These samples are for reviewing the PDF typography and section order.
