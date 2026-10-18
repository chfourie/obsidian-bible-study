import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  HUMILITY_BOOK,
  installHumilityBook,
  uninstallHumilityBook,
} from '../../tests/fixtures/humility-book'
import { parseReference } from './parse-reference'
import { makeVerseId } from './verse-id'

const john = (chapter: number, verse: number) => makeVerseId(43, chapter, verse)

describe('parseReference — single verse', () => {
  it('parses John 15:4 to a normalized reference', () => {
    expect(parseReference('John 15:4')).toEqual({
      reference: {
        book: 43,
        ranges: [{ startId: john(15, 4), endId: john(15, 4) }],
      },
      translation: null,
      display: null,
      pinnedAnchor: false,
      local: false,
      invalidTokens: [],
      highlights: [],
      underlines: [],
      excerpt: [],
    })
  })

  it('rejects an unknown book', () => {
    expect(parseReference('Johnny 15:4')).toBeNull()
  })

  it('rejects an out-of-range chapter', () => {
    expect(parseReference('John 22:1')).toBeNull()
  })

  it('rejects an out-of-range verse', () => {
    expect(parseReference('John 15:28')).toBeNull()
  })

  it('parses a whole-book reference', () => {
    expect(parseReference('John')?.reference).toEqual({
      book: 43,
      ranges: [{ startId: john(1, 1), endId: john(21, 25) }],
    })
  })

  it('rejects empty and malformed input', () => {
    expect(parseReference('')).toBeNull()
    expect(parseReference('15:4')).toBeNull()
    expect(parseReference('John :4')).toBeNull()
    expect(parseReference('John 15:')).toBeNull()
    expect(parseReference('John 15:4:6')).toBeNull()
    expect(parseReference('John fifteen:4')).toBeNull()
  })
})

describe('parseReference — verse forms', () => {
  it('parses an intra-chapter range', () => {
    expect(parseReference('John 15:1-17')?.reference).toEqual({
      book: 43,
      ranges: [{ startId: john(15, 1), endId: john(15, 17) }],
    })
  })

  it('parses a whole chapter', () => {
    expect(parseReference('John 15')?.reference).toEqual({
      book: 43,
      ranges: [{ startId: john(15, 1), endId: john(15, 27) }],
    })
  })

  it('rejects an out-of-range whole chapter', () => {
    expect(parseReference('John 22')).toBeNull()
  })

  it('parses a cross-chapter range', () => {
    expect(parseReference('John 15:26-16:4')?.reference).toEqual({
      book: 43,
      ranges: [{ startId: john(15, 26), endId: john(16, 4) }],
    })
  })

  it('parses comma lists', () => {
    expect(parseReference('John 15:4,7')?.reference).toEqual({
      book: 43,
      ranges: [
        { startId: john(15, 4), endId: john(15, 4) },
        { startId: john(15, 7), endId: john(15, 7) },
      ],
    })
    expect(parseReference('John 15:4-6,9')?.reference).toEqual({
      book: 43,
      ranges: [
        { startId: john(15, 4), endId: john(15, 6) },
        { startId: john(15, 9), endId: john(15, 9) },
      ],
    })
  })

  it('normalizes comma lists: sorted, duplicates and overlaps merged', () => {
    expect(parseReference('John 15:9,4-6')?.reference).toEqual({
      book: 43,
      ranges: [
        { startId: john(15, 4), endId: john(15, 6) },
        { startId: john(15, 9), endId: john(15, 9) },
      ],
    })
    expect(parseReference('John 15:4-6,5-9')?.reference).toEqual({
      book: 43,
      ranges: [{ startId: john(15, 4), endId: john(15, 9) }],
    })
    expect(parseReference('John 15:4,5')?.reference).toEqual({
      book: 43,
      ranges: [{ startId: john(15, 4), endId: john(15, 5) }],
    })
  })

  it('rejects reversed ranges', () => {
    expect(parseReference('John 15:17-1')).toBeNull()
    expect(parseReference('John 16:4-15:26')).toBeNull()
  })

  it('parses a chapter range', () => {
    expect(parseReference('John 2-3')?.reference).toEqual({
      book: 43,
      ranges: [{ startId: john(2, 1), endId: john(3, 36) }],
    })
  })

  it('parses a comma list of chapters', () => {
    expect(parseReference('John 2,3')?.reference).toEqual({
      book: 43,
      ranges: [{ startId: john(2, 1), endId: john(3, 36) }],
    })
    expect(parseReference('John 2, 3')?.reference).toEqual({
      book: 43,
      ranges: [{ startId: john(2, 1), endId: john(3, 36) }],
    })
  })

  it('parses a mixed chapter and verse list', () => {
    expect(parseReference('John 2, 4:5-8')?.reference).toEqual({
      book: 43,
      ranges: [
        { startId: john(2, 1), endId: john(2, 25) },
        { startId: john(4, 5), endId: john(4, 8) },
      ],
    })
  })

  it('rejects an out-of-range or reversed chapter range', () => {
    expect(parseReference('John 2-99')).toBeNull()
    expect(parseReference('John 3-2')).toBeNull()
  })

  it('rejects comma lists with invalid members', () => {
    expect(parseReference('John 15:4,28')).toBeNull()
    expect(parseReference('John 15:4,')).toBeNull()
  })
})

