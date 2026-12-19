"""Extract PDFs without loading the AI runtime in parser processes."""

import json
import sys
from dataclasses import dataclass

import pymupdf


@dataclass(frozen=True)
class Passage:
    file: str
    page: int
    text: str


def extract(name, raw):
    if len(raw) > 12 * 1024**2 or b"%PDF-" not in raw[:1024]:
        raise ValueError("Choose a valid PDF up to 12 MB.")
    rows = []
    skipped = []
    size = 0
    try:
        with pymupdf.open(stream=raw, filetype="pdf") as pdf:
            if pdf.needs_pass or len(pdf) > 250:
                raise ValueError(
                    "Unlock the file first or split it into at most 250 pages."
                )
            for i, page in enumerate(pdf, 1):
                text = " ".join(page.get_text(sort=True).split())
                size += len(text)
                if size > 800000:
                    raise ValueError("Split this large document into smaller chapters.")
                if not text:
                    skipped.append(i)
                words = text.split()
                while words:
                    end = min(len(words), 115)
                    if end < len(words):
                        end = next(
                            (
                                j
                                for j in range(end, 60, -1)
                                if words[j - 1].endswith((".", "!", "?"))
                            ),
                            end,
                        )
                    rows.append(Passage(name, i, " ".join(words[:end])))
                    if end == len(words):
                        break
                    words = words[end - 15 :]
    except (RuntimeError, pymupdf.FileDataError) as e:
        raise ValueError("Could not read this PDF. Export a fresh copy.") from e
    if not rows:
        raise ValueError("No readable text. Run OCR on scanned pages first.")
    return rows, skipped


if __name__ == "__main__":
    if sys.platform.startswith("linux"):
        import resource

        resource.setrlimit(resource.RLIMIT_CPU, (10, 12))
        resource.setrlimit(resource.RLIMIT_AS, (320 * 1024**2, 320 * 1024**2))
    try:
        chunks, empty = extract("upload", sys.stdin.buffer.read(12 * 1024**2 + 1))
        print(json.dumps({"rows": [[c.page, c.text] for c in chunks], "empty": empty}))
    except ValueError as err:
        print(json.dumps({"error": str(err)}))
