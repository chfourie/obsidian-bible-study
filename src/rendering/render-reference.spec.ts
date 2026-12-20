import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  HUMILITY_BOOK,
  installHumilityBook,
  uninstallHumilityBook,
} from '../../tests/fixtures/humility-book'
import {
  ENOCH_BOOK,
  ENOCH_CHAPTER_5,
  enochPassageStore,
  installEnochBook,
  uninstallEnochBook,
} from '../../tests/fixtures/enoch-book'
import { makeVerseId } from '../reference'
import type { OccurrenceGroup } from '../vault-index'
import {
  verseSegments,
  ModulePassageSource,
  type Passage,
  type PassageSource,
} from './module-passage-source'
import {
  passageSelectionRange,
  VERSE_TEXT_CLASS,
} from './passage-selection'
import {
  buildReferenceRenderModel,
  type ReferenceRenderModel,
} from './reference-render-model'
import { renderReference, type ReferenceRenderDeps } from './render-reference'

const context = {
  knownTranslationIds: ['web', 'nkjv'],
  defaultTranslationId: 'web',
  pageBreaks: true,
}

const model = (text: string): ReferenceRenderModel => {
  const built = buildReferenceRenderModel(text, context)
  if (!built) throw new Error(`unparseable: ${text}`)
  return built
}

const passageOf = (...texts: string[]): Passage => ({
  status: 'ok',
  attribution: null,
  verses: texts.map((text, index) => ({
    verseId: 43015004 + index,
    segments: [{ text, redLetter: false }],
  })),
})

const setup = (passage: Passage | (() => Passage) = passageOf('Remain.')) => {
  const openReference = vi.fn()
  const fetchPassage = vi.fn(async () =>
    typeof passage === 'function' ? passage() : passage,
  )
  const passages: PassageSource = { passage: fetchPassage }
  const deps: ReferenceRenderDeps = { passages, openReference }
  const parent = document.createElement('p')
  return { parent, deps, openReference, fetchPassage }
}

beforeEach(() => {
  document.body.replaceChildren()
})

describe('renderReference chip', () => {
  it('renders a clickable chip with the normalized reference', async () => {
    const { parent, deps, openReference } = setup()

    await renderReference(parent, model('jhn 15:9,4-6'), deps)

    const chip = parent.querySelector('.scripture-study-chip')
    expect(chip?.textContent).toContain('John 15:4-6,9')
    chip?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(openReference).toHaveBeenCalledWith(
      expect.objectContaining({ referenceText: 'John 15:4-6,9' }),
      { newPane: false },
    )
  })

  it('asks for a new reader pane when the chip is Cmd/Ctrl-clicked', async () => {
    const { parent, deps, openReference } = setup()

    await renderReference(parent, model('John 15:4'), deps)

    const chip = parent.querySelector('.scripture-study-chip')
    chip?.dispatchEvent(new MouseEvent('click', { bubbles: true, metaKey: true }))
    expect(openReference).toHaveBeenCalledWith(expect.anything(), {
      newPane: true,
    })
  })

  it('shows a translation label only when explicitly specified', async () => {
    const { parent, deps } = setup()

    await renderReference(parent, model('John 15:4 nkjv'), deps)
    await renderReference(parent, model('John 15:9'), deps)

    const labels = parent.querySelectorAll('.scripture-study-chip-translation')
    expect([...labels].map((label) => label.textContent)).toEqual(['NKJV'])
  })

  it('opens the reader from the keyboard with Enter and Space', async () => {
    const { parent, deps, openReference } = setup()

    await renderReference(parent, model('John 15:4'), deps)

    const chip = parent.querySelector('.scripture-study-chip')
    chip?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    )
    chip?.dispatchEvent(
      new KeyboardEvent('keydown', { key: ' ', bubbles: true }),
    )
    chip?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'a', bubbles: true }),
    )
    expect(openReference).toHaveBeenCalledTimes(2)
  })

  it('renders a nav icon inside the chip', async () => {
    const { parent, deps } = setup()

    await renderReference(parent, model('John 15:4'), deps)

    expect(parent.querySelector('.scripture-study-chip-icon')).not.toBeNull()
  })

  it('labels a relative reference with its bracketed spec and the resolved tooltip', async () => {
    const { parent, deps, openReference } = setup()

    await renderReference(
      parent,
      { ...model('John 15:5'), relativeSpec: ':5' },
      deps,
    )

    const chip = parent.querySelector<HTMLElement>('.scripture-study-chip')
    expect(chip?.querySelector('.scripture-study-chip-ref')?.textContent).toBe(
      '[:5]',
    )
    expect(chip?.title).toBe('John 15:5')
    expect(chip?.querySelector('.scripture-study-chip-icon')).not.toBeNull()
    chip?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(openReference).toHaveBeenCalledWith(
      expect.objectContaining({ referenceText: 'John 15:5' }),
      { newPane: false },
    )
  })

  it('labels a relative Book reference with its spec over the citation', async () => {
    installHumilityBook()
    const { parent, deps } = setup()

    await renderReference(
      parent,
      { ...model('Humility 2:5'), relativeSpec: ':5' },
      deps,
    )

    const chip = parent.querySelector<HTMLElement>('.scripture-study-chip')
    expect(chip?.querySelector('.scripture-study-chip-ref')?.textContent).toBe(
      '[:5]',
    )
    expect(chip?.title).toContain('Humility')
    uninstallHumilityBook()
  })

  it('highlights invalid trailing tokens beside the chip', async () => {
    const { parent, deps } = setup()

    await renderReference(parent, model('John 15:4 bogus xyz'), deps)

    const tokens = parent.querySelectorAll('.scripture-study-invalid-token')
    expect([...tokens].map((token) => token.textContent)).toEqual([
      'bogus',
      'xyz',
    ])
  })

  it('renders no passage text in bare chip mode', async () => {
    const { parent, deps } = setup()

    await renderReference(parent, model('John 15:4'), deps)

    expect(parent.querySelector('.scripture-study-passage')).toBeNull()
  })

  it('keeps a whole-book chip as a chip, with no too-long message', async () => {
    const { parent, deps, fetchPassage } = setup()

    await renderReference(parent, model('John'), deps)

    expect(fetchPassage).not.toHaveBeenCalled()
    expect(parent.querySelector('.scripture-study-chip')?.textContent).toContain(
      'John',
    )
    expect(parent.querySelector('.scripture-study-too-long')).toBeNull()
    expect(parent.querySelector('.scripture-study-passage')).toBeNull()
  })
})

