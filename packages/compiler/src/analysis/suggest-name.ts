const MAX_TYPO_DISTANCE = 2;
const SHORT_NAME_LENGTH = 5;
const MAX_SHORT_NAME_TYPO_DISTANCE = 1;
const MIN_NAME_LENGTH = 3;

/** The candidate most likely meant by a mistyped `name`, if any is close. */
export function suggestName(
  name: string,
  candidates: Iterable<string>,
): string | undefined {
  if (name.length < MIN_NAME_LENGTH) return undefined;
  const maxDistance =
    name.length < SHORT_NAME_LENGTH
      ? MAX_SHORT_NAME_TYPO_DISTANCE
      : MAX_TYPO_DISTANCE;
  let closest: string | undefined;
  let closestDistance = maxDistance + 1;
  for (const candidate of candidates) {
    const distance = editDistance(name.toLowerCase(), candidate.toLowerCase());
    if (distance < closestDistance) {
      closest = candidate;
      closestDistance = distance;
    }
  }
  return closest;
}

/** Edits between two words, where swapping two neighbors counts as one. */
function editDistance(left: string, right: string): number {
  const rows = [Array.from({ length: right.length + 1 }, (_, i) => i)];
  for (let i = 1; i <= left.length; i++) {
    const row = [i];
    for (let j = 1; j <= right.length; j++) {
      const substitution = left[i - 1] === right[j - 1] ? 0 : 1;
      let distance = Math.min(
        rows[i - 1]![j]! + 1,
        row[j - 1]! + 1,
        rows[i - 1]![j - 1]! + substitution,
      );
      if (
        i > 1 &&
        j > 1 &&
        left[i - 1] === right[j - 2] &&
        left[i - 2] === right[j - 1]
      ) {
        distance = Math.min(distance, rows[i - 2]![j - 2]! + 1);
      }
      row.push(distance);
    }
    rows.push(row);
  }
  return rows[left.length]![right.length]!;
}
