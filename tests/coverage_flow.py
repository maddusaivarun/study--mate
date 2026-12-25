"""Run against the built web directory served on localhost:8198."""
import os
import tempfile
from pathlib import Path
import pymupdf as pdf
from playwright.sync_api import sync_playwright


def fixture(path):
    with pdf.open() as doc:
        for n in range(1,25):
            page=doc.new_page()
            label={1:'Amber',12:'Lotus',18:'Rose',24:'Zinnia'}.get(n,'Zone'+str(n))
            text=f'The {label} station recorded {n+40} observations in April.'
            if n==18:
                with pdf.open() as img:
                    q=img.new_page(width=595,height=160)
                    q.insert_text((30,75),text,fontsize=18)
                    page.insert_image(pdf.Rect(0,10,595,170),stream=q.get_pixmap(matrix=pdf.Matrix(2,2)).tobytes())
            else:
                page.insert_text((45,100),text,fontsize=16)
        doc.save(path)


with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    path=Path(tmp)/"Stations.pdf"
    fixture(path)
    b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    p=b.new_page(viewport={'width':390,'height':844})
    errors=[]
    p.on('pageerror',lambda error:errors.append(str(error)))
    p.set_default_timeout(12000)
    p.goto('http://localhost:8198')
    def click(name):p.get_by_role('button',name=name,exact=True).first.click()
    def open_card(title):
        with p.expect_file_chooser() as chooser:
            p.locator('.tile').filter(has_text=title).click()
        chooser.value.set_files(path)
        p.locator('#inspect').wait_for()
        assert '24 / 24' in p.locator('#inspect').inner_text()
    click('Auto AI · Settings')
    click('Use PDF only')
    open_card('Ask your notes')
    p.screenshot(path=str(Path(tmp)/'phone.png'))
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
    for label,n in [('Amber',1),('Lotus',12),('Rose',18),('Zinnia',24),('page 24',24)]:
        p.locator('#q').fill(label)
        click('Find answer')
        assert 'Page '+str(n)+' ' in p.locator('.source').first.inner_text(),p.locator('article').inner_text()
        assert str(n+40) in p.locator('#results').inner_text()
    click('Make flashcards')
    click('Reveal answer')
    assert 'Zinnia' in p.locator('#activity').inner_text()
    assert 'Page 24' in p.locator('.source').first.inner_text()
    click('Ask')
    click('Quiz me on this')
    assert '1 question' in p.locator('#exam').inner_text()
    assert 'Which station recorded 64 observations in April?' in p.locator('#exam').inner_text()
    click('Revision')
    click('Create notes')
    assert p.locator('.source').count()==24
    click('Remove PDF')
    open_card('Test yourself')
    p.locator('#filter').fill('page 24')
    p.locator('#kind').select_option(label='Short answer')
    click('Start quiz')
    p.locator('#exam input').first.fill('wrong')
    click('Check answers')
    p.reload()
    open_card('Review mistakes')
    p.locator('.misses').wait_for()
    assert 'Zinnia' in p.locator('.misses').inner_text()
    assert p.locator('.attempt strong').all_inner_texts()==['0%']
    click('Study missed cards')
    click('Reveal answer')
    assert 'Zinnia' in p.locator('#activity').inner_text()
    click('Progress')
    click('Retry missed questions')
    p.locator('#exam input').first.fill('Zinnia')
    click('Check answers')
    assert '1 / 1 correct' in p.locator('#activity').inner_text()
    click('Review mistakes')
    p.get_by_text('Accuracy',exact=True).wait_for()
    assert not p.locator('.misses').count()
    assert p.locator('.attempt strong').all_inner_texts()==['0%','100%']
    assert not p.locator('#missDeck').count()
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
    # Simulate a full browser disk while reads still return the last stored attempt.
    p.evaluate("""() => {
        Storage.prototype.setItem = () => {throw new DOMException('Full','QuotaExceededError')};
    }""")
    click('Quiz')
    p.locator('#filter').fill('page 1')
    p.locator('#kind').select_option(label='Short answer')
    click('Start quiz')
    p.locator('#exam input').first.fill('wrong')
    click('Check answers')
    assert 'Storage unavailable' in p.locator('#status').inner_text()
    click('Progress')
    p.locator('.misses').wait_for()
    assert 'Amber' in p.locator('.misses').inner_text()
    assert not errors,errors
    print("PASS: mobile navigation, 24 pages with OCR, citations, notes, saved mistakes and retry")
    b.close()