describe('renderReference inline', () => {
  it('renders the chip and the passage inside one block', async () => {
    const { parent, deps } = setup(passageOf('Remain in me, and I in you.'))

    await renderReference(parent, model('John 15:4 inline'), deps)

    const block = parent.querySelector(
      '.scripture-study-block.scripture-study-inline-block',
    )
    expect(block?.querySelector('.scripture-study-chip')).not.toBeNull()
    const passage = block?.querySelector('.scripture-study-passage')
    expect(passage?.textContent).toBe('Remain in me, and I in you.')
  })

  it('renders verses as one continuous run', async () => {
    const { parent, deps } = setup(passageOf('Remain in me.', 'I am the vine.'))

    await renderReference(parent, model('John 15:4-5 inline'), deps)

    const passage = parent.querySelector('.scripture-study-passage')
    expect(passage?.textContent).toBe('4Remain in me. 5I am the vine.')
    expect(passage?.querySelector('.scripture-study-verse-line')).toBeNull()
  })

  it('starts verses carrying line data on their own line and renders their breaks', async () => {
    const poetic: Passage = {
      status: 'ok',
      attribution: null,
      verses: [
        {
          verseId: 43015004,
          segments: [{ text: 'Prose verse.', redLetter: false }],
        },
        {
          verseId: 43015005,
          hasLineData: true,
          segments: [
            { text: 'First line, ', redLetter: false },
            { text: 'second line.', redLetter: false, lineBreakBefore: true },
          ],
        },
      ],
    }
    const { parent, deps } = setup(poetic)

    await renderReference(parent, model('John 15:4-5 inline'), deps)

    const passage = parent.querySelector('.scripture-study-passage')
    expect(passage?.querySelectorAll('br')).toHaveLength(2)
    expect(passage?.textContent).toBe('4Prose verse.5First line, second line.')
  })

  it('keeps verses without line data flowing as continuous text', async () => {
    const { parent, deps } = setup(passageOf('Remain in me.', 'I am the vine.'))

    await renderReference(parent, model('John 15:4-5 inline'), deps)

    const passage = parent.querySelector('.scripture-study-passage')
    expect(passage?.querySelectorAll('br')).toHaveLength(0)
  })

  it('starts every Psalms verse on a new line even without line data', async () => {
    const psalm: Passage = {
      status: 'ok',
      attribution: null,
      verses: [
        {
          verseId: 19023001,
          segments: [{ text: 'The LORD is my shepherd.', redLetter: false }],
        },
        {
          verseId: 19023002,
          segments: [{ text: 'He makes me lie down.', redLetter: false }],
        },
      ],
    }
    const { parent, deps } = setup(psalm)

    await renderReference(parent, model('Psalms 23:1-2 inline'), deps)

    const passage = parent.querySelector('.scripture-study-passage')
    expect(passage?.querySelectorAll('br')).toHaveLength(1)
  })

  it('renders indent depth and psalm headings in the inline run', async () => {
    const psalm: Passage = {
      status: 'ok',
      attribution: null,
      verses: [
        {
          verseId: 19023001,
          hasLineData: true,
          segments: [
            {
              text: 'A Psalm of David. ',
              redLetter: false,
              lineStart: true,
              psalmHeading: true,
            },
            {
              text: 'The LORD is my shepherd; ',
              redLetter: false,
              lineStart: true,
              lineBreakBefore: true,
              indent: 1,
            },
            {
              text: 'I shall not want.',
              redLetter: false,
              lineStart: true,
              lineBreakBefore: true,
              indent: 2,
            },
          ],
        },
      ],
    }
    const { parent, deps } = setup(psalm)

    await renderReference(parent, model('Psalms 23:1 inline'), deps)

    const passage = parent.querySelector('.scripture-study-passage')
    expect(
      passage?.querySelector('.scripture-study-psalm-heading')?.textContent,
    ).toBe('A Psalm of David. ')
    expect(
      passage?.querySelector('.scripture-study-indent-1')?.textContent,
    ).toBe('The LORD is my shepherd; ')
    expect(
      passage?.querySelector('.scripture-study-indent-2')?.textContent,
    ).toBe('I shall not want.')
    expect(passage?.querySelectorAll('br')).toHaveLength(2)
  })

  it('applies the indent class only to the segment starting its line', async () => {
    const poetic: Passage = {
      status: 'ok',
      attribution: null,
      verses: [
        {
          verseId: 19023002,
          hasLineData: true,
          segments: [
            {
              text: 'He makes me ',
              redLetter: false,
              lineStart: true,
              indent: 1,
            },
            { text: 'lie down', redLetter: false, indent: 1, strongs: ['H7257'] },
            { text: ' in green pastures.', redLetter: false, indent: 1 },
          ],
        },
      ],
    }
    const { parent, deps } = setup(poetic)

    await renderReference(parent, model('Psalms 23:2 inline'), deps)

    const indented = parent.querySelectorAll('.scripture-study-indent-1')
    expect([...indented].map((span) => span.textContent)).toEqual([
      'He makes me ',
    ])
  })

  it('shows a loading placeholder until the passage arrives', async () => {
    let resolvePassage: (passage: Passage) => void = () => {}
    const { parent, deps } = setup()
    deps.passages = {
      passage: () =>
        new Promise<Passage>((resolve) => {
          resolvePassage = resolve
        }),
    }

    const rendered = renderReference(parent, model('John 15:4 inline'), deps)

    const placeholder = parent.querySelector('.scripture-study-passage')
    expect(placeholder?.classList.contains('scripture-study-loading')).toBe(true)
    expect(placeholder?.textContent).toBe('Loading John 15:4…')

    resolvePassage(passageOf('Remain.'))
    await rendered
    expect(
      parent.querySelector('.scripture-study-passage')?.textContent,
    ).toBe('Remain.')
    expect(parent.querySelector('.scripture-study-loading')).toBeNull()
  })

  it('adds superscript verse numbers only for multi-verse references', async () => {
    const single = setup(passageOf('Remain.'))
    const multi = setup(passageOf('Remain.', 'I am the vine.'))

    await renderReference(single.parent, model('John 15:4 inline'), single.deps)
    await renderReference(
      multi.parent,
      model('John 15:4-5 inline'),
      multi.deps,
    )

    expect(single.parent.querySelectorAll('sup')).toHaveLength(0)
    const sups = multi.parent.querySelectorAll('sup.scripture-study-verse-number')
    expect([...sups].map((sup) => sup.textContent)).toEqual(['4', '5'])
  })

  it('marks red-letter segments with the red-letter class', async () => {
    const { parent, deps } = setup({
      status: 'ok',
      attribution: null,
      verses: [
        {
          verseId: 43015004,
          segments: [
            { text: 'He said, ', redLetter: false },
            { text: 'Remain in me.', redLetter: true },
          ],
        },
      ],
    })

    await renderReference(parent, model('John 15:4 inline'), deps)

    const red = parent.querySelector('.scripture-study-red-letter')
    expect(red?.textContent).toBe('Remain in me.')
  })

  it('marks supplied segments with the supplied class and keeps copy text clean', async () => {
    const { parent, deps } = setup({
      status: 'ok',
      attribution: null,
      verses: [
        {
          verseId: 40001001,
          segments: [
            { text: 'the', redLetter: false, supplied: true },
            { text: ' book of the genealogy', redLetter: false },
          ],
        },
      ],
    })

    await renderReference(parent, model('Matthew 1:1 inline'), deps)

    const supplied = parent.querySelector('.scripture-study-supplied')
    expect(supplied?.textContent).toBe('the')
    expect(parent.querySelector('.scripture-study-passage')?.textContent).toBe(
      'the book of the genealogy',
    )
  })

  it('paints 1:4’s supplied word, brackets and 2:2’s emended word by class, the copy text clean', async () => {
    const enoch = {
      status: 'ok' as const,
      attribution: null,
      verses: [
        {
          verseId: 40001001,
          segments: [
            { text: 'earth, ', redLetter: false },
            { text: 'even', redLetter: false, supplied: true },
            { text: ' on Mount Sinai, ', redLetter: false },
            { text: '[', redLetter: false, marks: true },
            { text: 'And appear from His camp', redLetter: false },
            { text: ']', redLetter: false, marks: true },
          ],
        },
        {
          verseId: 40001002,
          segments: [
            { text: '⌈', redLetter: false, marks: true },
            { text: 'how ', redLetter: false },
            { text: 'steadfast', redLetter: false, emended: true },
            { text: ' they are', redLetter: false },
            { text: '⌉', redLetter: false, marks: true },
          ],
        },
      ],
    }
    for (const display of ['inline', 'block']) {
      const { parent, deps } = setup(enoch)

      await renderReference(parent, model(`Matthew 1:1-2 ${display}`), deps)

      expect(
        [...parent.querySelectorAll('.scripture-study-supplied')].map((el) => el.textContent),
      ).toEqual(['even'])
      expect(
        [...parent.querySelectorAll('.scripture-study-marks')].map((el) => el.textContent),
      ).toEqual(['[', ']', '⌈', '⌉'])
      expect(
        [...parent.querySelectorAll('.scripture-study-emended')].map((el) => el.textContent),
      ).toEqual(['steadfast'])
      expect(parent.querySelector('.scripture-study-marks')?.hasAttribute('title')).toBe(false)
      expect(parent.querySelector('.scripture-study-passage')?.textContent).toContain(
        'earth, even on Mount Sinai, [And appear from His camp]',
      )
      expect(parent.querySelector('.scripture-study-passage')?.textContent).toContain(
        '⌈how steadfast they are⌉',
      )
    }
  })

  it('shows neither marker nor note body in the chip, inline or block', async () => {
    const noted = {
      status: 'ok' as const,
      attribution: null,
      verses: [
        {
          verseId: 40001001,
          segments: [
            { text: 'But ye have not been steadfast.', redLetter: false },
          ],
          footnotes: ['So Dillmann; the Ethiopic is corrupt here.'],
        },
      ],
    }
    for (const display of ['inline', 'block']) {
      const { parent, deps } = setup(noted)

      await renderReference(parent, model(`Matthew 1:1 ${display}`), deps)

      expect(
        parent.querySelector('.scripture-study-passage')?.textContent,
      ).toContain('But ye have not been steadfast.')
      expect(parent.textContent).not.toContain('Dillmann')
    }

    const { parent, deps } = setup(noted)
    await renderReference(parent, model('Matthew 1:1'), deps)

    const chip = parent.querySelector('.scripture-study-chip')
    expect(chip?.textContent).toBe('Matthew 1:1')
  })

  it('marks a segment both red-letter and supplied with both classes', async () => {
    const { parent, deps } = setup({
      status: 'ok',
      attribution: null,
      verses: [
        {
          verseId: 43015004,
          segments: [{ text: 'Me', redLetter: true, supplied: true }],
        },
      ],
    })

    await renderReference(parent, model('John 15:4 inline'), deps)

    const span = parent.querySelector('.scripture-study-red-letter')
    expect(span?.classList.contains('scripture-study-supplied')).toBe(true)
  })

  it('degrades to a muted unavailable line with a retry icon', async () => {
    const { parent, deps } = setup({ status: 'unavailable' })

    await renderReference(parent, model('John 15:4 nkjv inline'), deps)

    const unavailable = parent.querySelector('.scripture-study-unavailable')
    expect(unavailable?.textContent).toContain(
      'John 15:4 (NKJV) unavailable offline',
    )
    expect(unavailable?.querySelector('.scripture-study-retry')).not.toBeNull()
  })

  it('retries the passage when the retry icon is clicked', async () => {
    let available = false
    const { parent, deps } = setup(() =>
      available ? passageOf('Remain.') : { status: 'unavailable' },
    )

    await renderReference(parent, model('John 15:4 inline'), deps)
    available = true
    parent
      .querySelector('.scripture-study-retry')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await new Promise((resolve) => window.setTimeout(resolve, 0))

    expect(parent.querySelector('.scripture-study-passage')?.textContent).toBe(
      'Remain.',
    )
  })

  it('retries the passage from the keyboard', async () => {
    let available = false
    const { parent, deps } = setup(() =>
      available ? passageOf('Remain.') : { status: 'unavailable' },
    )

    await renderReference(parent, model('John 15:4 inline'), deps)
    available = true
    parent
      .querySelector('.scripture-study-retry')
      ?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      )
    await new Promise((resolve) => window.setTimeout(resolve, 0))

    expect(parent.querySelector('.scripture-study-passage')?.textContent).toBe(
      'Remain.',
    )
  })

  it('names the substituted translation when the fallback served', async () => {
    const { parent, deps } = setup({
      ...passageOf('Remain in me.'),
      fallback: { requested: 'nkjv', served: 'web' },
    } as Passage)

    await renderReference(parent, model('John 15:4 nkjv inline'), deps)

    expect(
      parent.querySelector('.scripture-study-fallback-notice')?.textContent,
    ).toBe('WEB (NKJV unavailable)')
  })

  it('shows no fallback notice when the requested translation served', async () => {
    const { parent, deps } = setup(passageOf('Remain in me.'))

    await renderReference(parent, model('John 15:4 inline'), deps)

    expect(parent.querySelector('.scripture-study-fallback-notice')).toBeNull()
  })

  it('treats a fully absent passage as unavailable', async () => {
    const { parent, deps } = setup(passageOf())

    await renderReference(parent, model('John 15:4 inline'), deps)

    expect(parent.querySelector('.scripture-study-unavailable')).not.toBeNull()
  })

  it('still renders a passage at the 180-verse display limit', async () => {
    const { parent, deps, fetchPassage } = setup(passageOf('In the beginning.'))

    await renderReference(parent, model('John 1:1-5:14 inline'), deps)

    expect(fetchPassage).toHaveBeenCalled()
    expect(parent.querySelector('.scripture-study-too-long')).toBeNull()
    expect(parent.querySelector('.scripture-study-passage')?.textContent).toBe(
      'In the beginning.',
    )
  })

  it('replaces a longer inline passage with a too-long message and skips the fetch', async () => {
    const { parent, deps, fetchPassage } = setup(passageOf('should not appear'))

    await renderReference(parent, model('John 1:1-5:15 inline'), deps)

    expect(fetchPassage).not.toHaveBeenCalled()
    expect(parent.querySelector('.scripture-study-chip')?.textContent).toContain(
      'John 1:1-5:15',
    )
    expect(parent.querySelector('.scripture-study-too-long')?.textContent).toBe(
      'Reference too long to display',
    )
    expect(parent.querySelector('.scripture-study-passage')?.textContent).toBe(
      'Reference too long to display',
    )
  })
})

