// A substring of a word, signed quantity, decimal, fraction or exponent is not evidence.
function supportedSpan(source, answer) {
  if (
    typeof answer !== "string" ||
    !answer.trim() ||
    typeof source !== "string"
  )
    return false;
  const word = /[\p{L}\p{M}\p{N}_]/u;
  for (
    let i = source.indexOf(answer);
    i >= 0;
    i = source.indexOf(answer, i + 1)
  ) {
    const before = source.slice(0, i),
      after = source.slice(i + answer.length);
    if (word.test(answer[0]) && /[\p{L}\p{M}\p{N}_]$/u.test(before)) continue;
    if (word.test(answer.at(-1)) && word.test(after[0] || "")) continue;
    if (
      /^\p{N}/u.test(answer) &&
      /(?:[+\-−.,/]|[\p{N}][\u202f\u00a0])$/u.test(before)
    )
      continue;
    if (
      /\p{N}$/u.test(answer) &&
      /^(?:[.,/:\u202f\u00a0]\p{N}|[eE][+-]?\d|%)/u.test(after)
    )
      continue;
    return true;
  }
  return false;
}
module.exports = { supportedSpan };
