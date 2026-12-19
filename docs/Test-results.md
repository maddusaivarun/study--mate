# Verification • 19 December 2026

Local Linux run with Python 3.12.16 and pytest 9.2.0. Gemini was mocked. These checks do not measure production accuracy.

Chromium passed the local journey with the bundled PDF. The 36-second silent walkthrough uses nine actual screens from that run. The test selected the first option for each question to exercise grading, regardless of correctness.

To repeat in a separate test instance, install Playwright, run `python -m playwright install chromium`, start the app with `python -m streamlit run app.py --server.address 127.0.0.1 --server.port 8502` and run `python tests/browser_flow.py` in another terminal. Use a temporary STUDYMATE_DB path so that the test does not change personal scores.

```text
collecting ... collected 26 items

tests/test_study.py::test_evidence[What is a stack?-1] PASSED            [  3%]
tests/test_study.py::test_evidence[queue-2] PASSED                       [  7%]
tests/test_study.py::test_evidence[binary tree-3] PASSED                 [ 11%]
tests/test_study.py::test_evidence[Dequeue-2] PASSED                     [ 15%]
tests/test_study.py::test_evidence[example of a stack-1] PASSED          [ 19%]
tests/test_study.py::test_missing[photosynthesis] PASSED                 [ 23%]
tests/test_study.py::test_missing[inventor of stack] PASSED              [ 26%]
tests/test_study.py::test_missing[queue capacity] PASSED                 [ 30%]
tests/test_study.py::test_missing[What is a red black tree?] PASSED      [ 34%]
tests/test_study.py::test_missing[example of binary tree] PASSED         [ 38%]
tests/test_study.py::test_missing[] PASSED                               [ 42%]
tests/test_study.py::test_missing[When was a stack invented?] PASSED     [ 46%]
tests/test_study.py::test_multiple_files PASSED                          [ 50%]
tests/test_study.py::test_overview PASSED                                [ 53%]
tests/test_study.py::test_bad[not a pdf] PASSED                          [ 57%]
tests/test_study.py::test_bad[%PDF-corrupt] PASSED                       [ 61%]
tests/test_study.py::test_bad[] PASSED                                   [ 65%]
tests/test_study.py::test_blank PASSED                                   [ 69%]
tests/test_study.py::test_quiz PASSED                                    [ 73%]
tests/test_study.py::test_history PASSED                                 [ 76%]
tests/test_study.py::test_scope PASSED                                   [ 80%]
tests/test_study.py::test_citation_guard[ids0] PASSED                    [ 84%]
tests/test_study.py::test_citation_guard[ids1] PASSED                    [ 88%]
tests/test_study.py::test_grounding[New planet 999-False] PASSED         [ 92%]
tests/test_study.py::test_grounding[Push removes an item.-False] PASSED  [ 96%]
tests/test_study.py::test_grounding[Push adds an item.-True] PASSED      [100%]

============================== 26 passed in 1.84s ==============================
```