describe('renderReference first-run install nudge', () => {
  const noTranslationModel = (text: string): ReferenceRenderModel => {
    const built = buildReferenceRenderModel(text, {
      knownTranslationIds: ['web', 'nkjv'],
      defaultTranslationId: null,
      pageBreaks: true,
    })
    if (!built) throw new Error(`unparseable: ${text}`)
    return built
  }

  it('offers a one-click install CTA when no translation is installed', async () => {
    const { parent, deps } = setup({ status: 'unavailable' })
    deps.firstRun = {
      translationName: 'World English Bible',
      install: vi.fn(async () => {}),
    }

    await renderReference(parent, noTranslationModel('John 15:4 inline'), deps)

    const cta = parent.querySelector('.scripture-study-install-cta')
    expect(cta?.textContent).toBe('Install World English Bible')
  })

  it('runs the one-click install when the CTA is activated', async () => {
    const install = vi.fn(async () => {})
    const { parent, deps } = setup({ status: 'unavailable' })
    deps.firstRun = { translationName: 'World English Bible', install }

    await renderReference(parent, noTranslationModel('John 15:4 inline'), deps)
    parent
      .querySelector('.scripture-study-install-cta')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await new Promise((resolve) => window.setTimeout(resolve, 0))

    expect(install).toHaveBeenCalledTimes(1)
  })

  it('disables the CTA while installing so rapid clicks start one install', async () => {
    let resolveInstall: () => void = () => {}
    const install = vi.fn(
      () => new Promise<void>((resolve) => (resolveInstall = resolve)),
    )
    const { parent, deps } = setup({ status: 'unavailable' })
    deps.firstRun = { translationName: 'World English Bible', install }

    await renderReference(parent, noTranslationModel('John 15:4 inline'), deps)
    const cta = parent.querySelector('.scripture-study-install-cta')
    cta?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    cta?.dispatchEvent(new MouseEvent('click', { bubbles: true }))

    expect(install).toHaveBeenCalledTimes(1)
    expect(cta?.textContent).toBe('Installing World English Bible…')
    expect(cta?.getAttribute('aria-disabled')).toBe('true')
    resolveInstall()
    await new Promise((resolve) => window.setTimeout(resolve, 0))
  })

  it('re-enables the CTA and shows the failure when the install fails', async () => {
    const install = vi.fn(async () => {
      throw new Error('network gone')
    })
    const { parent, deps } = setup({ status: 'unavailable' })
    deps.firstRun = { translationName: 'World English Bible', install }

    await renderReference(parent, noTranslationModel('John 15:4 inline'), deps)
    const cta = parent.querySelector('.scripture-study-install-cta')
    cta?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await new Promise((resolve) => window.setTimeout(resolve, 0))

    expect(
      parent.querySelector('.scripture-study-install-error')?.textContent,
    ).toContain('network gone')
    expect(cta?.textContent).toBe('Install World English Bible')
    expect(cta?.getAttribute('aria-disabled')).toBeNull()

    cta?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await new Promise((resolve) => window.setTimeout(resolve, 0))
    expect(install).toHaveBeenCalledTimes(2)
    expect(parent.querySelectorAll('.scripture-study-install-error')).toHaveLength(1)
  })

  it('shows no CTA when a translation is merely unavailable offline', async () => {
    const { parent, deps } = setup({ status: 'unavailable' })
    deps.firstRun = {
      translationName: 'World English Bible',
      install: vi.fn(async () => {}),
    }

    await renderReference(parent, model('John 15:4 nkjv inline'), deps)

    expect(parent.querySelector('.scripture-study-install-cta')).toBeNull()
  })
})

describe('renderReference in-note intersections', () => {
  const occurrenceGroup = (
    file: string,
    annotation: boolean,
  ): OccurrenceGroup => ({
    file,
    annotationReference: annotation
      ? { book: 43, ranges: [{ startId: 43015004, endId: 43015004 }] }
      : null,
    crossReference: null,
    occurrences: [],
  })

  const intersectionsSetup = (groups: OccurrenceGroup[]) => {
    const base = setup()
    const openNote = vi.fn()
    base.deps.intersections = {
      intersecting: () => groups,
      openNote,
    }
    return { ...base, openNote }
  }

  const openPanel = (parent: HTMLElement): void => {
    parent
      .querySelector('.scripture-study-intersections-toggle')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  }

  it('renders no intersection surface without an intersection source', async () => {
    const { parent, deps } = setup()

    await renderReference(parent, model('John 15:4'), deps)

    expect(parent.querySelector('.scripture-study-intersections')).toBeNull()
  })

  it('renders no intersection surface when nothing intersects', async () => {
    const { parent, deps } = intersectionsSetup([])

    await renderReference(parent, model('John 15:4'), deps)

    expect(parent.querySelector('.scripture-study-intersections')).toBeNull()
  })

  it('shows annotation and mention counts beside the chip', async () => {
    const { parent, deps } = intersectionsSetup([
      occurrenceGroup('Annotations/John 15.4.md', true),
      occurrenceGroup('Sermons/Fruitfulness.md', false),
      occurrenceGroup('Topics/Union.md', false),
    ])

    await renderReference(parent, model('John 15:4'), deps)

    const toggle = parent.querySelector('.scripture-study-intersections-toggle')
    expect(toggle?.textContent).toContain('●1')
    expect(toggle?.textContent).toContain('◆2')
  })

  it('counts a cross-reference note as neither annotation nor mention', async () => {
    const john15 = { book: 43, ranges: [{ startId: 43015001, endId: 43015008 }] }
    const { parent, deps } = intersectionsSetup([
      {
        ...occurrenceGroup('Cross-References/Vine.md', false),
        crossReference: { members: [john15], summary: 'Vine', hasBody: false },
      },
    ])

    await renderReference(parent, model('John 15:4'), deps)

    expect(parent.querySelector('.scripture-study-intersections')).toBeNull()
  })

  it('counts a cross-reference note carrying ref as the annotation it also is', async () => {
    const john15 = { book: 43, ranges: [{ startId: 43015001, endId: 43015008 }] }
    const { parent, deps } = intersectionsSetup([
      {
        ...occurrenceGroup('Cross-References/Vine.md', true),
        crossReference: { members: [john15], summary: 'Vine', hasBody: false },
      },
    ])

    await renderReference(parent, model('John 15:4'), deps)

    const toggle = parent.querySelector('.scripture-study-intersections-toggle')
    expect(toggle?.textContent).toContain('●1')
  })

  it('excludes the containing note from the surface', async () => {
    const { parent, deps } = intersectionsSetup([
      occurrenceGroup('Sermons/Fruitfulness.md', false),
    ])

    await renderReference(
      parent,
      model('John 15:4'),
      deps,
      'Sermons/Fruitfulness.md',
    )

    expect(parent.querySelector('.scripture-study-intersections')).toBeNull()
  })

  it('expands to annotations first, then mentions', async () => {
    const { parent, deps } = intersectionsSetup([
      occurrenceGroup('Annotations/John 15.4.md', true),
      occurrenceGroup('Sermons/Fruitfulness.md', false),
    ])
    await renderReference(parent, model('John 15:4'), deps)

    openPanel(parent)

    const labels = parent.querySelectorAll('.scripture-study-intersections-group')
    expect([...labels].map((label) => label.textContent)).toEqual([
      'Annotations',
      'Mentions',
    ])
    const notes = parent.querySelectorAll('.scripture-study-intersections-note')
    expect([...notes].map((note) => note.textContent)).toEqual([
      'John 15.4',
      'Sermons/Fruitfulness.md',
    ])
  })

  it('collapses the surface when toggled again', async () => {
    const { parent, deps } = intersectionsSetup([
      occurrenceGroup('Sermons/Fruitfulness.md', false),
    ])
    await renderReference(parent, model('John 15:4'), deps)

    openPanel(parent)
    openPanel(parent)

    expect(
      parent.querySelector('.scripture-study-intersections-panel'),
    ).toBeNull()
  })

  it('opens an intersecting note when its entry is clicked', async () => {
    const { parent, deps, openNote } = intersectionsSetup([
      occurrenceGroup('Sermons/Fruitfulness.md', false),
    ])
    await renderReference(parent, model('John 15:4'), deps)

    openPanel(parent)
    parent
      .querySelector('.scripture-study-intersections-note')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))

    expect(openNote).toHaveBeenCalledWith('Sermons/Fruitfulness.md')
  })

  it('renders the surface inside the block', async () => {
    const { parent, deps } = intersectionsSetup([
      occurrenceGroup('Sermons/Fruitfulness.md', false),
    ])

    await renderReference(parent, model('John 15:4 block'), deps)

    expect(
      parent.querySelector('.scripture-study-block .scripture-study-intersections'),
    ).not.toBeNull()
  })
})