describe('parseReference — single-chapter books', () => {
  const jude = (verse: number) => makeVerseId(65, 1, verse)

  it('parses a bare verse number as a verse in the only chapter', () => {
    expect(parseReference('Jude 3')?.reference).toEqual({
      book: 65,
      ranges: [{ startId: jude(3), endId: jude(3) }],
    })
    expect(parseReference('Obadiah 21')?.reference).toEqual({
      book: 31,
      ranges: [{ startId: makeVerseId(31, 1, 21), endId: makeVerseId(31, 1, 21) }],
    })
    expect(parseReference('Philemon 6')?.reference).toEqual({
      book: 57,
      ranges: [{ startId: makeVerseId(57, 1, 6), endId: makeVerseId(57, 1, 6) }],
    })
  })

  it('parses bare verse ranges and comma lists', () => {
    expect(parseReference('Jude 3-5')?.reference).toEqual({
      book: 65,
      ranges: [{ startId: jude(3), endId: jude(5) }],
    })
    expect(parseReference('Jude 3,5')?.reference).toEqual({
      book: 65,
      ranges: [
        { startId: jude(3), endId: jude(3) },
        { startId: jude(5), endId: jude(5) },
      ],
    })
  })

  it('still accepts the explicit chapter form', () => {
    expect(parseReference('Jude 1:3')?.reference).toEqual({
      book: 65,
      ranges: [{ startId: jude(3), endId: jude(3) }],
    })
  })

  it('rejects out-of-range verses and chapters', () => {
    expect(parseReference('Jude 26')).toBeNull()
    expect(parseReference('Jude 2:1')).toBeNull()
  })
})

describe('parseReference — book name forms', () => {
  it('parses multi-word book names', () => {
    expect(parseReference('Song of Solomon 2:1')?.reference.book).toBe(22)
    expect(parseReference('1 Samuel 3:10')?.reference.book).toBe(9)
    expect(parseReference('2 Kings 2:11')?.reference.book).toBe(12)
  })

  it('parses abbreviations with an optional trailing period', () => {
    expect(parseReference('Gen. 1:1')?.reference.book).toBe(1)
    expect(parseReference('Jhn 3:16')?.reference.book).toBe(43)
    expect(parseReference('1Jn 1:9')?.reference.book).toBe(62)
    expect(parseReference('1 Jn 1:9')?.reference.book).toBe(62)
  })

  it('matches book names case-insensitively', () => {
    expect(parseReference('john 15:4')?.reference.book).toBe(43)
    expect(parseReference('SONG OF SOLOMON 2:1')?.reference.book).toBe(22)
  })
})

