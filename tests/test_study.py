import json
from pathlib import Path
from unittest.mock import Mock

import pymupdf
import pytest

from study import (
    Index,
    Passage,
    cards,
    extract,
    generate,
    highlights,
    record,
    scope_for,
)

raw = Path("samples/Data Structures.pdf").read_bytes()
rows, _ = extract("DS.pdf", raw)
idx = Index(rows)


@pytest.mark.parametrize(
    "q,page",
    [
        ("What is a stack?", 1),
        ("queue", 2),
        ("binary tree", 3),
        ("Dequeue", 2),
        ("example of a stack", 1),
    ],
)
def test_evidence(q, page):
    hits = idx.search(q)
    assert hits and all(
        h.file == "DS.pdf" and h.page == page and h.text in rows[page - 1].text
        for h in hits
    )


@pytest.mark.parametrize(
    "q",
    [
        "photosynthesis",
        "inventor of stack",
        "queue capacity",
        "What is a red black tree?",
        "example of binary tree",
        "",
        "When was a stack invented?",
    ],
)
def test_missing(q):
    assert not idx.search(q)


def test_multiple_files():
    extra = Passage("OS.pdf", 9, "A semaphore controls access to shared resources.")
    assert Index([*rows, extra]).search("semaphore") == [extra]


def test_overview():
    assert [x.page for x in highlights(rows)] == [1, 2, 3]


@pytest.mark.parametrize("bad", [b"not a pdf", b"%PDF-corrupt", b""])
def test_bad(bad):
    with pytest.raises(ValueError):
        extract("bad.pdf", bad)


def test_blank():
    with pymupdf.open() as d:
        d.new_page()
        with pytest.raises(ValueError, match="OCR"):
            extract("scan.pdf", d.tobytes())
        d.new_page().insert_text((50, 50), "Hello second page of the PDF.")
        content, skipped = extract("mix.pdf", d.tobytes())
        assert skipped == [1] and content[0].page == 2


def test_quiz():
    deck = cards(rows, "queue")
    assert deck
    for x in deck:
        assert x["topic"] == "queue" and "queue" in x["source"].text
        assert "?" in x["prompt"] and "____" not in x["flash"]
        assert x["answer"] in x["source"].text and x["answer"] not in x["prompt"]
        assert len(set(x["options"])) == 4 and x["answer"] in x["options"]
    assert not cards(rows, "astronomy")


def test_history(tmp_path):
    path = tmp_path / "db"
    for _ in range(2):
        record(path, "abc", "id", [("stack", True), ("tree", False)])
    assert record(path, "abc") == [("tree", 0, 1), ("stack", 1, 1)]
    assert not record(path, "other")


def test_scope():
    a = ("a", b"a")
    b = ("b", b"b")
    assert scope_for([a, b]) == scope_for([b, a]) != scope_for([a])


def response(body):
    r = Mock()
    r.json.return_value = {
        "candidates": [{"content": {"parts": [{"text": json.dumps(body)}]}}]
    }
    return r


@pytest.mark.parametrize("ids", [[8], [-1]])
def test_citation_guard(monkeypatch, ids):
    monkeypatch.setenv("GEMINI_API_KEY", "test")
    monkeypatch.setattr("requests.post", Mock(return_value=response({"ids": ids})))
    with pytest.raises(ValueError):
        generate("stack", rows, "Ask")


@pytest.mark.parametrize(
    "answer,ok",
    [
        ("New planet 999", False),
        ("Push removes an item.", False),
        ("Push adds an item.", True),
    ],
)
def test_grounding(monkeypatch, answer, ok):
    monkeypatch.setenv("GEMINI_API_KEY", "test")
    monkeypatch.setattr(
        "requests.post",
        Mock(
            side_effect=[
                response({"ids": [0], "simple": answer}),
                response({"supported": ok}),
            ]
        ),
    )
    simple, hits = generate("stack", rows, "Ask")
    assert bool(simple) == ok and hits == rows[:1]


def test_isolated_pdf_reader():
    from study import isolated_extract

    assert isolated_extract("DS.pdf", raw) == (rows, [])
    with pytest.raises(ValueError):
        isolated_extract("invalid.pdf", b"not a pdf")


def test_session_credentials(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    post = Mock(return_value=response({"ids": [0], "simple": ""}))
    monkeypatch.setattr("requests.post", post)
    generate("stack", rows, "Ask", api_key="session-test")
    assert post.call_args.kwargs["headers"]["x-goog-api-key"] == "session-test"


def test_local_latent_embeddings_and_faiss():
    import numpy as np

    index = Index(rows)
    assert index.projection is not None
    vector = index.encode(["stack"])
    assert index.db.d == vector.shape[1] > len(index.encoder.vocabulary_)
    assert np.isclose(np.linalg.norm(vector), 1)
    assert index.search("stack")[0].page == 1


def test_repeated_fact_preserves_each_source():
    fact = "A queue follows the FIFO principle."
    passages = [Passage(name, 1, fact) for name in ["A.pdf", "B.pdf"]]
    assert {r.file for r in Index(passages).search("queue")} == {"A.pdf", "B.pdf"}


def test_evidence_beyond_first_24_candidates():
    passages = [Passage("notes.pdf", n, "Copper conducts heat. Amber is yellow.")
                for n in range(1, 35)]
    passages.append(Passage("notes.pdf", 35, "Copper and amber are different materials."))
    index = Index(passages)
    class FixedOrder:
        def search(self, vector, k):
            return None, [list(range(k))]
    index.db = FixedOrder()
    assert index.search("copper amber") == [passages[-1]]


@pytest.mark.parametrize("source,answer", [
    ("Water boils at 100 degrees Celsius.", "100 degrees Celsius"),
    ("A CPU executes instructions.", "CPU"),
    ("The capital of India is New Delhi.", "New Delhi"),
    ("A box contains 12 books.", "12"),
    ("The telephone was invented by Bell.", "Bell"),
])
def test_direct_recall(source,answer):
    item=cards([Passage("test.pdf", 1, source)])[0]
    assert item["answer"] == answer and item["prompt"].endswith("?")


@pytest.mark.parametrize("topic", ["All", " ALL  TOPICS ", "all pages", "Entire syllabus"])
def test_whole_document_filter(topic):
    assert cards(rows,topic,seed=42)==cards(rows,"",seed=42)
