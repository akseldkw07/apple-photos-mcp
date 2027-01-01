"""Fork-local (docs/FORK.md): forgiving person and label searches. Standard library only.

osxphotos matches both exactly, so "beach" finds nothing when Photos says "Beach", and "Sarah"
nothing when the person is "Sarah Smith". Capitals and accents are ignored here, and a word that
still matches nothing comes back with the closest existing ones instead of a bare zero.
"""

from __future__ import annotations

import difflib
import re
import unicodedata

MAX_SUGGESTIONS = 10


def _fold(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text)
    return "".join(c for c in decomposed if not unicodedata.combining(c)).casefold().strip()


def _suggest(term: str, folded: dict[str, list[str]]) -> list[str]:
    """Existing names sharing a whole word with `term`, then ones spelled like it."""
    words = set(re.findall(r"\w+", term))
    shared = [f for f in folded if words & set(re.findall(r"\w+", f))]
    shared.sort(key=lambda f: (-len(words & set(re.findall(r"\w+", f))), len(f), f))
    close = difflib.get_close_matches(term, folded, n=MAX_SUGGESTIONS, cutoff=0.7)
    ordered = list(dict.fromkeys([*shared, *close]))
    return [name for f in ordered for name in folded[f]][:MAX_SUGGESTIONS]


def resolve(wanted: list[str], known: list[str]) -> tuple[list[str], dict[str, list[str]]]:
    """(names to search for, {word that matches nothing: suggestions}). Unmatched words stay in
    the search, where they match nothing, so they never widen it."""
    folded: dict[str, list[str]] = {}
    for name in known:
        if name and name != "_UNKNOWN_":
            folded.setdefault(_fold(name), []).append(name)
    names: list[str] = []
    unmatched: dict[str, list[str]] = {}
    for word in wanted:
        found = folded.get(_fold(word))
        names.extend(found or [word])
        if not found:
            unmatched[word] = _suggest(_fold(word), folded)
    return list(dict.fromkeys(names)), unmatched


def resolve_query(args, db) -> dict[str, dict[str, list[str]]]:
    """Rewrites args.person and args.label to the library's own spelling; returns what's unmatched."""
    unmatched = {}
    for kind, known in (("person", lambda: db.persons), ("label", lambda: db.labels)):
        wanted = getattr(args, kind, None)
        if wanted:
            names, missing = resolve(wanted, list(known()))
            setattr(args, kind, names)
            if missing:
                unmatched[kind] = missing
    return unmatched
