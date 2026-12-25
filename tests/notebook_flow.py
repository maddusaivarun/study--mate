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
        if "activity" in body:
            idx = next(i for i,s in enumerate(body["evidence"]) if "LIFO" in s)
            return route.fulfill(json={"provider":"NVIDIA Nemotron","items":[
                {"id":idx,"prompt":"Which ordering rule applies to a stack?",
                 "answer":"LIFO","options":["LIFO","FIFO","Random","Sorted"]}]})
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
    def click(t):
        page.get_by_role("button", name=t, exact=True).first.click()

    click("Quiz")
    page.locator("#kind").select_option(label="Multiple choice")
    click("Start quiz")
    page.get_by_text("Which ordering rule applies", exact=False).first.wait_for()
    assert requests[-1]["activity"]["kind"] == "quiz"
    assert requests[-1]["provider"] == "nvidia"
    assert page.locator("#exam .card").first.locator("input").count() == 4
    click("Flashcards")
    click("Build deck")
    click("Reveal answer")
    assert "LIFO" in page.locator(".flash").inner_text()
    assert requests[-1]["activity"]["kind"] == "flashcards"
    click("Ask")
    page.locator(".pick").last.check()
    page.locator(".pick").first.uncheck()
    assert not page.locator("#history select").count()
    ask("SQLite")
    assert "StudyMate-Report.pdf" in page.locator(".source").first.inner_text()
    assert "LIFO" not in str(requests[-1]["evidence"])
    browser.close()
    print("PASS: source selection, provider choice, follow-up, history, citations")
