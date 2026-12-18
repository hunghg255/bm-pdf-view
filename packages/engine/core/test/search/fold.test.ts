import { describe, expect, test } from 'vitest';
import { foldText, toOriginalRange } from '../../src/shared';

describe('foldText', () => {
  test('lowercases and maps 1:1 for plain ASCII', () => {
    const f = foldText('Hello World');
    expect(f.folded).toBe('hello world');
    expect(Array.from(f.map)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  test('strips diacritics by default', () => {
    const f = foldText('Café');
    expect(f.folded).toBe('cafe');
    expect(Array.from(f.map)).toEqual([0, 1, 2, 3]);
  });

  test('keepMarks preserves combining marks (decomposed)', () => {
    const f = foldText('Café', { keepMarks: true });
    expect(f.folded).toBe('café');
    // Both the base letter and the mark come from the precomposed é.
    expect(f.map[3]).toBe(3);
    expect(f.map[4]).toBe(3);
  });

  test('keepCase preserves case', () => {
    expect(foldText('Hello', { keepCase: true }).folded).toBe('Hello');
  });

  test('expands ligatures with a shared origin index', () => {
    const f = foldText('ﬁle'); // ﬁle
    expect(f.folded).toBe('file');
    expect(Array.from(f.map)).toEqual([0, 0, 1, 2]);
  });

  test('folds ß to ss', () => {
    expect(foldText('straße').folded).toBe('strasse');
  });

  test('folds final sigma to sigma', () => {
    expect(foldText('ς').folded).toBe(foldText('σ').folded);
  });

  test('collapses whitespace runs to a single space', () => {
    const f = foldText('foo \n\t bar');
    expect(f.folded).toBe('foo bar');
    // The collapsed space maps to the first whitespace char of the run.
    expect(f.map[3]).toBe(3);
    expect(f.map[4]).toBe(7); // 'b'
  });

  test('collapses whitespace born from decomposition', () => {
    // U+00A8 diaeresis decomposes to space + combining mark.
    const f = foldText('a ¨ b');
    expect(f.folded).toBe('a b');
  });

  test('dropWhitespace removes whitespace and keeps the map on the letters', () => {
    const f = foldText('i n\tv\noice', { dropWhitespace: true });
    expect(f.folded).toBe('invoice');
    expect(Array.from(f.map)).toEqual([0, 2, 4, 6, 7, 8, 9]);
  });

  test('dropWhitespace also drops whitespace born from decomposition', () => {
    const f = foldText('a ¨ b', { dropWhitespace: true });
    expect(f.folded).toBe('ab');
  });

  test('folds compatibility forms', () => {
    expect(foldText('²').folded).toBe('2'); // superscript two
  });

  test('preserves astral code points with paired mapping', () => {
    const f = foldText('\u{1F600}x'); // 😀x
    expect(f.folded).toBe('\u{1F600}x');
    expect(Array.from(f.map)).toEqual([0, 0, 2]);
  });

  test('ignores invisible characters, so a match runs across them', () => {
    // Soft hyphen, zero-width space, word joiner, a left-to-right mark.
    const f = foldText('Veri\u00ADta\u200Bse\u2060ru\u200Em');
    expect(f.folded).toBe('veritaserum');
    expect(Array.from(f.map)).toEqual([0, 1, 2, 3, 5, 6, 8, 9, 11, 12, 14]);
  });

  test('ignores U+FEFF rather than reading it as a space', () => {
    // JavaScript's `\s` includes `U+FEFF`.
    expect(foldText('a\uFEFFb').folded).toBe('ab');
  });

  test('ignores control codes and noncharacters, but not tab or line breaks', () => {
    expect(foldText('a\u0007b\uFFFEc\u{1FFFF}d').folded).toBe('abcd');
    expect(foldText('a\tb\nc\rd').folded).toBe('a b c d');
  });

  test('an invisible character between spaces leaves one space', () => {
    expect(foldText('a \u200B b').folded).toBe('a b');
  });

  test('empty input folds to empty', () => {
    const f = foldText('');
    expect(f.folded).toBe('');
    expect(f.map.length).toBe(0);
  });

  test('printable ASCII and spaces fold as the general path folds them', () => {
    // The general path, code point by code point (what the ASCII shortcut skips).
    const reference = (original: string, options: Parameters<typeof foldText>[1] = {}) => {
      let folded = '';
      const map: number[] = [];
      let lastWasSpace = false;
      let index = 0;
      for (const cp of original) {
        if (/^(?![\t\n\v\f\r])[\p{Cf}\p{Cc}\p{Noncharacter_Code_Point}]$/u.test(cp)) {
          index += cp.length;
          continue;
        }
        let piece = /\s/.test(cp) ? ' ' : cp.normalize('NFKD');
        if (piece !== ' ') {
          if (!options.keepMarks) piece = piece.replace(/\p{M}/gu, '');
          if (!options.keepCase) piece = piece.toUpperCase().toLowerCase();
        }
        for (let at = 0; at < piece.length; at++) {
          const unit = piece[at]!;
          if (/\s/.test(unit)) {
            if (options.dropWhitespace || lastWasSpace) continue;
            folded += ' ';
            lastWasSpace = true;
          } else {
            folded += unit;
            lastWasSpace = false;
          }
          map.push(index);
        }
        index += cp.length;
      }
      return { folded, map };
    };
    const pool = [
      ...Array.from({ length: 128 }, (_, code) => String.fromCharCode(code)),
      'é', 'ﬁ', 'ß', 'İ', '\u00a0', '\u00a8', '\u200b', '\ufeff', '\ud800', '😀', 'ệ', '²', '\u0301',
    ];
    let seed = 1;
    const next = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const options = [{}, { keepCase: true }, { keepMarks: true }, { dropWhitespace: true }];
    for (let round = 0; round < 2000; round++) {
      let text = '';
      for (let length = Math.floor(next() * 30); length > 0; length--) {
        text += pool[Math.floor(next() * pool.length)];
      }
      for (const option of options) {
        const expected = reference(text, option);
        const actual = foldText(text, option);
        expect(actual.folded).toBe(expected.folded);
        expect(Array.from(actual.map)).toEqual(expected.map);
      }
    }
  });
});

describe('toOriginalRange', () => {
  test('maps a folded range back to original code units', () => {
    const f = foldText('Hello World');
    expect(toOriginalRange(f, 6, 5)).toEqual({ start: 6, count: 5 });
  });

  test('a hit inside a ligature covers the whole original char', () => {
    const f = foldText('ﬁle'); // folded "file"
    expect(toOriginalRange(f, 0, 2)).toEqual({ start: 0, count: 1 }); // "fi" → ﬁ
    expect(toOriginalRange(f, 0, 4)).toEqual({ start: 0, count: 3 }); // whole word
  });

  test('a range across collapsed whitespace spans the raw whitespace', () => {
    const f = foldText('hello\n   world');
    // folded "hello world" — the full match must cover all 14 original units.
    expect(toOriginalRange(f, 0, 11)).toEqual({ start: 0, count: 14 });
  });

  test('never splits a surrogate pair', () => {
    const f = foldText('\u{1F600}'); // one astral char, two folded units
    expect(toOriginalRange(f, 0, 1)).toEqual({ start: 0, count: 2 });
  });
});
