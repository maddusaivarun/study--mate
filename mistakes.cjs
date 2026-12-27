"use strict";

function normalizeMistakePart(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .toLocaleLowerCase("en")
    .replace(/[^\\p{L}\\p{N}]+/gu, " ")
    .trim();
}

// A source passage can support several distinct questions with the same answer.
// Keep each question independently reviewable while still deduplicating retries.
function mistakeKey({ documentHash, rowIndex, answer, prompt }) {
  if (typeof documentHash !== "string" || !documentHash ||
      !Number.isInteger(rowIndex) || rowIndex < 0 ||
      !normalizeMistakePart(answer) || !normalizeMistakePart(prompt)) {
    throw new TypeError("A mistake needs a document, passage, answer and question.");
  }
  return [documentHash, rowIndex, normalizeMistakePart(answer), normalizeMistakePart(prompt)].join(":");
}

module.exports = { mistakeKey, normalizeMistakePart };
