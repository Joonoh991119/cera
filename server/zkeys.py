# SPDX-License-Identifier: MIT
"""Stacking keys (`index`): check a key, make keys that sort above a given key, and put elements in the order their keys give.

Every element on a board carries an `index` string; the editor draws elements in plain string order of these keys and
re-uses them when a person later moves something in front or behind. So a key Cera writes must have the shape the editor
accepts, otherwise the tab throws away the order. That shape:

    key      = integer part + optional fraction
    integer  = one head letter + a run of base-62 digits ("0-9A-Za-z")
               head 'a'..'z' -> 1..26 digits (zero and up), head 'Z'..'A' -> 1..26 digits (below zero)
    fraction = base-62 digits that do not end in '0'
    "A" followed by exactly 26 zeros (no fraction) is reserved and never valid.

Cera only ever puts new elements on top, so to write it needs two things: `is_valid_key` and `keys_after(top, n)`.
Here every integer part is read as one whole number (its *rank*): ranks run without gaps from the lowest 'A…' part
through 'Z0'..'Zz' (-62..-1) and 'a0'..'az' (0..61) up to the highest 'z…' part. The n keys after a key are just the
integer parts of the next n ranks, so they carry no fraction and get no longer than they must. Only above the very last
integer part do they go on in the fraction (raising its last digit), so a board that starts there still takes new elements.

Reading is the other half. Elements are kept in the order they arrived, but people move things in front and behind, which
only changes the key. A tab that loads a list takes the list order as the stacking order and rewrites every key that
disagrees with it, so whatever hands a whole board to a tab or a file must hand it in key order: `stack_order(elements)`.

Standard library only; Python 3.9.
"""
from __future__ import annotations

from bisect import bisect_right
from typing import List, Optional

DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
BASE = len(DIGITS)
_VALUE = {c: i for i, c in enumerate(DIGITS)}
MAX_WIDTH = 26


def _bands():
    """[(lowest rank, head, digit count)] from the lowest head 'A' to the highest 'z', sorted by rank."""
    up, low, below = [], 0, 0
    for i in range(MAX_WIDTH):
        width = i + 1
        up.append((low, chr(ord("a") + i), width))
        low += BASE ** width
        below -= BASE ** width
        up.insert(0, (below, chr(ord("Z") - i), width))
    return up, low


BANDS, RANK_END = _bands()               # RANK_END: one past the highest rank ('z' + 26 'z' digits)
_LOWS = [b[0] for b in BANDS]
_BY_HEAD = {head: (low, width) for low, head, width in BANDS}
RANK_RESERVED = BANDS[0][0]              # "A" + 26 zeros


def _rank(head: str, digits: str) -> int:
    low, _ = _BY_HEAD[head]
    n = 0
    for c in digits:
        n = n * BASE + _VALUE[c]
    return low + n


def _split(key) -> Optional[tuple]:
    """(head, digits, fraction) of a well-formed key, else None."""
    if not isinstance(key, str) or not key or key[0] not in _BY_HEAD:
        return None
    width = _BY_HEAD[key[0]][1]
    digits, frac = key[1:1 + width], key[1 + width:]
    if len(digits) < width or any(c not in _VALUE for c in key[1:]) or frac.endswith("0"):
        return None
    if not frac and _rank(key[0], digits) == RANK_RESERVED:
        return None
    return key[0], digits, frac


def is_valid_key(key) -> bool:
    """True if the editor can take this key as an element's index."""
    return _split(key) is not None


def _encode(rank: int) -> str:
    low, head, width = BANDS[bisect_right(_LOWS, rank) - 1]
    n, out = rank - low, []
    for _ in range(width):
        n, d = divmod(n, BASE)
        out.append(DIGITS[d])
    return head + "".join(reversed(out))


def _after_by_fraction(base: str, n: int) -> List[str]:
    """n keys above `base` that keep its integer part. Each step raises the fraction's last digit by one; when there is no fraction
    yet or its last digit is already 'z', it appends '1' instead. Every step sorts above the one before, never ends in '0', and the
    key grows by one character only every 61 steps."""
    frac = _split(base)[2]
    out, k = [], base
    for _ in range(n):
        k = k[:-1] + DIGITS[_VALUE[k[-1]] + 1] if frac and k[-1] != "z" else k + "1"
        frac = True
        out.append(k)
    return out


def keys_after(top: Optional[str], n: int) -> List[str]:
    """n keys in ascending order, all above `top` (None = an empty board: the keys start at 'a0').
    Whole integer parts come first; only past the very last one ('z' + 26 'z') do keys go on in the fraction.
    ValueError for a malformed `top` or a negative n."""
    if n < 0:
        raise ValueError("n must be >= 0")
    if top is None:
        start = 0
    else:
        parts = _split(top)
        if parts is None:
            raise ValueError("not a valid index key: %r" % (top,))
        start = _rank(parts[0], parts[1]) + 1   # the next integer part is above the key whatever its fraction
    whole = max(0, min(n, RANK_END - start))
    keys = [_encode(r) for r in range(start, start + whole)]
    if whole < n:   # integer parts used up (a board can arrive like that from an imported file)
        keys += _after_by_fraction(keys[-1] if keys else top, n - whole)
    return keys


def stack_order(elements) -> list:
    """The elements bottom to top, as open tabs draw them: by key in plain string order, and two elements with the same key by id
    (tabs settle that tie by id, so the list must too). An element whose key is missing or malformed has no place of its own yet:
    those go on top, in the order given — a tab that loads the list gives them the next keys above the largest one, which is also
    what `agentkit` counts on when it picks a key for something new. Returns a new list of the same objects; the input is not changed."""
    keyed, rest = [], []
    for pos, e in enumerate(elements):
        key = e.get("index") if isinstance(e, dict) else None
        if is_valid_key(key):
            keyed.append((key, str(e.get("id") or ""), pos, e))
        else:
            rest.append(e)
    keyed.sort(key=lambda r: r[:3])
    return [r[3] for r in keyed] + rest
