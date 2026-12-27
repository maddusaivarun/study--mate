"""Two isolated browser profiles with a controlled ciphertext store."""
import os
from playwright.sync_api import sync_playwright

store = {}
def storage(route):
    body = route.request.post_data_json
    token = body["token"]
    record = store.get(token, {"data": None, "etag": None})
    if body["action"] == "read":
        return route.fulfill(json=record)
    if body["etag"] != record["etag"]:
        return route.fulfill(status=409,json={})
    if body["action"] == "delete":
        del store[token]
        return route.fulfill(json={"deleted": True})
    assert "stack" not in body["data"] and "LIFO" not in body["data"]
    store[token] = {"etag": str(int(record["etag"] or 0)+1), "data": body["data"]}
    route.fulfill(json={"etag": store[token]["etag"]})

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    def device():
        p = browser.new_page(viewport={"width":390,"height":844})
        p.set_default_timeout(10000)
        p.route("**/api/progress",storage)
        p.goto("http://localhost:8198")
        p.locator("#settings").click()
        p.locator("#off").click()
        p.locator("#files").set_input_files("samples/Data Structures.pdf")
        p.locator("#q").wait_for()
        return p
    def click(p,name):
        p.get_by_role("button",name=name,exact=True).first.click()
    def quiz(p):
        click(p,"Quiz")
        p.locator("#kind").select_option(label="Short answer")
        click(p,"Start quiz")
        for field in p.locator("#exam input").all():
            field.fill("wrong")
        click(p,"Check answers")
        click(p,"Progress")
    a=device()
    quiz(a)
    click(a,"Create device code")
    click(a,"Show device code")
    code=a.locator("#deviceCode").input_value()
    assert len(code)==48 and code not in str(store)
    b=device()
    click(b,"Progress")
    b.locator("#linkCode").fill("0"*48)
    click(b,"Link device")
    b.get_by_text("No record found",exact=False).wait_for()
    b.locator("#linkCode").fill(code)
    click(b,"Link device")
    b.locator(".attempt").wait_for()
    assert b.locator(".attempt").count()==1
    quiz(b)
    b.get_by_text("Progress synced",exact=False).wait_for()
    click(a,"Sync now")
    a.locator(".attempt").nth(1).wait_for()
    assert a.locator(".attempt").count()==2
    assert a.evaluate("document.documentElement.scrollWidth<=innerWidth")
    a.on("dialog", lambda dialog:dialog.accept())
    click(a,"Delete cloud copy")
    a.locator("#startSync").wait_for()
    assert not store and a.locator(".attempt").count()==2
    browser.close()
    print("PASS: encrypted transfer, wrong code, two devices, deduplication and cloud deletion")
