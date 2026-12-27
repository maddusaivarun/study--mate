"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { mistakeKey } = require("../mistakes.cjs");

test("distinct questions from the same passage remain separate mistakes", () => {
  const base = { documentHash: "doc", rowIndex: 4, answer: "Unit 1", prompt: "Which unit covers banking?" };
  const second = { ...base, prompt: "Which unit covers deposits?" };
  assert.notEqual(mistakeKey(base), mistakeKey(second));
});

test("same question is stable across punctuation and whitespace", () => {
  const a = { documentHash: "doc", rowIndex: 4, answer: "Unit 1", prompt: "Which unit covers banking?" };
  const b = { ...a, prompt: " WHICH   UNIT covers banking " };
  assert.equal(mistakeKey(a), mistakeKey(b));
});

test("different source rows and documents remain separate", () => {
  const a = { documentHash: "doc", rowIndex: 4, answer: "Unit 1", prompt: "Which unit covers banking?" };
  assert.notEqual(mistakeKey(a), mistakeKey({ ...a, rowIndex: 5 }));
  assert.notEqual(mistakeKey(a), mistakeKey({ ...a, documentHash: "other" }));
});

test("invalid mistake identity is rejected", () => {
  assert.throws(() => mistakeKey({ documentHash: "", rowIndex: -1, answer: "", prompt: "" }), TypeError);
});
