import { setIcon } from 'obsidian'
import type { NavigationOptions } from '../contracts'
import { bookAtomKind, type Reference } from '../reference'
import { opensInNewPane } from '../ui'
import {
  isAnnotation,
  isCrossReference,
  noteTitle,
  type OccurrenceGroup,
} from '../vault-index'
import {
  exceedsDisplayVerseLimit,
  TOO_LONG_TO_DISPLAY,
} from './display-limit'
import type {
  HighlightEditContext,
  PassageEditingSurface,
} from './highlight-editing'
import type {
  Passage,
  PassageSource,
  VerseSegment,
} from './module-passage-source'
import { TEXT_OFFSET_ATTRIBUTE, VERSE_TEXT_CLASS } from './passage-selection'
import { RED_LETTER_CLASS } from './red-letter'
import { spanSegments } from './segment-spans'
import {
  buildPassageView,
  loadingText,
  unavailableText,
  type PassageView,
  type PassageViewOptions,
  type VerseBlock,
} from './passage-view'
import type { ReferenceRenderModel } from './reference-render-model'
import { PASSAGE_ELLIPSIS } from './verse-gap'

export type NoteIntersectionSource = {
  intersecting: (reference: Reference) => OccurrenceGroup[]
  openNote: (file: string) => void
}

export type FirstRunInstallDeps = {
  translationName: string
  install: () => Promise<void>
}

// Present only where highlights are editable (Live Preview on desktop);
// Reading mode, embeds, and mobile render the same passage without it. The
// surface lends Passage Editing its control and a way to redraw the passage.
export type HighlightEditAttach = (
  host: HTMLElement,
  context: HighlightEditContext,
  surface: PassageEditingSurface,
) => void

export type ReferenceRenderDeps = {
  passages: PassageSource
  openReference: (
    model: ReferenceRenderModel,
    options: NavigationOptions,
  ) => void
  intersections?: NoteIntersectionSource
  firstRun?: FirstRunInstallDeps
  editHighlights?: HighlightEditAttach
  // Present only in Live Preview, where a rendered reference stands over its
  // own token: puts the cursor in the token so its text shows for editing.
  editSource?: () => void
}

const activateAsButton = (
  element: HTMLElement,
  action: (event: MouseEvent | KeyboardEvent) => void,
): void => {
  element.addEventListener('click', action)
  element.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    action(event)
  })
}

// The control sits inside the chip or the citation line, whose own activation
// opens the reader.
const createSourceControl = (
  parent: HTMLElement,
  editSource: () => void,
): HTMLElement => {
  const control = parent.createSpan({
    cls: 'scripture-study-source-edit',
    attr: { role: 'button', tabindex: 0, 'aria-label': 'Edit reference text' },
  })
  setIcon(control, 'code')
  activateAsButton(control, (event) => {
    event.stopPropagation()
    editSource()
  })
  return control
}

const renderChip = (
  parent: HTMLElement,
  model: ReferenceRenderModel,
  deps: ReferenceRenderDeps,
): HTMLElement => {
  const chip = parent.createSpan({
    cls:
      model.book === null
        ? 'scripture-study-chip'
        : 'scripture-study-chip scripture-study-chip-book',
    attr: { role: 'button', tabindex: 0 },
  })
  const ref = chip.createSpan({ cls: 'scripture-study-chip-ref' })
  if (model.relativeSpec !== null) {
    ref.setText(`[${model.relativeSpec}]`)
    chip.setAttribute('title', model.referenceText)
  } else if (model.book === null) {
    ref.setText(model.referenceText)
  } else {
    ref.createEl('em', { text: model.book.title })
    if (model.book.locator !== '') ref.appendText(` ${model.book.locator}`)
  }
  if (model.chipLabel !== null) {
    chip.createSpan({
      cls: 'scripture-study-chip-translation',
      text: model.chipLabel,
    })
  }
  const icon = chip.createSpan({ cls: 'scripture-study-chip-icon' })
  setIcon(icon, model.book === null ? 'book-open' : 'book-marked')
  if (deps.editSource) createSourceControl(chip, deps.editSource)
  activateAsButton(chip, (event) =>
    deps.openReference(model, { newPane: opensInNewPane(event) }),
  )
  return chip
}