describe('parseReference — option tokens', () => {
  const options = { translationIds: ['nkjv', 'web', 'kjv'] }

  it('parses a translation token', () => {
    const parsed = parseReference('John 15:4 nkjv', options)
    expect(parsed?.translation).toBe('nkjv')
    expect(parsed?.display).toBeNull()
    expect(parsed?.invalidTokens).toEqual([])
  })

  it('parses translation and display keyword in any order', () => {
    const first = parseReference('John 15:4 nkjv block', options)
    expect(first?.translation).toBe('nkjv')
    expect(first?.display).toBe('block')

    const second = parseReference('John 15:4 inline web', options)
    expect(second?.translation).toBe('web')
    expect(second?.display).toBe('inline')
  })

  it('matches option tokens case-insensitively', () => {
    const parsed = parseReference('John 15:4 NKJV Inline', options)
    expect(parsed?.translation).toBe('nkjv')
    expect(parsed?.display).toBe('inline')
  })

  it('flags unknown tokens as invalid and keeps the reference valid', () => {
    const parsed = parseReference('John 15:4 bogus', options)
    expect(parsed?.reference.book).toBe(43)
    expect(parsed?.translation).toBeNull()
    expect(parsed?.invalidTokens).toEqual([
      { text: 'bogus', start: 10, end: 15 },
    ])
  })

  it('keeps the first valid token when duplicates or conflicts follow', () => {
    const duplicated = parseReference('John 15:4 nkjv web', options)
    expect(duplicated?.translation).toBe('nkjv')
    expect(duplicated?.invalidTokens).toEqual([
      { text: 'web', start: 15, end: 18 },
    ])

    const conflicting = parseReference('John 15:4 block inline', options)
    expect(conflicting?.display).toBe('block')
    expect(conflicting?.invalidTokens).toEqual([
      { text: 'inline', start: 16, end: 22 },
    ])
  })

  it('flags the retired flow keyword as invalid', () => {
    const parsed = parseReference('John 15:4 block flow', options)
    expect(parsed?.display).toBe('block')
    expect(parsed?.invalidTokens).toEqual([
      { text: 'flow', start: 16, end: 20 },
    ])
  })

  it('treats every non-keyword token as invalid when no translations are known', () => {
    const parsed = parseReference('John 15:4 nkjv')
    expect(parsed?.translation).toBeNull()
    expect(parsed?.invalidTokens).toEqual([
      { text: 'nkjv', start: 10, end: 14 },
    ])
  })
})

describe('parseReference — anchor option', () => {
  const options = { translationIds: ['nkjv'] }

  it('marks a reference carrying anchor as pinned, leaving no invalid token', () => {
    const parsed = parseReference('John 15 anchor', options)
    expect(parsed?.pinnedAnchor).toBe(true)
    expect(parsed?.invalidTokens).toEqual([])
  })

  it('leaves a reference without anchor unpinned', () => {
    expect(parseReference('John 15', options)?.pinnedAnchor).toBe(false)
    expect(parseReference('John 15 nkjv block', options)?.pinnedAnchor).toBe(false)
  })

  it('matches anchor case-insensitively', () => {
    expect(parseReference('John 15 Anchor', options)?.pinnedAnchor).toBe(true)
    expect(parseReference('John 15 ANCHOR', options)?.pinnedAnchor).toBe(true)
  })

  it('accepts anchor in any position among the option tokens', () => {
    const leading = parseReference('John 15 anchor nkjv block', options)
    expect(leading?.pinnedAnchor).toBe(true)
    expect(leading?.translation).toBe('nkjv')
    expect(leading?.display).toBe('block')
    expect(leading?.invalidTokens).toEqual([])

    const trailing = parseReference('John 15 block anchor', options)
    expect(trailing?.pinnedAnchor).toBe(true)
    expect(trailing?.display).toBe('block')
    expect(trailing?.invalidTokens).toEqual([])
  })

  it('flags a repeated anchor as an invalid token and stays pinned', () => {
    const parsed = parseReference('John 15 anchor Anchor', options)
    expect(parsed?.pinnedAnchor).toBe(true)
    expect(parsed?.invalidTokens).toEqual([
      { text: 'Anchor', start: 15, end: 21 },
    ])
  })

  it('pins a whole-book reference and a whole-chapter reference', () => {
    expect(parseReference('John anchor', options)?.pinnedAnchor).toBe(true)
    expect(parseReference('John 15 anchor', options)?.pinnedAnchor).toBe(true)
  })

  it('takes option tokens after a bare book once one of them classifies', () => {
    const pinned = parseReference('John anchor block', options)
    expect(pinned?.reference.ranges).toEqual([
      { startId: john(1, 1), endId: john(21, 25) },
    ])
    expect(pinned?.pinnedAnchor).toBe(true)
    expect(pinned?.display).toBe('block')
    expect(parseReference('John nkjv', options)?.translation).toBe('nkjv')
  })

  it('highlights the tokens after a bare book that do not classify', () => {
    const trailing = parseReference('John anchor bogus', options)
    expect(trailing?.pinnedAnchor).toBe(true)
    expect(trailing?.invalidTokens).toEqual([
      { text: 'bogus', start: 12, end: 17 },
    ])

    const leading = parseReference('John foo anchor', options)
    expect(leading?.pinnedAnchor).toBe(true)
    expect(leading?.invalidTokens).toEqual([{ text: 'foo', start: 5, end: 8 }])

    const repeated = parseReference('John anchor anchor', options)
    expect(repeated?.pinnedAnchor).toBe(true)
    expect(repeated?.invalidTokens).toEqual([
      { text: 'anchor', start: 12, end: 18 },
    ])
  })

  it('leaves a bare book whose every token is unclassified as plain text', () => {
    expect(parseReference('Mark Twain', options)).toBeNull()
    expect(parseReference('John bogus nonsense', options)).toBeNull()
  })

  it('never pins an invalid reference', () => {
    expect(parseReference('John 99 anchor', options)).toBeNull()
    expect(parseReference('Johnny 15 anchor', options)).toBeNull()
  })
})

