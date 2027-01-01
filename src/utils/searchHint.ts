/** Fork-local (docs/FORK.md): tells the client which people or labels in a query don't exist. */
export type Unmatched = Record<string, Record<string, string[]>>;

export function searchHint(unmatched: Unmatched | undefined): string {
  return Object.entries(unmatched ?? {})
    .flatMap(([kind, words]) =>
      Object.entries(words).map(
        ([word, close]) =>
          `\nNo ${kind} is called "${word}" in this library. ` +
          (close.length ? `Closest: ${close.join(", ")}.` : "Nothing is close to it.")
      )
    )
    .join("");
}
