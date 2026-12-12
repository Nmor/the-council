"""Regression tests for oversized plan lines and bounded recovery reads."""
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location('plan_context', ROOT / 'scripts/plan-context.py')
reader = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(reader)


class PlanContextTests(unittest.TestCase):
    def test_selects_section_with_children_but_not_fenced_headings(self):
        text = '# Plan\n## Active\nbody\n```md\n## Fake\n```\n### Child\nchild\n## Other\nprivate\n'
        self.assertEqual(reader.section(text, 'Active'),
                         '## Active\nbody\n```md\n## Fake\n```\n### Child\nchild\n')

    def test_literal_trailing_hash_is_part_of_the_heading(self):
        self.assertEqual(reader.section('## C#\nbody\n', 'C#'), '## C#\nbody\n')
        self.assertEqual(reader.section('## C# ##\nbody\n', 'C#'), '## C# ##\nbody\n')

    def test_missing_or_ambiguous_heading_is_refused(self):
        for text, title in [('# Plan\n', 'Missing'), ('## A\n## A\n', 'A')]:
            with self.subTest(text=text), self.assertRaises(ValueError):
                reader.section(text, title)

    def test_huge_line_is_bounded_and_continuations_reconstruct_exactly(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'plan.md'
            body = '## Active\n' + ('🙂"\\\t' * 4000) + '\n'
            original = '# Plan\n' + body + '## Other\nsecret\n'
            path.write_text(original, encoding='utf-8')
            offset = 0
            pieces = []
            while True:
                payload = reader.bounded_read(path, 'Active', offset, 1024)
                self.assertLessEqual(len(payload), 1024)
                value = json.loads(payload)
                self.assertEqual(value['offset'], offset)
                self.assertNotIn('secret', value['text'])
                pieces.append(value['text'])
                following = value['next_offset']
                if following is None:
                    break
                self.assertGreater(following, offset)
                offset = following
            self.assertEqual(''.join(pieces), body)
            self.assertEqual(path.read_text(encoding='utf-8'), original)

    def test_invalid_offsets_limits_and_oversized_metadata_are_refused(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'plan.md'
            path.write_text('## A\nbody\n', encoding='utf-8')
            for offset, limit in [(-1, 512), (100, 512), (0, 511), (0, 16385)]:
                with self.subTest(offset=offset, limit=limit), self.assertRaises(ValueError):
                    reader.bounded_read(path, 'A', offset, limit)
            title = 'x' * 600
            path.write_text(f'## {title}\nbody\n', encoding='utf-8')
            with self.assertRaises(ValueError):
                reader.bounded_read(path, title, max_bytes=512)


if __name__ == '__main__':
    unittest.main()