// The Passage Editing control (CONTEXT.md): an icon at the chip's end, always
// shown, that the editing surface wires. It is drawn
// once and moved to the slot again whenever the passage is redrawn, since a
// Book block's slot — its citation line — is redrawn with the passage.
const createPassageEditingControl = (host: HTMLElement): HTMLElement => {
  const control = host.createSpan({
    cls: 'scripture-study-passage-edit',
    attr: { role: 'button', tabindex: 0, 'aria-label': 'Edit passage' },
  })
  setIcon(control, 'highlighter')
  return control
}

// Where the Passage Editing control stands: the chip's end, or for a Book
// block, which has no chip (ticket #79), the end of its citation line.
// Draws one passage view into a host and hands back the citation line it drew
// when the passage has no chip — a Book block's — since that line is where
// the Passage Editing control stands.
type PassageRenderer = (host: HTMLElement, view: PassageView) => HTMLElement | null

// Draws a Book block's citation line, or nothing where the view has none.
type CitationRenderer = (host: HTMLElement, view: PassageView) => HTMLElement | null

// The in-note intersection surface (spec §5): a count indicator beside the
// rendered reference that expands to the intersecting notes, annotations
// grouped first, then mentions. The list is re-queried on every expand so it
// stays fresh without subscribing the static note DOM to index changes.
const renderIntersections = (
  parent: HTMLElement,
  model: ReferenceRenderModel,
  intersections: NoteIntersectionSource,
  sourcePath: string | null,
): void => {
  // A cross-reference note is neither annotation nor mention here: its
  // members surface as Study Panel rows, not as in-note counts (spec §5a).
  // One declaring `ref` as well counts as the annotation it also is.
  const intersectingGroups = (): OccurrenceGroup[] =>
    intersections
      .intersecting(model.reference)
      .filter(
        (group) =>
          group.file !== sourcePath &&
          (isAnnotation(group) || !isCrossReference(group)),
      )
  const groups = intersectingGroups()
  if (groups.length === 0) return

  const holder = parent.createSpan({ cls: 'scripture-study-intersections' })
  const toggle = holder.createSpan({
    cls: 'scripture-study-intersections-toggle',
    attr: {
      role: 'button',
      tabindex: 0,
      'aria-label': 'Show intersecting notes',
      'aria-expanded': 'false',
    },
  })
  const annotationCount = groups.filter(isAnnotation).length
  const mentionCount = groups.length - annotationCount
  if (annotationCount > 0) {
    toggle.createSpan({
      cls: 'scripture-study-intersections-annotation-count',
      text: `●${annotationCount}`,
    })
  }
  if (mentionCount > 0) {
    toggle.createSpan({
      cls: 'scripture-study-intersections-mention-count',
      text: `◆${mentionCount}`,
    })
  }

  let panel: HTMLElement | null = null
  const renderGroupList = (
    into: HTMLElement,
    label: string,
    listed: OccurrenceGroup[],
    entryText: (file: string) => string,
  ): void => {
    if (listed.length === 0) return
    into.createSpan({ cls: 'scripture-study-intersections-group', text: label })
    for (const group of listed) {
      const entry = into.createSpan({
        cls: 'scripture-study-intersections-note',
        attr: { role: 'button', tabindex: 0 },
        text: entryText(group.file),
      })
      activateAsButton(entry, () => intersections.openNote(group.file))
    }
  }
  activateAsButton(toggle, () => {
    if (panel !== null) {
      panel.remove()
      panel = null
      toggle.setAttribute('aria-expanded', 'false')
      return
    }
    panel = holder.createSpan({ cls: 'scripture-study-intersections-panel' })
    const fresh = intersectingGroups()
    renderGroupList(
      panel,
      'Annotations',
      fresh.filter(isAnnotation),
      noteTitle,
    )
    renderGroupList(
      panel,
      'Mentions',
      fresh.filter((group) => !isAnnotation(group)),
      (file) => file,
    )
    toggle.setAttribute('aria-expanded', 'true')
  })
}