describe('parseReference — local option', () => {
  const options = { translationIds: ['nkjv'] }

  it('marks a reference carrying local, leaving no invalid token', () => {
    const parsed = parseReference('John 15:4 local', options)
    expect(parsed?.local).toBe(true)
    expect(parsed?.invalidTokens).toEqual([])
  })

  it('leaves a reference without local unmarked', () => {
    expect(parseReference('John 15:4 nkjv anchor', options)?.local).toBe(false)
  })

  it('matches local case-insensitively in any position among the option tokens', () => {
    const parsed = parseReference('John 15 LOCAL nkjv anchor block', options)
    expect(parsed?.local).toBe(true)
    expect(parsed?.pinnedAnchor).toBe(true)
    expect(parsed?.translation).toBe('nkjv')
    expect(parsed?.display).toBe('block')
    expect(parsed?.invalidTokens).toEqual([])
  })

  it('flags a repeated local as an invalid token and stays local', () => {
    const parsed = parseReference('John 15 local Local', options)
    expect(parsed?.local).toBe(true)
    expect(parsed?.invalidTokens).toEqual([
      { text: 'Local', start: 14, end: 19 },
    ])
  })

  it('takes local after a bare book as a whole-book reference', () => {
    const parsed = parseReference('John local', options)
    expect(parsed?.local).toBe(true)
    expect(parsed?.reference.ranges).toEqual([
      { startId: john(1, 1), endId: john(21, 25) },
    ])
  })
})

describe('parseReference — highlight cues', () => {
  const options = { translationIds: ['nkjv', 'web'] }

  const cue = (
    slot: number,
    startVerseId: number,
    startChar: number,
    endVerseId: number,
    endChar: number,
  ) => ({ slot, startVerseId, startChar, endVerseId, endChar })

  it('parses a canonical cue alongside the other option tokens', () => {
    const parsed = parseReference('John 15:1-16 nkjv block h1/5.4-5.25', options)

    expect(parsed?.translation).toBe('nkjv')
    expect(parsed?.display).toBe('block')
    expect(parsed?.highlights).toEqual([cue(1, john(15, 5), 4, john(15, 5), 25)])
    expect(parsed?.invalidTokens).toEqual([])
  })

  it('reads shorthand end offsets as the start verse', () => {
    expect(parseReference('John 15:1-16 h1/5.4-25')?.highlights).toEqual([
      cue(1, john(15, 5), 4, john(15, 5), 25),
    ])
  })

  it('parses a cue spanning several verses', () => {
    expect(parseReference('John 15:1-16 h2/7.0-9.12')?.highlights).toEqual([
      cue(2, john(15, 7), 0, john(15, 9), 12),
    ])
  })

  it('inherits the chapter from the reference', () => {
    expect(parseReference('John 16:1-6 h3/2.0-2.9')?.highlights).toEqual([
      cue(3, john(16, 2), 0, john(16, 2), 9),
    ])
  })

  it('parses chapter-qualified cues in cross-chapter references', () => {
    expect(
      parseReference('John 15:26-16:4 h1/16:2.10-16:2.20')?.highlights,
    ).toEqual([cue(1, john(16, 2), 10, john(16, 2), 20)])
  })

  it('keeps several cues in written order', () => {
    expect(parseReference('John 15:1-16 h2/7.0-9.12 h1/5.4-5.25')?.highlights)
      .toEqual([
        cue(2, john(15, 7), 0, john(15, 9), 12),
        cue(1, john(15, 5), 4, john(15, 5), 25),
      ])
  })

  it('matches the slot marker case-insensitively', () => {
    expect(parseReference('John 15:1-16 H5/5.4-25')?.highlights).toEqual([
      cue(5, john(15, 5), 4, john(15, 5), 25),
    ])
  })

  it('flags malformed cues as invalid tokens and keeps the reference valid', () => {
    const malformed = [
      'h0/5.4-25',
      'h6/5.4-25',
      'h1/5.4',
      'h1/5.25-5.4',
      'h1/5.4-5.4',
      'h1/five.4-25',
      'h1/9.4-5.25',
      'h1/5.4-25-30',
      'h1',
    ]

    for (const token of malformed) {
      const parsed = parseReference(`John 15:1-16 ${token}`)
      expect(parsed?.reference.book, token).toBe(43)
      expect(parsed?.highlights, token).toEqual([])
      expect(parsed?.invalidTokens.map((invalid) => invalid.text), token).toEqual(
        [token],
      )
    }
  })

  it('flags a repeated cue as an invalid token', () => {
    const parsed = parseReference('John 15:1-16 h1/5.4-25 h1/5.4-5.25')

    expect(parsed?.highlights).toEqual([cue(1, john(15, 5), 4, john(15, 5), 25)])
    expect(parsed?.invalidTokens.map((token) => token.text)).toEqual([
      'h1/5.4-5.25',
    ])
  })

  it('flags cues addressing verses outside the reference', () => {
    const parsed = parseReference('John 15:4-6 h1/9.0-9.5')

    expect(parsed?.highlights).toEqual([])
    expect(parsed?.invalidTokens.map((token) => token.text)).toEqual([
      'h1/9.0-9.5',
    ])
  })

  it('accepts a cue spanning a gap between the reference ranges', () => {
    expect(parseReference('John 15:4-6,9 h1/5.2-9.4')?.highlights).toEqual([
      cue(1, john(15, 5), 2, john(15, 9), 4),
    ])
  })

  it('flags cues addressing verses off the canonical grid', () => {
    const parsed = parseReference('John 15:1-16 h1/99.0-99.5')

    expect(parsed?.invalidTokens.map((token) => token.text)).toEqual([
      'h1/99.0-99.5',
    ])
  })
})