describe('renderReference block', () => {
  it('renders the chip on its own line above the passage', async () => {
    const { parent, deps } = setup()

    await renderReference(parent, model('John 15:4 block'), deps)

    const block = parent.querySelector('.scripture-study-block')
    expect(block?.classList.contains('scripture-study-inline-block')).toBe(false)
    expect(
      block?.querySelector('.scripture-study-block-ref .scripture-study-chip'),
    ).not.toBeNull()
    expect(block?.querySelector('.scripture-study-passage')).not.toBeNull()
  })

  it('opens the reader from the chip', async () => {
    const { parent, deps, openReference } = setup()

    await renderReference(parent, model('jhn 15:4 block'), deps)

    parent
      .querySelector('.scripture-study-chip')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(openReference).toHaveBeenCalledWith(
      expect.objectContaining({ referenceText: 'John 15:4' }),
      { newPane: false },
    )
  })

  it('numbers verses even for a single verse', async () => {
    const { parent, deps } = setup(passageOf('Remain in me, and I in you.'))

    await renderReference(parent, model('John 15:4 block'), deps)

    const passage = parent.querySelector('.scripture-study-passage')
    const sup = passage?.querySelector('sup.scripture-study-verse-number')
    expect(sup?.textContent).toBe('4')
    expect(passage?.textContent).toContain('Remain in me, and I in you.')
  })

  it('renders one verse per line', async () => {
    const { parent, deps } = setup(passageOf('Remain in me.', 'I am the vine.'))

    await renderReference(parent, model('John 15:4-5 block'), deps)

    const lines = parent.querySelectorAll(
      '.scripture-study-passage .scripture-study-verse-line',
    )
    expect([...lines].map((line) => line.textContent)).toEqual([
      '4Remain in me.',
      '5I am the vine.',
    ])
  })

  it('renders intra-verse line breaks inside a verse line', async () => {
    const poetic: Passage = {
      status: 'ok',
      attribution: null,
      verses: [
        {
          verseId: 19023001,
          hasLineData: true,
          segments: [
            { text: 'The LORD is my shepherd, ', redLetter: false },
            { text: 'I lack nothing.', redLetter: false, lineBreakBefore: true },
          ],
        },
      ],
    }
    const { parent, deps } = setup(poetic)

    await renderReference(parent, model('Psalms 23:1 block'), deps)

    const line = parent.querySelector(
      '.scripture-study-passage .scripture-study-verse-line',
    )
    expect(line?.querySelectorAll('br')).toHaveLength(1)
    expect(line?.textContent).toBe(
      '1The LORD is my shepherd, I lack nothing.',
    )
  })

  it('renders indent depth and psalm headings within a block verse line', async () => {
    const psalm: Passage = {
      status: 'ok',
      attribution: null,
      verses: [
        {
          verseId: 19023001,
          hasLineData: true,
          segments: [
            {
              text: 'A Psalm of David. ',
              redLetter: false,
              lineStart: true,
              psalmHeading: true,
            },
            {
              text: 'The LORD is my shepherd; ',
              redLetter: false,
              lineStart: true,
              lineBreakBefore: true,
              indent: 1,
            },
            {
              text: 'I shall not want.',
              redLetter: false,
              lineStart: true,
              lineBreakBefore: true,
              indent: 2,
            },
          ],
        },
      ],
    }
    const { parent, deps } = setup(psalm)

    await renderReference(parent, model('Psalms 23:1 block'), deps)

    const line = parent.querySelector(
      '.scripture-study-passage .scripture-study-verse-line',
    )
    expect(
      line?.querySelector('.scripture-study-psalm-heading')?.textContent,
    ).toBe('A Psalm of David. ')
    expect(line?.querySelector('.scripture-study-indent-1')?.textContent).toBe(
      'The LORD is my shepherd; ',
    )
    expect(line?.querySelector('.scripture-study-indent-2')?.textContent).toBe(
      'I shall not want.',
    )
    expect(line?.querySelectorAll('br')).toHaveLength(2)
  })

  it('shows a muted attribution line when the translation carries one', async () => {
    const attributed: Passage = {
      ...passageOf('Remain.'),
      attribution: 'Copyright © 1982, Thomas Nelson',
    } as Passage
    const { parent, deps } = setup(attributed)

    await renderReference(parent, model('John 15:4 block'), deps)

    expect(
      parent.querySelector('.scripture-study-attribution')?.textContent,
    ).toBe('Copyright © 1982, Thomas Nelson')
  })

  it('shows no attribution line without a copyright string', async () => {
    const { parent, deps } = setup(passageOf('Remain.'))

    await renderReference(parent, model('John 15:4 block'), deps)

    expect(parent.querySelector('.scripture-study-attribution')).toBeNull()
  })

  it('names the substituted translation in the block body', async () => {
    const { parent, deps } = setup({
      ...passageOf('Remain in me.'),
      fallback: { requested: 'nkjv', served: 'web' },
    } as Passage)

    await renderReference(parent, model('John 15:4 nkjv block'), deps)

    expect(
      parent.querySelector(
        '.scripture-study-block .scripture-study-fallback-notice',
      )?.textContent,
    ).toBe('WEB (NKJV unavailable)')
  })

  it('degrades the block body when the passage is unavailable', async () => {
    const { parent, deps } = setup({ status: 'unavailable' })

    await renderReference(parent, model('John 15:4 block'), deps)

    expect(
      parent.querySelector('.scripture-study-block .scripture-study-unavailable'),
    ).not.toBeNull()
  })

  it('replaces a longer block passage with a too-long message and skips the fetch', async () => {
    const { parent, deps, fetchPassage } = setup(passageOf('should not appear'))

    await renderReference(parent, model('John 1:1-5:15 block'), deps)

    expect(fetchPassage).not.toHaveBeenCalled()
    expect(parent.querySelector('.scripture-study-chip')?.textContent).toContain(
      'John 1:1-5:15',
    )
    expect(
      parent.querySelector('.scripture-study-block .scripture-study-too-long')
        ?.textContent,
    ).toBe('Reference too long to display')
  })
})

describe('renderReference highlights', () => {
  const remain = (): Passage => ({
    status: 'ok',
    attribution: null,
    verses: [
      {
        verseId: 43015004,
        segments: [{ text: 'Remain in me.', redLetter: false }],
      },
    ],
  })

  it('tints the cued span in an inline passage', async () => {
    const { parent, deps } = setup(remain())

    await renderReference(parent, model('John 15:4 inline h1/4.0-6'), deps)

    const highlight = parent.querySelector('.scripture-study-highlight-1')
    expect(highlight?.textContent).toBe('Remain')
    expect(parent.querySelector('.scripture-study-passage')?.textContent).toBe(
      'Remain in me.',
    )
  })

  it('tints the cued span in a block passage', async () => {
    const { parent, deps } = setup(remain())

    await renderReference(parent, model('John 15:4 block h4/4.7-13'), deps)

    expect(
      parent.querySelector('.scripture-study-highlight-4')?.textContent,
    ).toBe('in me.')
  })

  it('keeps red-letter text red under a highlight', async () => {
    const { parent, deps } = setup({
      status: 'ok',
      attribution: null,
      verses: [
        {
          verseId: 43015004,
          segments: [{ text: 'Remain in me.', redLetter: true }],
        },
      ],
    })

    await renderReference(parent, model('John 15:4 inline h2/4.0-6'), deps)

    const highlight = parent.querySelector('.scripture-study-highlight-2')
    expect(highlight?.classList.contains('scripture-study-red-letter')).toBe(
      true,
    )
  })

  it('renders no highlights on a fallback-served passage', async () => {
    const { parent, deps } = setup({
      ...remain(),
      fallback: { requested: 'nkjv', served: 'web' },
    } as Passage)

    await renderReference(parent, model('John 15:4 nkjv inline h1/4.0-6'), deps)

    expect(parent.querySelector('.scripture-study-highlight-1')).toBeNull()
    expect(
      parent.querySelector('.scripture-study-passage')?.textContent,
    ).toContain('Remain in me.')
  })

  it('paints a hand-typed cue on a relative reference', async () => {
    const { parent, deps } = setup(remain())

    await renderReference(
      parent,
      { ...model('John 15:4 inline h1/4.0-6'), relativeSpec: ':4' },
      deps,
    )

    expect(
      parent.querySelector('.scripture-study-highlight-1')?.textContent,
    ).toBe('Remain')
  })

  it('offers highlight editing on a full reference', async () => {
    const { parent, deps } = setup(remain())
    const editHighlights = vi.fn()

    await renderReference(parent, model('John 15:4 inline'), {
      ...deps,
      editHighlights,
    })

    expect(editHighlights).toHaveBeenCalled()
  })

  it('renders no passage text for a chip carrying cues', async () => {
    const { parent, deps } = setup(remain())

    await renderReference(parent, model('John 15:4 h1/4.0-6'), deps)

    expect(parent.querySelector('.scripture-study-passage')).toBeNull()
    expect(parent.querySelector('.scripture-study-invalid-token')).toBeNull()
  })
})

