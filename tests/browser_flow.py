from playwright.sync_api import sync_playwright

pw = sync_playwright().start()
b = pw.chromium.launch()
p = b.new_page(viewport={"width": 1400, "height": 900})
p.set_default_timeout(8000)
p.goto("http://127.0.0.1:8502")


def snap(name):
    p.wait_for_timeout(600)
    assert not p.locator("[data-testid=stException]").count()
    assert "BidiComponent Error" not in p.locator("body").inner_text()
    print(name, flush=True)


def click(name):
    p.get_by_text(name, exact=True).first.click()
    p.wait_for_timeout(450)


def see(text):
    p.get_by_text(text, exact=False).first.wait_for()


see("Ask your notes")
snap("01")
p.locator("input[type=file]").set_input_files("samples/Data Structures.pdf")
q = p.get_by_placeholder("What is a stack?")
q.fill("What is a stack?")
snap("02")
click("Find answer")
see("LIFO")
snap("03")
q.fill("What is photosynthesis?")
click("Find answer")
see("enough information")
snap("04")
click("Revision")
click("Create revision notes")
see("Page 3")
snap("05")
click("Quiz")
click("Multiple choice")
click("Start quiz")
see("Check answers")
p.get_by_text("Choose one", exact=True).first.scroll_into_view_if_needed()
for r in p.get_by_role("radiogroup").all()[-3:]:
    if (
        r.get_attribute("aria-label") != "Question format"
        and "Mixed" not in r.inner_text()
    ):
        choices = r.locator("label")
        choices.first.click()
snap("06")
click("Check answers")
see("/ 3 correct")
snap("07")
click("Flashcards")
click("Build deck")
click("Reveal answer")
see("Hide answer")
snap("08")
click("Next card")
see("CARD 2")
click("Progress")
see("Accuracy")
snap("09")
p.reload()
p.locator("input[type=file]").set_input_files("samples/Data Structures.pdf")
click("Progress")
see("Accuracy")
second = b.new_page()
second.goto("http://127.0.0.1:8502")
second.locator("input[type=file]").set_input_files("samples/Data Structures.pdf")
second.get_by_text("Progress", exact=True).first.click()
second.get_by_text("Complete a quiz to see").wait_for()
print("PASS")
b.close()