describe('parseReference — underline and excerpt cue families', () => {
  const cue = (
    slot: number,
    startVerseId: number,
    startChar: number,
    endVerseId: number,
    endChar: number,
  ) => ({ slot, startVerseId, startChar, endVerseId, endChar })

  const part = (
    startVerseId: number,
    startChar: number,
    endVerseId: number,
    endChar: number,
  ) => ({ startVerseId, startChar, endVerseId, endChar })

  it('parses an underline token into its slot with no invalid tokens', () => {
    const parsed = parseReference('John 3:16 u2/16.0-16.10')

    expect(parsed?.underlines).toEqual([cue(2, john(3, 16), 0, john(3, 16), 10)])
    expect(parsed?.highlights).toEqual([])
    expect(parsed?.invalidTokens).toEqual([])
  })

  it('parses an excerpt token into one part with no invalid tokens', () => {
    const parsed = parseReference('John 3:16 x/16.0-16.10')

    expect(parsed?.excerpt).toEqual([part(john(3, 16), 0, john(3, 16), 10)])
    expect(parsed?.highlights).toEqual([])
    expect(parsed?.invalidTokens).toEqual([])
  })

  it('keeps the three families apart in written order', () => {
    const parsed = parseReference(
      'John 15:1-16 nkjv x/9.0-9.8 u1/5.4-25 h2/7.0-9.12 u3/2.0-2.5 block',
      { translationIds: ['nkjv'] },
    )

    expect(parsed?.translation).toBe('nkjv')
    expect(parsed?.display).toBe('block')
    expect(parsed?.highlights).toEqual([cue(2, john(15, 7), 0, john(15, 9), 12)])
    expect(parsed?.underlines).toEqual([
      cue(1, john(15, 5), 4, john(15, 5), 25),
      cue(3, john(15, 2), 0, john(15, 2), 5),
    ])
    expect(parsed?.excerpt).toEqual([part(john(15, 9), 0, john(15, 9), 8)])
    expect(parsed?.invalidTokens).toEqual([])
  })

  it('flags malformed underline and excerpt tokens as invalid', () => {
    for (const token of ['u0/5.4-25', 'u6/5.4-25', 'x1/5.4-25', 'u/5.4-25']) {
      const parsed = parseReference(`John 15:1-16 ${token}`)
      expect(parsed?.reference.book, token).toBe(43)
      expect(parsed?.underlines, token).toEqual([])
      expect(parsed?.excerpt, token).toEqual([])
      expect(parsed?.invalidTokens.map((invalid) => invalid.text), token).toEqual(
        [token],
      )
    }
  })

  it('flags underline and excerpt tokens addressing verses outside the reference', () => {
    const parsed = parseReference('John 15:4-6 u1/9.0-9.5 x/9.0-9.5')

    expect(parsed?.underlines).toEqual([])
    expect(parsed?.excerpt).toEqual([])
    expect(parsed?.invalidTokens.map((token) => token.text)).toEqual([
      'u1/9.0-9.5',
      'x/9.0-9.5',
    ])
  })

  it('flags a repeated underline or excerpt token as invalid', () => {
    const parsed = parseReference(
      'John 15:1-16 u1/5.4-25 u1/5.4-5.25 x/7.0-9.12 x/7.0-9.12',
    )

    expect(parsed?.underlines).toEqual([cue(1, john(15, 5), 4, john(15, 5), 25)])
    expect(parsed?.excerpt).toEqual([part(john(15, 7), 0, john(15, 9), 12)])
    expect(parsed?.invalidTokens.map((token) => token.text)).toEqual([
      'u1/5.4-5.25',
      'x/7.0-9.12',
    ])
  })

  it('lets the same span carry a highlight, an underline and an excerpt part', () => {
    const parsed = parseReference('John 15:1-16 h1/5.4-25 u1/5.4-25 x/5.4-25')

    expect(parsed?.highlights).toHaveLength(1)
    expect(parsed?.underlines).toHaveLength(1)
    expect(parsed?.excerpt).toHaveLength(1)
    expect(parsed?.invalidTokens).toEqual([])
  })
})