describe('renderReference book references', () => {
  const paragraphs = (...texts: string[]): Passage => ({
    status: 'ok',
    attribution: null,
    verses: texts.map((text, index) => ({
      verseId: makeVerseId(HUMILITY_BOOK, 2, 2 + index),
      segments: [{ text, redLetter: false }],
    })),
  })

  beforeEach(installHumilityBook)
  afterEach(uninstallHumilityBook)

  it('marks the chip as a book and italicizes the title', async () => {
    const { parent, deps } = setup(paragraphs('Humility is the bloom.'))

    await renderReference(parent, model('Humility 2:2'), deps)

    const chip = parent.querySelector('.scripture-study-chip')
    expect(chip?.classList.contains('scripture-study-chip-book')).toBe(true)
    expect(chip?.querySelector('em')?.textContent).toBe('Humility')
    expect(chip?.textContent).toContain('ch. 2, par. 2')
  })

  it('names the section instead of the chapter on the chip', async () => {
    const { parent, deps } = setup(paragraphs('The Preface.'))

    await renderReference(parent, model('Humility 0:3'), deps)

    expect(parent.querySelector('.scripture-study-chip-ref')?.textContent).toBe(
      'Humility Preface, par. 3',
    )
  })

  it('numbers inline paragraphs only when there is more than one', async () => {
    const single = setup(paragraphs('One.'))
    await renderReference(
      single.parent,
      model('Humility 2:2 inline'),
      single.deps,
    )

    expect(
      single.parent.querySelector('sup.scripture-study-verse-number'),
    ).toBeNull()

    const multi = setup(paragraphs('One.', 'Two.'))
    await renderReference(
      multi.parent,
      model('Humility 2:2-3 inline'),
      multi.deps,
    )

    expect(
      [...multi.parent.querySelectorAll('sup.scripture-study-verse-number')].map(
        (sup) => sup.textContent,
      ),
    ).toEqual(['2', '3'])
  })

  it('renders block as prose paragraphs with a full citation line', async () => {
    const { parent, deps } = setup(paragraphs('One.', 'Two.'))

    await renderReference(parent, model('Humility 2:2-3 block'), deps)

    const passage = parent.querySelector('.scripture-study-passage')
    expect(passage?.querySelector('.scripture-study-verse-line')).toBeNull()
    const prose =
      passage?.querySelectorAll('.scripture-study-book-paragraph') ?? []
    expect([...prose].map((line) => line.textContent)).toEqual([
      '2One.',
      '3Two.',
    ])
    expect(
      passage?.querySelector('.scripture-study-attribution')?.textContent,
    ).toBe('Andrew Murray, Humility (1895), ch. 2, pars. 2-3')
  })

  // A flattened table's rows are stored as flat text with the cells beside
  // it, so the grid is drawn without the stored text ever changing.
  const TABLE_TEXT = 'Faithful in Christ | 1:1\nWere dead | 2:1'

  const tableAtom = (): Passage => {
    const cell = (of: string) => ({
      start: TABLE_TEXT.indexOf(of),
      end: TABLE_TEXT.indexOf(of) + of.length,
    })
    const verse = {
      text: TABLE_TEXT,
      lines: [
        {
          start: 0,
          header: true,
          cells: [cell('Faithful in Christ'), cell('1:1')],
        },
        { start: 25, cells: [cell('Were dead'), cell('2:1')] },
      ],
    }
    return {
      status: 'ok',
      attribution: null,
      verses: [
        {
          verseId: makeVerseId(HUMILITY_BOOK, 2, 2),
          segments: verseSegments(verse, []),
          hasLineData: true,
          table: [
            {
              header: true,
              cells: [cell('Faithful in Christ'), cell('1:1')],
            },
            { header: false, cells: [cell('Were dead'), cell('2:1')] },
          ],
        },
      ],
    }
  }

  it('renders a cited table atom as a grid, its header row as headings', async () => {
    const { parent, deps } = setup(tableAtom())

    await renderReference(parent, model('Humility 2:2 block'), deps)

    const table = parent.querySelector('table.scripture-study-table')
    expect(
      [...(table?.querySelectorAll('th') ?? [])].map((cell) => cell.textContent),
    ).toEqual(['Faithful in Christ', '1:1'])
    expect(
      [...(table?.querySelectorAll('td') ?? [])].map((cell) => cell.textContent),
    ).toEqual(['Were dead', '2:1'])
  })

  // The cells break the atom's text into runs of their own, so a drag over
  // them cannot be mapped back onto the stored offsets: the grid stays out of
  // the highlight surface, and cues already stored still paint.
  it('leaves a cited table out of the highlight surface, verse id and all', async () => {
    const { parent, deps } = setup(tableAtom())

    await renderReference(parent, model('Humility 2:2 block'), deps)

    const holder = parent.querySelector(`.${VERSE_TEXT_CLASS}`)
    expect(holder).not.toBeNull()
    expect(holder?.getAttribute('data-verse-id')).toBeNull()
  })

  it('hides the chip on a book block, leaving the citation as the only nav target', async () => {
    const { parent, deps } = setup(paragraphs('One.', 'Two.'))

    await renderReference(parent, model('Humility 2:2-3 block'), deps)

    const block = parent.querySelector('.scripture-study-block')
    expect(block?.querySelector('.scripture-study-chip')).toBeNull()
    const attribution = block?.querySelector('.scripture-study-attribution')
    expect(attribution).not.toBeNull()
    expect(attribution?.getAttribute('role')).toBe('button')
    expect(attribution?.getAttribute('tabindex')).toBe('0')
  })

  it('opens the reader from clicking the book citation line', async () => {
    const { parent, deps, openReference } = setup(paragraphs('One.'))

    await renderReference(parent, model('Humility 2:2 block'), deps)

    parent
      .querySelector('.scripture-study-attribution')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))

    expect(openReference).toHaveBeenCalledWith(
      expect.objectContaining({ referenceText: 'Humility ch. 2, par. 2' }),
      { newPane: false },
    )
  })

  it('asks for a new pane when the book citation line is Cmd/Ctrl-clicked', async () => {
    const { parent, deps, openReference } = setup(paragraphs('One.'))

    await renderReference(parent, model('Humility 2:2 block'), deps)

    parent
      .querySelector('.scripture-study-attribution')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }))

    expect(openReference).toHaveBeenCalledWith(expect.anything(), {
      newPane: true,
    })
  })

  it('leaves the scripture block citation line inert, without the book nav affordance', async () => {
    const attributed: Passage = {
      ...passageOf('Remain.'),
      attribution: 'Copyright © 1982, Thomas Nelson',
    } as Passage
    const { parent, deps, openReference } = setup(attributed)

    await renderReference(parent, model('John 15:4 block'), deps)

    const attribution = parent.querySelector('.scripture-study-attribution')
    expect(attribution?.getAttribute('role')).toBeNull()
    attribution?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(openReference).not.toHaveBeenCalled()
    expect(parent.querySelector('.scripture-study-chip')).not.toBeNull()
  })

  // Cues bind under the edition code filling the translation slot, so they
  // paint the book's own text (spec-books §3).
  it('paints a highlight cue over the book text', async () => {
    const { parent, deps } = setup(paragraphs('Humility is the bloom.'))

    await renderReference(parent, model('Humility 2:2 inline h2/2.0-8'), deps)

    expect(
      parent.querySelector('.scripture-study-highlight-2')?.textContent,
    ).toBe('Humility')
  })

  it('reports an absent module instead of substituting a translation', async () => {
    const { parent, deps } = setup({ status: 'unavailable' })

    await renderReference(parent, model('Humility 2:2 block'), deps)

    expect(
      parent.querySelector('.scripture-study-unavailable')?.textContent,
    ).toContain('Humility ch. 2, par. 2')
  })
})

