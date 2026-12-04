import { excerptOf, formatDate } from './dates.ts';

test('dates read as in the old blogs', () => {
  expect(formatDate(new Date('2026-03-03T07:59:58Z'))).toBe('March 3, 2026');
});

test('excerpts are plain text cut at a word', () => {
  expect(excerptOf('**XX Exchange** update: see [the forum](https://forum.xx.network/).\n\n- one')).toBe('XX Exchange update: see the forum. one');
  expect(excerptOf('word '.repeat(80), 20)).toBe('word word word word…');
});
