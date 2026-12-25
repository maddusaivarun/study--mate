import os

from playwright.sync_api import sync_playwright

pw = sync_playwright().start()
b = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
p = b.new_page(viewport={"width": 1400, "height": 940})
p.set_default_timeout(4000)
errors = []
p.on("pageerror", lambda e: errors.append(str(e)))
p.on("console", lambda m: print(m.text[:180]) if m.type == "error" else None)
p.route("**/api/explain", lambda route: route.fulfill(json={"gemini": True, "nvidia": False}))
p.goto("http://localhost:8198")


def click(t):
    p.get_by_role("button", name=t, exact=True).first.click()


def see(t):
    p.get_by_text(t, exact=False).first.wait_for()


def shot(n):
    assert not errors, errors


def upload():
    p.locator("#files").set_input_files("samples/Data Structures.pdf")
    p.locator("#q").wait_for()


p.wait_for_timeout(300)
shot(1)
click("Auto AI · Settings")
see("Gemini is available here")
assert p.locator("#nv").is_disabled()
assert p.locator("#enable").is_enabled()
click("Use PDF only")
upload()
p.locator("#q").fill("What is a stack?")
click("Find answer")
see("LIFO")
shot(2)
p.locator(".source").first.click()
p.wait_for_timeout(350)
shot(3)
click("Close")
p.locator("#q").fill("What is photosynthesis?")
click("Find answer")
see("does not provide")
click("Revision")
click("Create notes")
see("Page 3")
with p.expect_download() as dl:
    click("Download notes")
assert "LIFO" in dl.value.path().read_text()
click("Quiz")
click("Start quiz")
shot(4)
assert "____" not in p.locator("#exam").inner_text()
assert all("?" in c.inner_text() for c in p.locator("#exam .card").all())
for c in p.locator("#exam .card").all():
    if c.locator("label").count():
        c.locator("label").first.click()
    else:
        c.locator("input").fill("wrong")
click("Check answers")
see(" / 3 correct")
click("Flashcards")
click("Build deck")
click("Reveal answer")
see("Hide answer")
assert "?" in p.locator(".flash h2").inner_text()
assert "____" not in p.locator(".flash").inner_text()
click("Next card")
see("CARD 2")
click("Progress")
see("Accuracy")
shot(5)
p.reload()
upload()
click("Progress")
see("Accuracy")
click("Practise this topic")
see("Check answers")
p.set_viewport_size({"width": 390, "height": 844})
shot(6)
p.locator("[data-remove]").first.click()
p.locator("#files").set_input_files("docs/StudyMate-Report.pdf")
p.locator("#q").fill("SQLite")
click("Find answer")
see("Page 1")
shot(7)
assert not errors, errors
print("PASS")
b.close()