describe('renderReference verse-atom book references', () => {
  const verses = (chapter: number, first: number, ...texts: string[]): Passage => ({
    status: 'ok',
    attribution: null,
    verses: texts.map((text, index) => ({
      verseId: makeVerseId(ENOCH_BOOK, chapter, first + index),
      segments: [{ text, redLetter: false }],
    })),
  })

  beforeEach(installEnochBook)
  afterEach(uninstallEnochBook)

  it('reads the chip in scripture’s numeric family with no ch. or par.', async () => {
    const { parent, deps } = setup(verses(1, 9, 'And behold!'))

    await renderReference(parent, model('1 Enoch 1:9'), deps)

    const chip = parent.querySelector('.scripture-study-chip')
    expect(chip?.classList.contains('scripture-study-chip-book')).toBe(true)
    expect(chip?.querySelector('em')?.textContent).toBe('1 Enoch')
    expect(parent.querySelector('.scripture-study-chip-ref')?.textContent).toBe(
      '1 Enoch 1:9',
    )
  })

  // Every row of the §4 locator table, seen through the two surfaces that
  // share the one locator string: the chip and the block attribution line.
  it.each([
    ['1 Enoch 1:9', '1:9'],
    ['1 Enoch 1:9-11', '1:9-11'],
    ['1 Enoch 1:9,11', '1:9,11'],
    ['1 Enoch 1', '1'],
    ['1 Enoch 1-2', '1-2'],
    ['1 Enoch 1:9-2:3', '1:9-2:3'],
  ])('reads %s as one locator on the chip and the citation line', async (
    text,
    locator,
  ) => {
    const chipped = setup(verses(1, 9, 'Nine.'))
    await renderReference(chipped.parent, model(text), chipped.deps)

    expect(
      chipped.parent.querySelector('.scripture-study-chip-ref')?.textContent,
    ).toBe(`1 Enoch ${locator}`)

    const blocked = setup(verses(1, 9, 'Nine.'))
    await renderReference(blocked.parent, model(`${text} block`), blocked.deps)

    expect(
      blocked.parent.querySelector('.scripture-study-attribution')?.textContent,
    ).toBe(`Enoch, 1 Enoch (1912), ${locator}`)
  })

  it('leaves a whole-book chip the title alone', async () => {
    const { parent, deps } = setup(verses(1, 9, 'And behold!'))

    await renderReference(parent, model('1 Enoch'), deps)

    expect(parent.querySelector('.scripture-study-chip-ref')?.textContent).toBe(
      '1 Enoch',
    )
  })

  it('superscripts inline verse numbers only for a multi-atom reference', async () => {
    const single = setup(verses(1, 9, 'And behold!'))
    await renderReference(single.parent, model('1 Enoch 1:9 inline'), single.deps)

    expect(
      single.parent.querySelector('sup.scripture-study-verse-number'),
    ).toBeNull()

    const multi = setup(verses(1, 9, 'Nine.', 'Ten.', 'Eleven.'))
    await renderReference(multi.parent, model('1 Enoch 1:9-11 inline'), multi.deps)

    expect(
      [...multi.parent.querySelectorAll('sup.scripture-study-verse-number')].map(
        (sup) => sup.textContent,
      ),
    ).toEqual(['9', '10', '11'])
  })

  it('runs a block as book prose, every atom numbered, under one citation line', async () => {
    const { parent, deps } = setup(verses(1, 9, 'Nine.', 'Ten.', 'Eleven.'))

    await renderReference(parent, model('1 Enoch 1:9-11 block'), deps)

    const passage = parent.querySelector('.scripture-study-passage')
    expect(passage?.querySelector('.scripture-study-verse-line')).toBeNull()
    const prose = passage?.querySelectorAll('.scripture-study-book-paragraph') ?? []
    expect([...prose].map((run) => run.textContent)).toEqual([
      '9Nine. 10Ten. 11Eleven.',
    ])
    expect(
      passage?.querySelector('.scripture-study-attribution')?.textContent,
    ).toBe('Enoch, 1 Enoch (1912), 1:9-11')
  })

  it('keeps an atom’s own line breaks inside the prose run', async () => {
    const { parent, deps } = setup({
      status: 'ok',
      attribution: null,
      verses: [
        {
          verseId: makeVerseId(ENOCH_BOOK, 1, 9),
          hasLineData: true,
          segments: verseSegments(
            {
              text: 'And behold! To execute judgement',
              lines: [{ start: 0 }, { start: 13 }],
            },
            [],
          ),
        },
      ],
    })

    await renderReference(parent, model('1 Enoch 1:9 block'), deps)

    const prose = parent.querySelector('.scripture-study-book-paragraph')
    expect(prose?.querySelectorAll('br')).toHaveLength(1)
  })

  it('drops the locator from a whole-book block attribution', async () => {
    const { parent, deps } = setup(verses(1, 1, 'One.'))

    // Whole-book + display token is outside the typed grammar for every
    // book alike, so the renderer is driven with the model it would build.
    await renderReference(
      parent,
      { ...model('1 Enoch'), display: 'block' },
      deps,
    )

    expect(
      parent.querySelector('.scripture-study-attribution')?.textContent,
    ).toBe('Enoch, 1 Enoch (1912)')
  })

  it.each(['{1 Enoch 5:6a}', '{1 Enoch 0}', '{1 Enoch 109}'])(
    'refuses %s as an address',
    (text) => {
      expect(buildReferenceRenderModel(text.slice(1, -1), context)).toBeNull()
    },
  )
})

describe('renderReference walks a verse-atom Book’s page', () => {
  const walked = async (text: string) => {
    const { parent, deps } = setup()
    const passages = new ModulePassageSource(enochPassageStore())
    await renderReference(parent, model(text), { ...deps, passages })
    return parent
  }
  const numberSlots = (parent: HTMLElement): string[] =>
    [
      ...parent.querySelectorAll(
        'sup.scripture-study-verse-number, .scripture-study-line-letter',
      ),
    ].map((slot) => slot.textContent ?? '')

  beforeEach(installEnochBook)
  afterEach(uninstallEnochBook)

  it('prints a block as ⁶6a 6b 6c ⁷7c ⁶6d … — the number at each entry, the letter at each line', async () => {
    const parent = await walked('1 Enoch 5:6-7 block')

    expect(numberSlots(parent)).toEqual([
      '6', '6a', '6b', '6c',
      '7', '7c',
      '6', '6d', '6e', '6f', '6g', '6i', '6j',
      '7', '7a', '7b',
    ])
    const runs = parent.querySelectorAll('.scripture-study-book-paragraph')
    expect(runs).toHaveLength(2)
    expect(runs[0].querySelectorAll('br')).toHaveLength(3)
    expect(runs[1].querySelectorAll('br')).toHaveLength(7)
    expect(runs[0].textContent?.startsWith('66aIn those days')).toBe(true)
    expect(runs[1].textContent?.startsWith('66dAnd all the righteous')).toBe(true)
  })

  it('prints inline as ⁶ … ⁷ … ⁶ … with no letters', async () => {
    const parent = await walked('1 Enoch 5:6-7 inline')

    expect(parent.querySelector('.scripture-study-line-letter')).toBeNull()
    expect(numberSlots(parent)).toEqual(['6', '7', '6', '7'])
  })

  it('says where each step starts in its atom, so a drag maps to the atom’s offsets', async () => {
    const parent = await walked('1 Enoch 5:7 block')
    const lines = ENOCH_CHAPTER_5[7].lines ?? []

    expect(
      [...parent.querySelectorAll('[data-verse-id]')].map((holder) =>
        holder.getAttribute('data-text-offset'),
      ),
    ).toEqual([null, String(lines[1].start), String(lines[2].start)])
  })

  it('paints a highlight over 5:7 on every step of the walk', async () => {
    const parent = await walked('1 Enoch 5:6-7 block h2/7.0-140')

    const highlighted = [...parent.querySelectorAll('[data-verse-id]')].map(
      (holder) => holder.querySelector('.scripture-study-highlight-2') !== null,
    )
    expect(highlighted).toEqual([
      false, false, false, true, false, false, false, false, false, false, true, true,
    ])
  })

  it('draws a stanza blank inside an atom as a new prose run in a block and a blank line inline', async () => {
    const block = await walked('1 Enoch 5:9 block')
    expect(block.querySelectorAll('.scripture-study-book-paragraph')).toHaveLength(2)

    const inline = await walked('1 Enoch 5:9 inline')
    expect(inline.querySelectorAll('br')).toHaveLength(4)
  })

  it('walks a section without `reading` atom by atom, exactly as before', async () => {
    const parent = await walked('1 Enoch 4:1-5:2 block')

    expect(parent.querySelector('.scripture-study-book-paragraph')?.textContent).toBe(
      '4:1And ye shall find no peace. 5:1Observe how the trees bear fruit. 2And all His works go on from year to year.',
    )
  })
})

describe('renderReference verse gaps', () => {
  const ELLIPSIS_CLASS = '.scripture-study-passage-ellipsis'

  const gapped = (...verses: [number, number, string][]): Passage => ({
    status: 'ok',
    attribution: null,
    verses: verses.map(([chapter, verse, text]) => ({
      verseId: makeVerseId(43, chapter, verse),
      segments: [{ text, redLetter: false }],
    })),
  })

  const john15 = gapped(
    [15, 4, 'Remain in me.'],
    [15, 5, 'I am the vine.'],
    [15, 6, 'He is thrown away.'],
    [15, 9, 'Remain in my love.'],
  )

  it('stands a muted ellipsis after the skipped verse inline', async () => {
    const { parent, deps } = setup(john15)

    await renderReference(parent, model('John 15:4-6,9 inline'), deps)

    const passage = parent.querySelector('.scripture-study-passage')
    expect(passage?.textContent).toBe(
      '4Remain in me. 5I am the vine. 6He is thrown away.… 9Remain in my love.',
    )
    const ellipsis = passage?.querySelector(ELLIPSIS_CLASS)
    expect(ellipsis?.textContent).toBe('…')
    expect(ellipsis?.closest('[data-verse-id]')).toBeNull()
  })

  it('gives the ellipsis its own line in a block', async () => {
    const { parent, deps } = setup(john15)

    await renderReference(parent, model('John 15:4-6,9 block'), deps)

    const lines = [...parent.querySelectorAll('.scripture-study-verse-line')]
    expect(lines.map((line) => line.textContent)).toEqual([
      '4Remain in me.',
      '5I am the vine.',
      '6He is thrown away.',
      '…',
      '9Remain in my love.',
    ])
    expect(lines[3].querySelector(ELLIPSIS_CLASS)).not.toBeNull()
    expect(lines[3].querySelector('[data-verse-id]')).toBeNull()
  })

  it('leaves the ellipsis out of a selection dragged across the gap', async () => {
    const { parent, deps } = setup(john15)

    await renderReference(parent, model('John 15:4-6,9 inline'), deps)

    const host = parent.querySelector<HTMLElement>('.scripture-study-passage')
    if (host === null) throw new Error('no passage')
    const range = host.ownerDocument.createRange()
    range.selectNodeContents(host)
    expect(passageSelectionRange(host, range)).toEqual({
      startVerseId: makeVerseId(43, 15, 4),
      startChar: 0,
      endVerseId: makeVerseId(43, 15, 9),
      endChar: 'Remain in my love.'.length,
    })
    expect(
      [...host.querySelectorAll('[data-verse-id]')]
        .map((holder) => holder.textContent)
        .join(''),
    ).not.toContain('…')
  })

  it('stands no ellipsis between verses adjacent across a chapter boundary', async () => {
    const { parent, deps } = setup(
      gapped([15, 27, 'You will also testify.'], [16, 1, 'I have told you.']),
    )

    await renderReference(parent, model('John 15:27,16:1 inline'), deps)

    expect(parent.querySelector(ELLIPSIS_CLASS)).toBeNull()
  })

  it('stands no ellipsis where the translation does not serve a verse the reference asks for', async () => {
    const { parent, deps } = setup(
      gapped([15, 4, 'Remain in me.'], [15, 6, 'He is thrown away.']),
    )

    await renderReference(parent, model('John 15:4-6 inline'), deps)

    expect(parent.querySelector(ELLIPSIS_CLASS)).toBeNull()
  })

  it('stands an ellipsis between a Book’s skipped paragraphs', async () => {
    installHumilityBook()
    const { parent, deps } = setup({
      status: 'ok',
      attribution: null,
      verses: [2, 5].map((atom) => ({
        verseId: makeVerseId(HUMILITY_BOOK, 1, atom),
        segments: [{ text: `Paragraph ${atom}.`, redLetter: false }],
      })),
    })

    await renderReference(parent, model('Humility 1:2,1:5 block'), deps)

    const paragraphs = [
      ...parent.querySelectorAll('.scripture-study-book-paragraph'),
    ]
    expect(paragraphs.map((paragraph) => paragraph.textContent)).toEqual([
      '2Paragraph 2.',
      '…',
      '5Paragraph 5.',
    ])
    uninstallHumilityBook()
  })
})

