# Verification • 27 December 2026

All 53 automated tests and seven local Chromium workflows passed. The PDF fixture and controlled provider responses make these checks repeatable without production credentials.

| Run | Result | Coverage |
| --- | --- | --- |
| Python pytest | 40 passed | Page references, missing evidence, corrupt PDFs, quizzes, history, isolation, local embeddings and evidence below rank 24 |
| Node provider tests | 13 passed | Provider configuration, quiz and flashcard generation, source validation and error handling |
| web_flow.py | Passed | Source page, unsupported topic, revision export, mixed quiz, cards, topic retry, saved progress and switching to the project report |
| coverage_flow.py | Passed | 390 px viewport, 24 of 24 readable pages including OCR on page 18, practice from page 24, missed cards, retry, trend and storage error |
| notebook_flow.py | Passed | Source selection, follow-up context, question history, citations and practice using a controlled provider |
| sync_flow.py | Passed | Two isolated browser profiles, wrong code, encrypted merge, duplicate prevention and cloud deletion with controlled storage |
| brochure_flow.py | Passed | Mobile two-document overview, provider throttling, source link, flip, next, previous, swipe and restart |
| syllabus_flow.py | Passed | All topics on three scanned pages, 10 MCQs, grading, page references and flashcards with the provider offline |
| browser_flow.py | Passed | Streamlit in hosted mode, upload through progress, reload and a second browser profile |

## Reproduce

Follow the [setup instructions](../README.md) to install dependencies and Chromium. Run these from the repository root.

```sh
python -m pytest -q
node --test tests/providers.test.cjs
npm run build --prefix web
python -m http.server 8198 --directory web/dist
```

In another terminal run the browser checks.

```sh
python tests/web_flow.py
python tests/coverage_flow.py
python tests/notebook_flow.py
python tests/sync_flow.py
python tests/brochure_flow.py
python tests/syllabus_flow.py
STUDYMATE_HOSTED=1 python -m streamlit run app.py --server.port 8502 --server.address 127.0.0.1
```

With Streamlit running, use another terminal for `python tests/browser_flow.py`.

The tests use synthetic pages and sample files. They do not measure general answer accuracy, handwriting recognition, provider availability or concurrent classroom load. Native Windows setup and optional MiniLM weights were outside this run.
