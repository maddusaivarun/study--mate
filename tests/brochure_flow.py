"""Mobile two-file overview, provider fallback, flashcard controls and page links."""
import os
import tempfile
from pathlib import Path

import pymupdf as pdf
from playwright.sync_api import sync_playwright

with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
    files=[]
    for name,total in [("Student Internship Fair Brochure - Remote and Hybrid",4),("Sample Plan Brochure",2)]:
        path=Path(folder)/(name+".pdf")
        with pdf.open() as doc:
            for i in range(total):
                page=doc.new_page()
                page.insert_text((40,70),f"{name}\nSession {i+1}: {name.split()[0]} registration day {i+1}\nOffice {i+1}: Counter {i+2}")
            doc.save(path)
        files.append(path)
    b=pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    p=b.new_page(viewport={"width":390,"height":750},is_mobile=True,has_touch=True)
    p.set_default_timeout(12000)
    errors=[]
    p.on("pageerror",lambda e:errors.append(str(e)))
    calls=[]
    def handle(route):
        if route.request.method=="GET":
            return route.fulfill(json={"gemini":True,"nvidia":False})
        req=route.request.post_data_json
        calls.append(req)
        if req.get("activity"):
            return route.fulfill(status=429,json={"error":"limit"})
        return route.fulfill(json={"provider":"Gemini","ids":[0,4],"answer":"An internship fair and a sample plan."})
    p.route("**/api/explain",handle)
    p.goto("http://localhost:8198")
    def click(t):p.get_by_role("button",name=t,exact=True).first.click()
    p.locator("#settings").click()
    click("Gemini only")
    p.locator("#files").set_input_files(files)
    p.locator("#q").fill("What is this")
    click("Find answer")
    p.get_by_text("Gemini explanation").wait_for()
    assert len(calls[0]["evidence"])==6
    assert all(path.name in p.locator("#results").inner_text() for path in files)
    click("Flashcards")
    click("Build deck")
    p.locator("#flip").wait_for()
    assert "Request limit" in p.locator("#status").inner_text()
    assert p.locator("#flip").bounding_box()["y"]<710
    first=p.locator(".flash h2").inner_text()
    click("Reveal answer")
    assert p.locator("#back").is_visible()
    p.locator("#back .source").click()
    p.locator("canvas").wait_for()
    click("Close")
    click("Next card")
    assert p.locator("#back").is_hidden()
    assert "CARD 2" in p.locator(".flash").inner_text()
    click("Previous")
    assert p.locator(".flash h2").inner_text()==first
    p.screenshot(path=str(Path(folder)/"deck.png"))
    rect=p.locator(".flash h2").bounding_box()
    y=rect["y"]+rect["height"]/2
    client=p.context.new_cdp_session(p)
    for kind,x in [("touchStart",310),("touchMove",150),("touchEnd",0)]:
        client.send("Input.dispatchTouchEvent",{"type":kind,"touchPoints":[{"x":x,"y":y}] if x else []})
    p.get_by_text("CARD 2 OF",exact=False).wait_for()
    while p.locator("#next").inner_text()=="Next card":
        click("Next card")
    click("Restart")
    assert p.locator(".flash h2").inner_text()==first
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert not errors,errors
    print("PASS: mobile overviews, quota fallback, citation, reveal, next, previous, swipe, restart")
    b.close()
