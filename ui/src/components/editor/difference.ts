/** Only replaces the part which is different, so that the cursor stays in place */
export function difference(before: string, after: string) {
  let start = 0;
  while (start < before.length && before[start] === after[start]) start++;

  let end = 0;
  const maxEnd = Math.min(before.length, after.length) - start;
  while (
    end < maxEnd &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  ) {
    end++;
  }

  return {
    from: start,
    to: before.length - end,
    insert: after.slice(start, after.length - end),
  };
}