const renderInvalidTokens = (
  parent: HTMLElement,
  model: ReferenceRenderModel,
): void => {
  if (model.invalidTokens.length === 0) return
  const holder = parent.createSpan({ cls: 'scripture-study-invalid-tokens' })
  for (const token of model.invalidTokens) {
    holder.createSpan({ cls: 'scripture-study-invalid-token', text: token })
  }
}

const renderSegment = (parent: HTMLElement, segment: VerseSegment): void => {
  const indented = segment.lineStart === true && segment.indent !== undefined
  const classes = [
    ...(segment.elided === true ? ['scripture-study-elided'] : []),
    ...(segment.highlightSlot === undefined
      ? []
      : [
          'scripture-study-highlight',
          `scripture-study-highlight-${segment.highlightSlot}`,
        ]),
    ...(segment.underlineSlot === undefined
      ? []
      : [
          'scripture-study-underline',
          `scripture-study-underline-${segment.underlineSlot}`,
        ]),
    ...(segment.redLetter ? [RED_LETTER_CLASS] : []),
    ...(segment.supplied ? ['scripture-study-supplied'] : []),
    ...(segment.marks ? ['scripture-study-marks'] : []),
    ...(segment.emended ? ['scripture-study-emended'] : []),
    ...(segment.psalmHeading ? ['scripture-study-psalm-heading'] : []),
    ...(indented ? [`scripture-study-indent-${segment.indent}`] : []),
  ]
  if (classes.length > 0) {
    parent.createSpan({ cls: classes.join(' '), text: segment.text })
  } else {
    parent.appendChild(parent.ownerDocument.createTextNode(segment.text))
  }
}

// A Book atom flattened from a printed table prints as the grid it was, the
// header row as headings. Each cell reads its own stretch of the atom's
// segments, so a Ref Span link or a highlight inside a cell renders there as
// it does in prose.
const renderTable = (
  holder: HTMLElement,
  rows: NonNullable<VerseBlock['table']>,
  segments: VerseSegment[],
): void => {
  const table = holder.createEl('table', { cls: 'scripture-study-table' })
  for (const row of rows) {
    const line = table.createEl('tr')
    for (const cell of row.cells) {
      const holderCell = line.createEl(row.header ? 'th' : 'td')
      for (const segment of spanSegments(segments, cell))
        renderSegment(holderCell, segment)
    }
  }
}

const renderSegments = (parent: HTMLElement, block: VerseBlock): void => {
  if (block.label !== null) {
    parent.createEl('sup', {
      cls: 'scripture-study-verse-number',
      text: block.label,
    })
  }
  if (block.letterLabel !== null) {
    parent.createSpan({
      cls: 'scripture-study-line-letter',
      text: block.letterLabel,
    })
  }
  // A table's cells are runs of their own — the separators between them print
  // as the grid rather than as text — so its holder carries no verse id and
  // stays out of the highlight surface. Cues already stored still paint: they
  // are marked onto the segments before a cell ever reads them.
  if (block.table !== null) {
    renderTable(
      parent.createSpan({ cls: VERSE_TEXT_CLASS }),
      block.table,
      block.segments,
    )
    return
  }
  // The verse text lives in holders of its own so a drag can be mapped back
  // to character offsets in this verse, with the number and chrome left out.
  // An Excerpt's cut closes the holder and stands its ellipsis outside every
  // holder, so the next kept stretch opens a holder at its own offset.
  let holder: HTMLElement | null = null
  for (const segment of block.segments) {
    if (segment.ellipsis === true) {
      renderEllipsis(parent)
      holder = null
      continue
    }
    holder ??= verseTextHolder(parent, block, segment.textOffset ?? block.textOffset)
    if (segment.lineBreakBefore) holder.createEl('br')
    renderSegment(holder, segment)
  }
  if (block.segments.length === 0) verseTextHolder(parent, block, block.textOffset)
}

