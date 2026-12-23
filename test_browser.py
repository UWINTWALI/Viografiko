"""Optional end-to-end check. Install Playwright and its Chromium browser first."""

import tempfile
import threading
from pathlib import Path
from wsgiref.simple_server import make_server
import server


def run():
    from playwright.sync_api import sync_playwright, expect

    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as runtime:
        server.DB = Path(tmp) / "ui.sqlite"
        server.ORIGIN = ""
        with make_server("127.0.0.1", 0, server.application) as httpd:
            thread = threading.Thread(target=httpd.serve_forever, daemon=True)
            thread.start()
            try:
                browser = runtime.chromium.launch()
                page = browser.new_page(viewport={"width": 1366, "height": 820})
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)))

                def action(name):
                    page.locator(f'[data-act="{name}"]:visible').first.click()

                def fill(name, value):
                    page.locator(f'[data-field="{name}"]').fill(value)

                page.goto(f"http://127.0.0.1:{httpd.server_port}/")
                action("new")
                fill("name", "Example Applicant")
                fill("email", "applicant@example.com")
                action("goto:1")
                for i, text in enumerate(
                    [
                        "I am a data analyst.",
                        "I built a sales dashboard.",
                        "I focus on data quality.",
                        "I want to help retailers plan stock.",
                    ]
                ):
                    fill(f"about.{i}", text)
                action("goto:2")
                fill("projects.0.title", "Stock dashboard")
                for git, live in [(True, False), (True, True), (False, True), (False, False)]:
                    fill("projects.0.github", "https://github.com/example/store" if git else "")
                    fill("projects.0.demo", "https://example.org" if live else "")
                    expect(page.locator("#papers a").filter(has_text="GitHub")).to_have_count(
                        int(git)
                    )
                    expect(page.locator("#papers a").filter(has_text="Live Demo")).to_have_count(
                        int(live)
                    )
                action("goto:6")
                page.locator('[data-group="volunteering"] summary').click()
                action("add:volunteering")
                expect(page.locator("#papers")).not_to_contain_text("VOLUNTEERING")
                fill("volunteering.0.title", "Mentor")
                expect(page.locator("#papers")).to_contain_text("VOLUNTEERING")
                expect(page.locator("#local")).to_contain_text("Saved on server")
                page.reload()
                expect(page.locator("#form")).to_contain_text("Resume editing")
                action("drafts")
                page.locator('[data-act^="open:"]').first.click()
                expect(page.locator("#papers")).to_contain_text("Mentor")
                action("export")
                with page.expect_download() as download:
                    action("pdf")
                path = Path(tmp) / "test.pdf"
                download.value.save_as(path)
                assert path.read_bytes().startswith(b"%PDF-1.7")
                page.set_viewport_size({"width": 390, "height": 850})
                action("preview")
                expect(page.locator("#papers")).to_be_visible()
                action("edit")
                expect(page.locator("#editor")).to_be_visible()
                assert not errors, errors
                browser.close()
            finally:
                httpd.shutdown()
                thread.join()
    print("Browser check passed.")


if __name__ == "__main__":
    run()
