# Verification • 19 December 2026

## Vercel web build

The local production bundle passed Chromium checks for file selection, cited evidence, PDF page rendering, missing evidence, notes download, a mixed quiz, flashcard navigation, a weak-topic retry, score restoration and PDF removal. A mobile-width run located SQLite on page 2 of the internship brief. Run tests/web_flow.py against the local static server with Playwright Chromium installed. This repeatable version uses the project report as the second PDF.

## Python edition

Linux with Python 3.12. The hosted-mode browser run passed the complete study flow, reload and a separate browser profile isolation check. Set STUDYMATE_HOSTED=1, start Streamlit on port 8502, then run tests/browser_flow.py with Playwright Chromium. Gemini responses were mocked. No live API, Windows installation or load-test claims are made.

```text
collecting ... collected 28 items

tests/test_study.py::test_evidence[What is a stack?-1] PASSED            [  3%]
tests/test_study.py::test_evidence[queue-2] PASSED                       [  7%]
tests/test_study.py::test_evidence[binary tree-3] PASSED                 [ 10%]
tests/test_study.py::test_evidence[Dequeue-2] PASSED                     [ 14%]
tests/test_study.py::test_evidence[example of a stack-1] PASSED          [ 17%]
tests/test_study.py::test_missing[photosynthesis] PASSED                 [ 21%]
tests/test_study.py::test_missing[inventor of stack] PASSED              [ 25%]
tests/test_study.py::test_missing[queue capacity] PASSED                 [ 28%]
tests/test_study.py::test_missing[What is a red black tree?] PASSED      [ 32%]
tests/test_study.py::test_missing[example of binary tree] PASSED         [ 35%]
tests/test_study.py::test_missing[] PASSED                               [ 39%]
tests/test_study.py::test_missing[When was a stack invented?] PASSED     [ 42%]
tests/test_study.py::test_multiple_files PASSED                          [ 46%]
tests/test_study.py::test_overview PASSED                                [ 50%]
tests/test_study.py::test_bad[not a pdf] PASSED                          [ 53%]
tests/test_study.py::test_bad[%PDF-corrupt] PASSED                       [ 57%]
tests/test_study.py::test_bad[] PASSED                                   [ 60%]
tests/test_study.py::test_blank PASSED                                   [ 64%]
tests/test_study.py::test_quiz PASSED                                    [ 67%]
tests/test_study.py::test_history PASSED                                 [ 71%]
tests/test_study.py::test_scope PASSED                                   [ 75%]
tests/test_study.py::test_citation_guard[ids0] PASSED                    [ 78%]
tests/test_study.py::test_citation_guard[ids1] PASSED                    [ 82%]
tests/test_study.py::test_grounding[New planet 999-False] PASSED         [ 85%]
tests/test_study.py::test_grounding[Push removes an item.-False] PASSED  [ 89%]
tests/test_study.py::test_grounding[Push adds an item.-True] PASSED      [ 92%]
tests/test_study.py::test_isolated_pdf_reader PASSED                     [ 96%]
tests/test_study.py::test_session_credentials PASSED                     [100%]

============================== 28 passed in 1.76s ==============================
```

## Page coverage regression

Run tests/coverage_flow.py with PyMuPDF and Playwright against the web bundle on localhost:8198. On Chromium at 390 px width the three home cards opened their matching workflows. A generated PDF returned 24/24 readable pages, including page 18 through English OCR. Checks covered content from pages 1, 12, 18 and 24, all 24 revision references, persisted incorrect answers and successful retry. The companion tests/web_flow.py passed with the static server returning 501 on Gemini POST calls, exercising the PDF-only fallback.