describe('renderReference highlight editing on relative references', () => {
  const remain = (): Passage => ({
    status: 'ok',
    attribution: null,
    verses: [
      {
        verseId: 43015004,
        segments: [{ text: 'Remain in me.', redLetter: false }],
      },
    ],
  })

  it('offers highlight editing on a relative reference, its cues still painted', async () => {
    const { parent, deps } = setup(remain())
    const editHighlights = vi.fn()

    await renderReference(
      parent,
      { ...model('John 15:4 inline h1/4.0-6'), relativeSpec: ':4' },
      { ...deps, editHighlights },
    )

    expect(editHighlights).toHaveBeenCalled()
    expect(
      parent.querySelector('.scripture-study-highlight-1')?.textContent,
    ).toBe('Remain')
  })

  it('offers no highlight editing on a fallback-served relative reference', async () => {
    const { parent, deps } = setup({
      ...remain(),
      fallback: { requested: 'nkjv', served: 'web' },
    } as Passage)
    const editHighlights = vi.fn()

    await renderReference(
      parent,
      { ...model('John 15:4 nkjv inline'), relativeSpec: ':4' },
      { ...deps, editHighlights },
    )

    expect(editHighlights).not.toHaveBeenCalled()
  })
})

describe('renderReference underlines', () => {
  const remain = (): Passage => ({
    status: 'ok',
    attribution: null,
    verses: [
      {
        verseId: 43015004,
        segments: [{ text: 'Remain in me.', redLetter: false }],
      },
    ],
  })

  it('draws the cued span in an inline passage in its Underline Slot', async () => {
    const { parent, deps } = setup(remain())

    await renderReference(parent, model('John 15:4 inline u2/4.0-6'), deps)

    const underline = parent.querySelector('.scripture-study-underline-2')
    expect(underline?.textContent).toBe('Remain')
    expect(underline?.classList.contains('scripture-study-underline')).toBe(true)
    expect(parent.querySelector('.scripture-study-passage')?.textContent).toBe(
      'Remain in me.',
    )
  })

  it('draws the cued span in a block passage', async () => {
    const { parent, deps } = setup(remain())

    await renderReference(parent, model('John 15:4 block u5/4.7-13'), deps)

    expect(
      parent.querySelector('.scripture-study-underline-5')?.textContent,
    ).toBe('in me.')
  })

  it('paints a highlight and an underline over the same characters', async () => {
    const { parent, deps } = setup(remain())

    await renderReference(
      parent,
      model('John 15:4 inline h1/4.0-6 u3/4.0-6'),
      deps,
    )

    const painted = parent.querySelector('.scripture-study-underline-3')
    expect(painted?.textContent).toBe('Remain')
    expect(painted?.classList.contains('scripture-study-highlight-1')).toBe(true)
    expect(painted?.classList.contains('scripture-study-highlight')).toBe(true)
  })

  it('keeps red-letter text red under an underline', async () => {
    const { parent, deps } = setup({
      status: 'ok',
      attribution: null,
      verses: [
        {
          verseId: 43015004,
          segments: [{ text: 'Remain in me.', redLetter: true }],
        },
      ],
    })

    await renderReference(parent, model('John 15:4 inline u2/4.0-6'), deps)

    expect(
      parent
        .querySelector('.scripture-study-underline-2')
        ?.classList.contains('scripture-study-red-letter'),
    ).toBe(true)
  })

  it('renders no underlines on a fallback-served passage', async () => {
    const { parent, deps } = setup({
      ...remain(),
      fallback: { requested: 'nkjv', served: 'web' },
    } as Passage)

    await renderReference(parent, model('John 15:4 nkjv inline u1/4.0-6'), deps)

    expect(parent.querySelector('.scripture-study-underline-1')).toBeNull()
    expect(
      parent.querySelector('.scripture-study-passage')?.textContent,
    ).toContain('Remain in me.')
  })
})

describe('renderReference excerpts', () => {
  const ELLIPSIS_CLASS = '.scripture-study-passage-ellipsis'
  const john = (...verses: [number, string][]): Passage => ({
    status: 'ok',
    attribution: null,
    verses: verses.map(([verse, text]) => ({
      verseId: makeVerseId(43, 15, verse),
      segments: [{ text, redLetter: false }],
    })),
  })
  const passageOf = (parent: HTMLElement): HTMLElement => {
    const host = parent.querySelector<HTMLElement>('.scripture-study-passage')
    if (host === null) throw new Error('no passage')
    return host
  }
  const holdersOf = (parent: HTMLElement) => [
    ...parent.querySelectorAll<HTMLElement>('[data-verse-id]'),
  ]

  it('shows the kept part between real ellipses that carry no verse id', async () => {
    const { parent, deps } = setup(john([4, 'Remain in me.']))

    await renderReference(parent, model('John 15:4 inline x/4.7-9'), deps)

    const passage = passageOf(parent)
    expect(passage.textContent).toBe('…in…')
    const ellipses = [...passage.querySelectorAll(ELLIPSIS_CLASS)]
    expect(ellipses.map((ellipsis) => ellipsis.textContent)).toEqual(['…', '…'])
    expect(ellipses.every((ellipsis) => ellipsis.closest('[data-verse-id]') === null)).toBe(true)
    expect(holdersOf(passage).map((holder) => holder.textContent)).toEqual(['in'])
  })

  it('maps a selection inside the cut verse back to the stored text’s offsets', async () => {
    const { parent, deps } = setup(john([4, 'Remain in me.']))

    await renderReference(parent, model('John 15:4 inline x/4.7-9'), deps)

    const host = passageOf(parent)
    const text = holdersOf(host)[0].firstChild as Text
    const range = host.ownerDocument.createRange()
    range.setStart(text, 1)
    range.setEnd(text, 2)
    expect(passageSelectionRange(host, range)).toEqual({
      startVerseId: makeVerseId(43, 15, 4),
      startChar: 8,
      endVerseId: makeVerseId(43, 15, 4),
      endChar: 9,
    })
  })

  it('gives each kept part its own holder at its own offset', async () => {
    const { parent, deps } = setup(john([4, 'Remain in me.']))

    await renderReference(
      parent,
      model('John 15:4 inline x/4.0-6 x/4.10-13'),
      deps,
    )

    const host = passageOf(parent)
    expect(host.textContent).toBe('Remain…me.')
    const [remain, me] = holdersOf(host)
    const range = host.ownerDocument.createRange()
    range.setStart(remain.firstChild as Text, 2)
    range.setEnd(me.firstChild as Text, 2)
    expect(passageSelectionRange(host, range)).toEqual({
      startVerseId: makeVerseId(43, 15, 4),
      startChar: 2,
      endVerseId: makeVerseId(43, 15, 4),
      endChar: 12,
    })
  })

  it('collapses a block verse with nothing kept to one ellipsis line and numbers the verse that keeps text', async () => {
    const { parent, deps } = setup(
      john([4, 'Remain in me.'], [5, 'I am the vine.']),
    )

    await renderReference(parent, model('John 15:4-5 block x/5.0-5.4'), deps)

    const lines = [...parent.querySelectorAll('.scripture-study-verse-line')]
    expect(lines.map((line) => line.textContent)).toEqual(['…', '5I am…'])
    expect(lines[0].querySelector('.scripture-study-verse-number')).toBeNull()
    expect(lines[0].querySelector('[data-verse-id]')).toBeNull()
    expect(
      lines[1].querySelector('.scripture-study-verse-number')?.textContent,
    ).toBe('5')
  })

  it('keeps the verse numbers on the inline verses that keep text', async () => {
    const { parent, deps } = setup(
      john([4, 'Remain in me.'], [5, 'I am the vine.'], [6, 'He is thrown away.']),
    )

    await renderReference(
      parent,
      model('John 15:4-6 inline x/4.0-6 x/6.9-18'),
      deps,
    )

    expect(passageOf(parent).textContent).toBe('4Remain… 6…own away.')
  })

  it('folds a Verse Gap into the cut beside it, one ellipsis for both', async () => {
    const { parent, deps } = setup(
      john([4, 'Remain in me.'], [9, 'Remain in my love.']),
    )

    await renderReference(parent, model('John 15:4,9 inline x/4.0-6 x/9.0-6'), deps)

    expect(passageOf(parent).textContent).toBe('4Remain… 9Remain…')
  })

  it('paints nothing of a highlight inside the elided text and only the visible part of one straddling a cut', async () => {
    const { parent, deps } = setup(john([4, 'Remain in me.']))

    await renderReference(
      parent,
      model('John 15:4 inline h1/4.0-9 u2/4.1-3 x/4.7-13'),
      deps,
    )

    expect(parent.querySelector('.scripture-study-highlight-1')?.textContent).toBe('in')
    expect(parent.querySelector('.scripture-study-underline-2')).toBeNull()
    expect(passageOf(parent).textContent).toBe('…in me.')
  })

  it('cuts a Book paragraph to its kept parts the same way', async () => {
    installHumilityBook()
    const { parent, deps } = setup({
      status: 'ok',
      attribution: null,
      verses: [
        {
          verseId: makeVerseId(HUMILITY_BOOK, 1, 2),
          segments: [{ text: 'The second paragraph.', redLetter: false }],
        },
      ],
    })

    await renderReference(parent, model('Humility 1:2 block x/2.4-10'), deps)

    expect(
      parent.querySelector('.scripture-study-book-paragraph')?.textContent,
    ).toBe('2…second…')
    uninstallHumilityBook()
  })

  it('shows the whole passage when the Fallback Translation served it', async () => {
    const { parent, deps } = setup({
      ...john([4, 'Remain in me.']),
      fallback: { requested: 'nkjv', served: 'web' },
    } as Passage)

    await renderReference(parent, model('John 15:4 nkjv inline x/4.7-9'), deps)

    expect(passageOf(parent).querySelector(ELLIPSIS_CLASS)).toBeNull()
    expect(passageOf(parent).textContent).toContain('Remain in me.')
  })

  it('renders a bare chip with an excerpt token as the chip it is', async () => {
    const { parent, deps, fetchPassage } = setup(john([4, 'Remain in me.']))

    await renderReference(parent, model('John 15:4 x/4.7-9'), deps)

    expect(parent.querySelector('.scripture-study-chip-ref')?.textContent).toBe('John 15:4')
    expect(parent.querySelector('.scripture-study-invalid-token')).toBeNull()
    expect(fetchPassage).not.toHaveBeenCalled()
  })
})

