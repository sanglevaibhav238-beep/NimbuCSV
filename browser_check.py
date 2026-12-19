"""Optional end-to-end checks. Run with Python, Playwright, Chromium and openpyxl."""
import json
import os
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from openpyxl import load_workbook
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent


def exercise(browser, width, language, folder):
    page = browser.new_page(viewport={"width": width, "height": 850}, accept_downloads=True)
    page.set_default_timeout(3500)
    failures = []
    page.on("pageerror", lambda e: failures.append(str(e)))
    page.on("request", lambda r: failures.append("Unexpected request") if r.url.startswith("http") else None)
    page.goto((ROOT / "index.html").as_uri())
    page.locator("#lang").select_option(language)
    assert page.evaluate("document.body.scrollWidth") <= width
    assert page.locator(".stat strong").all_text_contents() == ["8", "9", "3", "₹1,33,917.20"]
    page.locator("#guide").click()
    assert "1,34,267.20" in page.locator("#body").inner_text()
    page.locator("#dismiss").click()
    page.locator("#filters button").nth(1).click()
    assert page.locator("tbody tr").count() == 3
    target = ".phone .card" if width <= 620 else "tbody button"
    page.locator(target).first.click()
    page.locator(".choices button").first.click()
    assert page.locator("#value1").input_value() == "2026-04-03"
    page.locator(".choices button").last.click()
    assert page.locator("#value1").input_value() == "2026-03-04"
    page.locator("#foot .solid").click()
    assert page.locator("tbody tr").count() == 2
    page.locator("#filters button").first.click()
    page.locator(target).nth(1).click()
    page.locator("#foot .link").click()
    page.locator("#filters button").nth(1).click()
    assert page.locator("tbody tr").count() == 3
    page.locator("#rules").click()
    page.locator("#order").select_option("dmy")
    page.locator('#body input[type="checkbox"]').nth(1).check()
    page.locator("#foot .solid").click()
    assert page.locator("tbody tr").count() == 1
    page.locator(".phone .card" if width <= 620 else "tbody button").first.click()
    assert page.locator("#value3").input_value() == "₹12,40"
    page.locator("#value3").fill("1240")
    page.locator("#foot .solid").click()
    assert page.locator(".stat strong").all_text_contents() == ["7", "11", "0", "₹1,34,267.20"]
    page.locator("#filters button").first.click()
    page.locator("#mode button").first.click()
    assert "₹12,40" in page.locator("tbody").text_content()
    page.locator("#mode button").last.click()
    assert "1240.00" in page.locator("tbody").text_content()

    def download(index):
        page.locator("#export").click()
        with page.expect_download() as event:
            page.locator(".tile").nth(index).click()
        item = event.value
        out = folder / item.suggested_filename
        item.save_as(out)
        return out

    xlsx = download(0)
    with ZipFile(xlsx) as z:
        assert z.testzip() is None
    book = load_workbook(xlsx)
    assert book.sheetnames == ["Data", "Review"]
    assert book["Data"]["A2"].value == "00041"
    assert book["Data"]["B3"].value == "2026-04-03"
    assert book["Data"].max_row == 8
    assert round(sum(c.value for c in book["Data"]["D"][1:]), 2) == 134267.20
    assert book["Review"]["B2"].value == "—"
    assert book["Review"]["A2"].value == "8"
    assert "1240.00" in download(1).read_text(encoding="utf-8-sig")
    assert json.loads(download(2).read_text(encoding="utf-8"))["issues"] == []
    rules = download(3)
    cli = subprocess.run(["node", "cli.js", "sample.csv", "--rules", str(rules), "--json"],
                         cwd=ROOT, check=True, capture_output=True, text=True)
    assert json.loads(cli.stdout)["issues"] == [{"code": "badMoney", "record": 6, "column": 4}]
    page.on("dialog", lambda d: d.accept())
    page.locator("#reset").click()
    assert page.locator(".stat strong").nth(2).inner_text() == "3"
    page.locator("#paste").click()
    page.locator("#pasted").fill("a,b\none")
    page.locator("#foot .solid").click()
    assert page.locator("#dialogError").is_visible()
    page.locator("#pasted").fill('ID\tItem\tरक्कम\n0001\t<img> & =\t१२.५०\n0002\t=2+2\t-23')
    page.locator("#foot .solid").click()
    assert page.locator("#data img").count() == 0
    assert page.locator(".stat strong").last.inner_text() == "₹-10.50"
    workbook = load_workbook(download(0))
    assert workbook["Data"]["A2"].value == "0001"
    assert workbook["Data"]["B3"].data_type == "s"
    assert workbook["Data"]["B3"].value == "=2+2"
    assert workbook["Data"]["B2"].value == "<img> & ="
    assert workbook["Data"]["C2"].value == 12.5
    assert workbook["Data"]["C3"].value == -23
    assert "'=2+2" in download(1).read_text(encoding="utf-8-sig")
    page.locator("#file").set_input_files({"name": "bad.csv", "mimeType": "text/csv", "buffer": b"A,B\n1"})
    page.locator("#error").wait_for(state="visible")
    assert page.locator(".stat strong").last.inner_text() == "₹-10.50"
    page.locator("#file").set_input_files({
        "name": "pages.csv", "mimeType": "text/csv",
        "buffer": ("Name,Price\n" + "\n".join(f"r{v},{v}" for v in range(25))).encode()
    })
    page.locator("#pages button").last.click()
    assert page.locator("#pages small").inner_text() == "13–24 / 25"
    page.locator("#pages button").last.click()
    assert page.locator("tbody tr").count() == 1
    page.locator("#clear").click()
    assert page.locator("#filename").inner_text() == "sample.csv"
    assert not failures, failures
    page.close()
    print(f"Passed at {width}px · {language}")


if __name__ == "__main__":
    with TemporaryDirectory() as tmp, sync_playwright() as pw:
        chromium = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"), args=["--disable-gpu"])
        for viewport, locale in [(1280, "en"), (390, "en"), (360, "mr"), (768, "hi"), (320, "hi")]:
            exercise(chromium, viewport, locale, Path(tmp))
        chromium.close()
