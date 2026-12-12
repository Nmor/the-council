#!/usr/bin/env python3
"""Read one Markdown plan section without flooding an agent's context.

Size budget: 4 KB.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

HEADING = re.compile(r'^(#{1,6})[ \t]+(.+?)[ \t]*$')
FENCE = re.compile(r'^ {0,3}(`{3,}|~{3,})')


def section(text: str, title: str) -> str:
    """Return one exact titled section, including its nested headings."""
    wanted = title.lstrip('#').strip()
    headings: list[tuple[int, int, str]] = []
    fence = ''
    offset = 0
    for line in text.splitlines(keepends=True):
        marker = FENCE.match(line)
        if marker:
            token = marker.group(1)
            if not fence:
                fence = token
            elif token[0] == fence[0] and len(token) >= len(fence) and not line[marker.end():].strip():
                fence = ''
        elif not fence:
            match = HEADING.match(line.rstrip('\r\n'))
            if match:
                name = re.sub(r'[ \t]+#+[ \t]*$', '', match.group(2))
                headings.append((offset, len(match.group(1)), name))
        offset += len(line)
    matches = [row for row in headings if row[2] == wanted]
    if len(matches) != 1:
        raise ValueError(f'Expected one exact heading, found {len(matches)}: {wanted}')
    start, level, _title = matches[0]
    end = next((pos for pos, depth, _name in headings if pos > start and depth <= level), len(text))
    return text[start:end]


def bounded_read(path: Path, title: str, offset: int = 0, max_bytes: int = 8192) -> bytes:
    """Bound the complete JSON response, including escaping and continuation metadata."""
    if not 512 <= max_bytes <= 16384:
        raise ValueError('max-bytes must be between 512 and 16384')
    content = section(path.read_text(encoding='utf-8'), title)
    if not 0 <= offset <= len(content):
        raise ValueError('offset is outside the selected section')

    def encode(length: int) -> bytes:
        end = offset + length
        return (json.dumps({
            'heading': title, 'offset': offset,
            'next_offset': end if end < len(content) else None,
            'text': content[offset:end],
        }, ensure_ascii=False) + '\n').encode('utf-8')

    low, high = 0, len(content) - offset
    if len(encode(0)) > max_bytes:
        raise ValueError('heading metadata exceeds the output budget')
    # next_offset becomes null at EOF; check that shorter representation first.
    whole = encode(high)
    if len(whole) <= max_bytes:
        return whole
    while low < high:
        middle = (low + high + 1) // 2
        if len(encode(middle)) <= max_bytes:
            low = middle
        else:
            high = middle - 1
    if low == 0 and offset < len(content):
        raise ValueError('output budget cannot fit the next character')
    return encode(low)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('plan', type=Path)
    parser.add_argument('--heading', required=True)
    parser.add_argument('--offset', type=int, default=0)
    parser.add_argument('--max-bytes', type=int, default=8192)
    args = parser.parse_args()
    try:
        payload = bounded_read(args.plan, args.heading, args.offset, args.max_bytes)
    except (OSError, ValueError) as error:
        parser.exit(2, f'plan-context: {error}\n')
    # Write bytes so the measured UTF-8 bound also holds on Windows consoles.
    if sys.stdout.buffer.write(payload) != len(payload):
        raise OSError('Incomplete plan-context output')


if __name__ == '__main__':
    main()