describe('parseReference — installed books', () => {
  const paragraph = (chapter: number, atom: number) =>
    makeVerseId(HUMILITY_BOOK, chapter, atom)

  beforeEach(installHumilityBook)
  afterEach(uninstallHumilityBook)

  it('parses the scripture grammar over the book grid', () => {
    expect(parseReference('Humility 2:2')?.reference).toEqual({
      book: HUMILITY_BOOK,
      ranges: [{ startId: paragraph(2, 2), endId: paragraph(2, 2) }],
    })
    expect(parseReference('Humility 1:2-4')?.reference.ranges).toEqual([
      { startId: paragraph(1, 2), endId: paragraph(1, 4) },
    ])
    expect(parseReference('Humility 1:2,7')?.reference.ranges).toEqual([
      { startId: paragraph(1, 2), endId: paragraph(1, 2) },
      { startId: paragraph(1, 7), endId: paragraph(1, 7) },
    ])
    expect(parseReference('Humility 1:8-2:2')?.reference.ranges).toEqual([
      { startId: paragraph(1, 8), endId: paragraph(2, 2) },
    ])
  })

  it('parses a whole section and the whole book', () => {
    expect(parseReference('Humility 2')?.reference.ranges).toEqual([
      { startId: paragraph(2, 1), endId: paragraph(2, 6) },
    ])
    expect(parseReference('Humility')?.reference.ranges).toEqual([
      { startId: paragraph(0, 1), endId: paragraph(3, 3) },
    ])
  })

  it('addresses a special section by its chapter number', () => {
    expect(parseReference('Humility 0:3')?.reference.ranges).toEqual([
      { startId: paragraph(0, 3), endId: paragraph(0, 3) },
    ])
  })

  it('resolves name and abbreviation case-insensitively', () => {
    expect(parseReference('hum 2:2')?.reference.book).toBe(HUMILITY_BOOK)
    expect(parseReference('HUMILITY 2:2')?.reference.book).toBe(HUMILITY_BOOK)
  })

  it('rejects a paragraph or section past the table', () => {
    expect(parseReference('Humility 2:7')).toBeNull()
    expect(parseReference('Humility 9:1')).toBeNull()
  })

  it('becomes unknown again once the module is uninstalled', () => {
    uninstallHumilityBook()

    expect(parseReference('Humility 2:2')).toBeNull()
  })

  it('flags a translation id and the edition code as invalid tokens', () => {
    const parsed = parseReference('Humility 2:2 web HUM-M1895', {
      translationIds: ['web', 'nkjv'],
    })

    expect(parsed?.translation).toBeNull()
    expect(parsed?.invalidTokens.map((token) => token.text)).toEqual([
      'web',
      'HUM-M1895',
    ])
  })

  it('keeps display keywords and highlight cues working', () => {
    const parsed = parseReference('Humility 2:2 block h1/2.0-4', {
      translationIds: ['web'],
    })

    expect(parsed?.display).toBe('block')
    expect(parsed?.highlights).toEqual([
      {
        slot: 1,
        startVerseId: paragraph(2, 2),
        startChar: 0,
        endVerseId: paragraph(2, 2),
        endChar: 4,
      },
    ])
  })
})