describe('renderReference Passage Editing surface', () => {
  const CONTROL = '.scripture-study-passage-edit'
  const john = (...verses: [number, string][]): Passage => ({
    status: 'ok',
    attribution: null,
    verses: verses.map(([verse, text]) => ({
      verseId: makeVerseId(43, 15, verse),
      segments: [{ text, redLetter: false }],
    })),
  })
  type Surface = Parameters<NonNullable<ReferenceRenderDeps['editHighlights']>>[2]
  const captureSurface = (deps: ReferenceRenderDeps) => {
    let surface: Surface | null = null
    const editHighlights = vi.fn((_host: HTMLElement, _context: unknown, lent: Surface) => {
      surface = lent
    })
    return { deps: { ...deps, editHighlights }, surface: () => surface }
  }

  it('stands the control at the chip’s end when an editing surface is asked for', async () => {
    const { parent, deps } = setup(john([4, 'Remain in me.']))

    await renderReference(parent, model('John 15:4 block'), captureSurface(deps).deps)

    const control = parent.querySelector<HTMLElement>(CONTROL)
    expect(control?.parentElement?.classList).toContain('scripture-study-chip')
    expect(control?.parentElement?.lastElementChild).toBe(control)
    expect(control?.getAttribute('role')).toBe('button')
  })

  it('stands no control where highlights are not editable', async () => {
    const { parent, deps } = setup(john([4, 'Remain in me.']))

    await renderReference(parent, model('John 15:4 block'), deps)

    expect(parent.querySelector(CONTROL)).toBeNull()
  })

  it('draws the passage again whole, elided text faded, and cut to its kept parts once more', async () => {
    const { parent, deps } = setup(john([4, 'Remain in me.']))
    const captured = captureSurface(deps)

    await renderReference(parent, model('John 15:4 inline x/4.7-9'), captured.deps)
    captured.surface()!.render({ elision: false })

    const passage = parent.querySelector('.scripture-study-passage')!
    expect(passage.textContent).toBe('Remain in me.')
    expect(
      [...passage.querySelectorAll('.scripture-study-elided')].map((span) => span.textContent),
    ).toEqual(['Remain ', ' me.'])
    expect(passage.querySelector('.scripture-study-passage-ellipsis')).toBeNull()

    captured.surface()!.render({})
    expect(passage.textContent).toBe('…in…')
    expect(passage.querySelector('.scripture-study-elided')).toBeNull()
    expect(parent.querySelectorAll(CONTROL)).toHaveLength(1)
  })

  it('stands a Book block’s control at the end of its citation line and keeps it there when the passage is redrawn', async () => {
    installHumilityBook()
    const { parent, deps } = setup({
      status: 'ok',
      attribution: null,
      verses: [
        {
          verseId: makeVerseId(HUMILITY_BOOK, 1, 2),
          segments: [{ text: 'The second paragraph.', redLetter: false }],
        },
      ],
    })
    const captured = captureSurface(deps)

    await renderReference(parent, model('Humility 1:2 block x/2.4-10'), captured.deps)
    const slotOf = (control: Element | null) => control?.parentElement
    expect(slotOf(parent.querySelector(CONTROL))?.classList).toContain(
      'scripture-study-attribution-nav',
    )

    captured.surface()!.render({ elision: false })
    const control = parent.querySelector(CONTROL)
    expect(parent.querySelectorAll(CONTROL)).toHaveLength(1)
    expect(slotOf(control)?.classList).toContain('scripture-study-attribution-nav')
    expect(slotOf(control)?.lastElementChild).toBe(control)
    expect(parent.querySelector('.scripture-study-elided')).not.toBeNull()
    uninstallHumilityBook()
  })
})

describe('renderReference edit-source control', () => {
  const CONTROL = '.scripture-study-source-edit'
  const withSourceControl = (deps: ReferenceRenderDeps) => {
    const editSource = vi.fn()
    return { deps: { ...deps, editSource }, editSource }
  }
  const humilityParagraph: Passage = {
    status: 'ok',
    attribution: null,
    verses: [
      {
        verseId: makeVerseId(HUMILITY_BOOK, 1, 2),
        segments: [{ text: 'The second paragraph.', redLetter: false }],
      },
    ],
  }

  it('stands a control in the chip that asks for the source and leaves the reader shut', async () => {
    const { parent, deps, openReference } = setup()
    const sourced = withSourceControl(deps)

    await renderReference(parent, model('John 15:4'), sourced.deps)

    const control = parent.querySelector<HTMLElement>(CONTROL)
    expect(control?.parentElement?.classList).toContain('scripture-study-chip')
    expect(control?.getAttribute('role')).toBe('button')
    expect(control?.getAttribute('aria-label')).toBe('Edit reference text')
    control?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(sourced.editSource).toHaveBeenCalledTimes(1)
    expect(openReference).not.toHaveBeenCalled()
  })

  it('answers Enter and Space as a button does', async () => {
    const { parent, deps, openReference } = setup()
    const sourced = withSourceControl(deps)

    await renderReference(parent, model('John 15:4'), sourced.deps)

    const control = parent.querySelector<HTMLElement>(CONTROL)
    for (const key of ['Enter', ' ']) {
      control?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
    }
    expect(sourced.editSource).toHaveBeenCalledTimes(2)
    expect(openReference).not.toHaveBeenCalled()
  })

  it('stands no control where the source cannot be shown', async () => {
    const { parent, deps } = setup()

    await renderReference(parent, model('John 15:4'), deps)
    await renderReference(parent, model('John 15:4 block'), deps)

    expect(parent.querySelector(CONTROL)).toBeNull()
  })

  it('stands in a displayed passage’s chip ahead of the Passage Editing control', async () => {
    const { parent, deps } = setup()
    const sourced = withSourceControl({ ...deps, editHighlights: vi.fn() })

    await renderReference(parent, model('John 15:4 block'), sourced.deps)

    const chip = parent.querySelector('.scripture-study-chip')
    expect([...(chip?.children ?? [])].slice(-2).map((child) => child.className)).toEqual([
      'scripture-study-source-edit',
      'scripture-study-passage-edit',
    ])
  })

  it('stands on a relative reference’s chip and an inline passage’s', async () => {
    const { parent, deps } = setup()
    const sourced = withSourceControl(deps)

    await renderReference(parent, model('John 15:4 inline'), sourced.deps)

    expect(
      parent.querySelector(CONTROL)?.parentElement?.classList,
    ).toContain('scripture-study-chip')
  })

  it('stands at the end of a Book block’s citation line, ahead of the Passage Editing control, through a redraw', async () => {
    installHumilityBook()
    const { parent, deps } = setup(humilityParagraph)
    type Surface = Parameters<NonNullable<ReferenceRenderDeps['editHighlights']>>[2]
    let surface: Surface | null = null
    const sourced = withSourceControl({
      ...deps,
      editHighlights: (_host, _context, lent) => {
        surface = lent
      },
    })
    const citationTail = (): string[] =>
      [...(parent.querySelector('.scripture-study-attribution-nav')?.children ?? [])].map(
        (child) => child.className,
      )

    await renderReference(parent, model('Humility 1:2 block'), sourced.deps)
    expect(citationTail()).toEqual([
      'scripture-study-source-edit',
      'scripture-study-passage-edit',
    ])

    surface!.render({ elision: false })
    expect(citationTail()).toEqual([
      'scripture-study-source-edit',
      'scripture-study-passage-edit',
    ])
    parent
      .querySelector<HTMLElement>(CONTROL)
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(sourced.editSource).toHaveBeenCalledTimes(1)
    expect(sourced.deps.openReference).not.toHaveBeenCalled()
    uninstallHumilityBook()
  })

  it('stays on a Book block whose passage cannot be shown', async () => {
    installHumilityBook()
    const { parent, deps } = setup({ status: 'unavailable' })
    const sourced = withSourceControl(deps)

    await renderReference(parent, model('Humility 1:2 block'), sourced.deps)

    expect(parent.querySelectorAll(CONTROL)).toHaveLength(1)
    expect(parent.querySelector('.scripture-study-attribution-nav')).toBeNull()
    uninstallHumilityBook()
  })
})