const verseTextHolder = (
  parent: HTMLElement,
  block: VerseBlock,
  textOffset: number,
): HTMLElement =>
  parent.createSpan({
    cls: VERSE_TEXT_CLASS,
    attr: {
      'data-verse-id': block.verseId,
      ...(textOffset > 0 ? { [TEXT_OFFSET_ATTRIBUTE]: textOffset } : {}),
    },
  })

// The one place an ellipsis is drawn, whatever stood it there: a real U+2026
// in a muted span outside every verse-text holder, so a drag over the passage
// never maps it to a verse and copying the passage copies the character.
const renderEllipsis = (parent: HTMLElement): void => {
  parent.createSpan({
    cls: 'scripture-study-passage-ellipsis',
    text: PASSAGE_ELLIPSIS,
  })
}

const renderFallbackNotice = (host: HTMLElement, view: PassageView): void => {
  if (view.fallbackNotice === null) return
  host.createSpan({
    cls: 'scripture-study-fallback-notice',
    text: view.fallbackNotice,
  })
}

const renderInstallCta = (
  host: HTMLElement,
  firstRun: FirstRunInstallDeps,
): void => {
  const cta = host.createSpan({
    cls: 'scripture-study-install-cta',
    attr: { role: 'button', tabindex: 0 },
    text: `Install ${firstRun.translationName}`,
  })
  let errorLine: HTMLElement | null = null
  let installing = false
  activateAsButton(cta, () => {
    if (installing) return
    installing = true
    cta.setText(`Installing ${firstRun.translationName}…`)
    cta.setAttribute('aria-disabled', 'true')
    errorLine?.remove()
    errorLine = null
    firstRun.install().catch((error: unknown) => {
      installing = false
      cta.setText(`Install ${firstRun.translationName}`)
      cta.removeAttribute('aria-disabled')
      errorLine = host.createSpan({
        cls: 'scripture-study-install-error',
        text: `Install failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      })
    })
  })
}

const renderUnavailable = (
  host: HTMLElement,
  model: ReferenceRenderModel,
  deps: ReferenceRenderDeps,
  retry: () => void,
): void => {
  const line = host.createSpan({
    cls: 'scripture-study-unavailable',
    text: unavailableText(model),
  })
  if (model.translationId === null && deps.firstRun !== undefined) {
    renderInstallCta(host, deps.firstRun)
    return
  }
  const retryIcon = line.createSpan({
    cls: 'scripture-study-retry',
    attr: { role: 'button', tabindex: 0, 'aria-label': 'Retry' },
  })
  setIcon(retryIcon, 'refresh-cw')
  activateAsButton(retryIcon, retry)
}

// Offsets index the requested translation's text, so a substituted passage
// stays read-only; a relative reference is rewritten in place like a full one.
const highlightsEditable = (
  passage: Extract<Passage, { status: 'ok' }>,
): boolean => passage.fallback === undefined

const renderTooLong = (host: HTMLElement): void => {
  host.createSpan({
    cls: 'scripture-study-too-long',
    text: TOO_LONG_TO_DISPLAY,
  })
}

const mountPassage = async (
  host: HTMLElement,
  model: ReferenceRenderModel,
  deps: ReferenceRenderDeps,
  renderPassage: PassageRenderer,
  chip: HTMLElement | null,
  citation: CitationRenderer | null,
): Promise<void> => {
  if (exceedsDisplayVerseLimit(model.reference)) {
    host.empty()
    renderTooLong(host)
    if (citation !== null && model.book !== null) {
      citation(host, {
        entries: [],
        attribution: model.book.attribution,
        fallbackNotice: null,
      })
    }
    return
  }
  host.empty()
  host.addClass('scripture-study-loading')
  host.setText(loadingText(model))
  const passage: Passage =
    model.translationId === null
      ? { status: 'unavailable' }
      : await deps.passages.passage(model.reference, model.translationId)
  host.empty()
  host.removeClass('scripture-study-loading')
  if (passage.status !== 'ok' || passage.verses.length === 0) {
    renderUnavailable(host, model, deps, () => {
      void mountPassage(host, model, deps, renderPassage, chip, citation)
    })
    return
  }
  const drawnCitation = renderPassage(host, buildPassageView(model, passage))
  if (!deps.editHighlights || !highlightsEditable(passage)) return
  const control = createPassageEditingControl(host)
  const placeControl = (citationLine: HTMLElement | null): void => {
    const slot = chip ?? citationLine
    if (slot === null) control.remove()
    else slot.appendChild(control)
  }
  const render = (options: PassageViewOptions): void => {
    host.empty()
    placeControl(renderPassage(host, buildPassageView(model, passage, options)))
  }
  placeControl(drawnCitation)
  deps.editHighlights(
    host,
    {
      highlights: model.highlights,
      underlines: model.underlines,
      excerpt: model.excerpt,
      verses: passage.verses.map((verse) => ({
        verseId: verse.verseId,
        text: verse.segments.map((segment) => segment.text).join(''),
      })),
    },
    { control, render },
  )
}

const renderAttribution = (host: HTMLElement, view: PassageView): void => {
  if (view.attribution === null) return
  host.createDiv({
    cls: 'scripture-study-attribution',
    text: view.attribution,
  })
}

// A book block has no chip (spec ticket #79): the citation line is the sole
// nav target, styled the same but wired with the chip's own click/keyboard
// activation and new-pane modifier handling. The edit-source control, made once
// for the block, is stood at the line's end each time the line is drawn.
const navigableCitation =
  (
    model: ReferenceRenderModel,
    deps: ReferenceRenderDeps,
    sourceControl: HTMLElement | null,
  ): CitationRenderer =>
  (host, view) => {
    if (view.attribution === null) return null
    const attribution = host.createDiv({
      cls: 'scripture-study-attribution scripture-study-attribution-nav',
      text: view.attribution,
      attr: { role: 'button', tabindex: 0 },
    })
    activateAsButton(attribution, (event) =>
      deps.openReference(model, { newPane: opensInNewPane(event) }),
    )
    if (sourceControl !== null) attribution.appendChild(sourceControl)
    return attribution
  }

// The walk over what a passage prints, once for every shape: a renderer says
// only how it draws an ellipsis and how it draws a verse block after the
// block before it — an ellipsis between two blocks leaves them neighbours.
type EntryDrawing = {
  ellipsis: () => void
  verse: (block: VerseBlock, previous: VerseBlock | null) => void
}

const drawEntries = (view: PassageView, draw: EntryDrawing): void => {
  let previous: VerseBlock | null = null
  for (const entry of view.entries) {
    if (entry.kind === 'ellipsis') {
      draw.ellipsis()
      continue
    }
    draw.verse(entry.verse, previous)
    previous = entry.verse
  }
}

// Scripture's `block` gives each verse its own line; a book atom is already a
// paragraph, so the same stack reads as prose instead (spec-books §4).
const renderVerseLines: PassageRenderer = (host, view) => {
  renderFallbackNotice(host, view)
  const line = (): HTMLElement =>
    host.createDiv({ cls: 'scripture-study-verse-line' })
  drawEntries(view, {
    ellipsis: () => renderEllipsis(line()),
    verse: (block) => renderSegments(line(), block),
  })
  renderAttribution(host, view)
  return null
}

const bookParagraph = (host: HTMLElement): HTMLElement =>
  host.createDiv({ cls: 'scripture-study-book-paragraph' })

const renderBookParagraphs =
  (citation: CitationRenderer): PassageRenderer =>
  (host, view) => {
    renderFallbackNotice(host, view)
    drawEntries(view, {
      ellipsis: () => renderEllipsis(bookParagraph(host)),
      verse: (block) => renderSegments(bookParagraph(host), block),
    })
    return citation(host, view)
  }

const joinBlocks = (
  host: HTMLElement,
  block: VerseBlock,
  previous: VerseBlock,
): void => {
  if (block.startsNewLine || previous.startsNewLine) host.createEl('br')
  else host.appendText(' ')
}

// A verse-atom Book's block runs as book prose (spec-books §4): its atoms
// flow together rather than one to a line, each keeping whatever breaks its
// own `lines` channel asks for; a stanza blank inside an atom opens a new run.
const renderBookProse =
  (citation: CitationRenderer): PassageRenderer =>
  (host, view) => {
    renderFallbackNotice(host, view)
    let prose = bookParagraph(host)
    drawEntries(view, {
      ellipsis: () => renderEllipsis(prose),
      verse: (block, previous) => {
        if (previous !== null) {
          if (block.startsParagraph) prose = bookParagraph(host)
          else joinBlocks(prose, block, previous)
        }
        renderSegments(prose, block)
      },
    })
    return citation(host, view)
  }

// Inline has no runs to open: a stanza blank is a blank line in the quote.
const renderVerseRun: PassageRenderer = (host, view) => {
  renderFallbackNotice(host, view)
  drawEntries(view, {
    // The gap ellipsis follows the preceding verse's text and precedes the
    // joining space, so the run reads `…6 He is thrown away.… 9Remain`.
    ellipsis: () => renderEllipsis(host),
    verse: (block, previous) => {
      if (previous !== null) {
        if (block.startsParagraph) {
          host.createEl('br')
          host.createEl('br')
        } else joinBlocks(host, block, previous)
      }
      renderSegments(host, block)
    },
  })
  return null
}

const renderBlock = (
  parent: HTMLElement,
  model: ReferenceRenderModel,
  deps: ReferenceRenderDeps,
  sourcePath: string | null,
): Promise<void> => {
  const inline = model.display === 'inline'
  // A book block's citation line is the nav target in place of the chip
  // (ticket #79); scripture blocks and inline atoms keep the chip.
  const isBookBlock = !inline && model.book !== null
  const block = parent.createDiv({
    cls: inline
      ? 'scripture-study-block scripture-study-inline-block'
      : 'scripture-study-block',
  })
  const chip = isBookBlock
    ? null
    : renderChip(
        inline ? block : block.createDiv({ cls: 'scripture-study-block-ref' }),
        model,
        deps,
      )
  const host = inline
    ? block.createSpan({ cls: 'scripture-study-passage' })
    : block.createDiv({ cls: 'scripture-study-passage' })
  // Until a citation line is drawn — a passage that cannot be shown draws
  // none — a Book block's edit-source control stands at the block's end.
  const citation = isBookBlock
    ? navigableCitation(
        model,
        deps,
        deps.editSource ? createSourceControl(block, deps.editSource) : null,
      )
    : null
  const renderPassage = inline
    ? renderVerseRun
    : citation === null
      ? renderVerseLines
      : model.book !== null && bookAtomKind(model.book) === 'verse'
        ? renderBookProse(citation)
        : renderBookParagraphs(citation)
  const mounted = mountPassage(host, model, deps, renderPassage, chip, citation)
  if (deps.intersections) {
    renderIntersections(block, model, deps.intersections, sourcePath)
  }
  return mounted
}

export const renderReference = async (
  parent: HTMLElement,
  model: ReferenceRenderModel,
  deps: ReferenceRenderDeps,
  sourcePath: string | null = null,
): Promise<void> => {
  if (model.display !== 'chip') {
    await renderBlock(parent, model, deps, sourcePath)
    renderInvalidTokens(parent, model)
    return
  }
  renderChip(parent, model, deps)
  if (deps.intersections) {
    renderIntersections(parent, model, deps.intersections, sourcePath)
  }
  renderInvalidTokens(parent, model)
}
