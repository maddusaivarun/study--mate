"""Reproduce All + Multiple choice + 10 on three image-only syllabus pages."""
import os
from pathlib import Path
import tempfile
import pymupdf as pdf
from playwright.sync_api import sync_playwright

units = [
    "Unit 1: Banking, Deposits, Lending, Credit, Interest",
    "Unit 2: Markets, Bonds, Shares, Trading, Securities",
    "Unit 3: Budgeting, Investment, Savings, Taxation, Risk",
]
with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
    path=Path(folder)/"FMBS syllabus.pdf"
    with pdf.open() as doc:
        for text in units:
            with pdf.open() as image:
                page=image.new_page(width=660,height=155)
                page.insert_text((35,75),text,fontsize=20)
                target=doc.new_page(width=660,height=155)
                target.insert_image(target.rect,stream=page.get_pixmap(matrix=pdf.Matrix(2,2)).tobytes())
        doc.save(path)
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page=browser.new_page(is_mobile=True,has_touch=True,viewport={"width":390,"height":750})
    page.set_default_timeout(30000)
    calls=[]
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    def handle(route):
        if route.request.method=="GET":
            return route.fulfill(json={"gemini":True,"nvidia":False})
        body=route.request.post_data_json
        calls.append(body)
        return route.fulfill(status=503,json={"error":"unavailable"})
    page.route("**/api/explain",handle)
    page.goto("http://localhost:8198")
    def click(name):
        page.get_by_role("button",name=name,exact=True).first.click()
    page.locator("#settings").click()
    click("Gemini only")
    page.locator("#files").set_input_files(path)
    page.locator("#q").wait_for()
    assert "3 / 3" in page.locator("#inspect").inner_text()
    assert "3 OCR" in page.locator("#inspect").inner_text()
    click("Quiz")
    page.locator("#filter").fill("All")
    page.locator("#kind").select_option(label="Multiple choice")
    page.locator("#count").select_option(value="10")
    click("Start quiz")
    page.locator("#status:not(:empty)").wait_for()
    page.wait_for_function("!document.querySelector('#make button').disabled")
    assert len(calls)==1 and len(calls[0]["evidence"])==3, calls
    assert calls[0]["activity"]=={"kind":"quiz","count":10}
    questions=page.locator("#exam .card")
    print(calls[0]["evidence"],questions.count(),page.locator("#status").inner_text(),flush=True)
    assert questions.count()==10
    prompts=set()
    for c in questions.all():
        prompts.add(c.locator("b").inner_text().split(". ",1)[-1])
        assert c.locator("input[type=radio]").count()==4
        c.locator("label").first.click()
    assert len(prompts)==10
    click("Check answers")
    assert page.locator("#activity .source").count()==10
    click("Flashcards")
    page.locator("#filter").fill(" ALL Topics ")
    click("Build deck")
    click("Reveal answer")
    assert len(calls[-1]["evidence"])==3
    click("Next card")
    assert "CARD 2" in page.locator(".flash").inner_text()
    click("Quiz")
    page.locator("#filter").fill("nonexistentzz")
    click("Start quiz")
    click("Use all topics")
    page.locator("#exam").wait_for()
    assert not errors,errors
    browser.close()
    print("PASS: 3 OCR pages, All, 10 distinct MCQs, grading, citations, deck and reset")
