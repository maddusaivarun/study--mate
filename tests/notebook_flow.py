"""Browser integration with controlled provider responses and two real PDFs."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page = browser.new_page(viewport={"width": 390, "height": 844})
    page.set_default_timeout(7000)
    requests = []

    def respond(route):
        if route.request.method == "GET":
            return route.fulfill(json={"nvidia": True, "gemini": True})
        body = route.request.post_data_json
        requests.append(body)
        route.fulfill(json={"provider": "NVIDIA Nemotron", "ids": [0],
                            "answer": body["evidence"][0]})

    page.route("**/api/explain", respond)
    page.goto("http://localhost:8198")
    page.locator("#settings").click()
    page.locator("#nv").click()
    page.locator("#files").set_input_files(["samples/Data Structures.pdf", "docs/StudyMate-Report.pdf"])
    page.locator(".pick").last.uncheck()

    def ask(q):
        page.locator("#q").fill(q)
        page.locator("#q").press("Enter")
        page.get_by_text("NVIDIA Nemotron explanation").wait_for()

    ask("What is a stack?")
    assert requests[0]["provider"] == "nvidia"
    page.get_by_text("Ask a follow-up").click()
    ask("Explain it simply")
    assert "What is a stack?" in requests[1]["question"]
    page.get_by_label("Recent questions").select_option("1")
    assert page.locator("#q").input_value() == "What is a stack?"
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    page.locator(".pick").last.check()
    page.locator(".pick").first.uncheck()
    assert not page.locator("#history select").count()
    ask("SQLite")
    assert "StudyMate-Report.pdf" in page.locator(".source").first.inner_text()
    assert "LIFO" not in str(requests[-1]["evidence"])
    browser.close()
    print("PASS: source selection, provider choice, follow-up, history, citations")
