import {
  Prec,
  RangeSet,
  RangeValue,
  StateEffect,
  type Extension,
  type Range,
} from '@codemirror/state'
import {
  Decoration,
  EditorView,
  keymap,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view'
import { editorInfoField, editorLivePreviewField } from 'obsidian'
import { rewriteCueTokens, type CueLists } from '../highlights'
import type {
  CueWriteOptions,
  HighlightCueWriter,
  HighlightEditContext,
  PassageEditingOptions,
} from './highlight-editing'
import {
  liveDecorationSpecs,
  type LiveDecorationSpec,
} from './live-decoration-specs'
import { renderPageBreakIndicator } from './page-break-indicator'
import { ELISION_CLASS, RED_LETTER_CLASS } from './red-letter'
import {
  sameRenderModel,
  type ReferenceRenderModel,
  type RenderContext,
} from './reference-render-model'
import { renderReference, type ReferenceRenderDeps } from './render-reference'

const RED_LETTER_DECORATION = Decoration.mark({ class: RED_LETTER_CLASS })
const ELISION_DECORATION = Decoration.mark({ class: ELISION_CLASS })

const HIDDEN_PREFIX = Decoration.replace({})

class RenderedReference extends RangeValue {}

const RENDERED_REFERENCE = new RenderedReference()

const NO_RENDERED_REFERENCES = RangeSet.of<RenderedReference>([])

type LiveDecorations = {
  decorations: DecorationSet
  renderedReferences: RangeSet<RenderedReference>
}

const NO_DECORATIONS: LiveDecorations = {
  decorations: Decoration.none,
  renderedReferences: NO_RENDERED_REFERENCES,
}

// Where a delete key pressed against a rendered reference puts the cursor
// instead: just inside the brace it was pressed against, so the source shows
// and the next press takes one character, not the whole token.
const positionInsideReference = (
  references: RangeSet<RenderedReference>,
  cursor: number,
  pressedAgainst: 'end' | 'start',
): number | null => {
  const inside: number[] = []
  references.between(cursor, cursor, (from, to) => {
    if (pressedAgainst === 'end' && to === cursor) inside.push(to - 1)
    if (pressedAgainst === 'start' && from === cursor) inside.push(from + 1)
  })
  return inside[0] ?? null
}

const stepIntoReference = (
  view: EditorView,
  references: RangeSet<RenderedReference>,
  pressedAgainst: 'end' | 'start',
): boolean => {
  const { main, ranges } = view.state.selection
  if (ranges.length !== 1 || !main.empty) return false
  const inside = positionInsideReference(references, main.head, pressedAgainst)
  if (inside === null) return false
  view.dispatch({ selection: { anchor: inside }, scrollIntoView: true })
  return true
}

export const renderContextChangedEffect = StateEffect.define<null>()

// A write made from Passage Editing rebuilds the widget it came from, since
// the token changed; the mode belongs to the author, not the widget, so the
// occurrence rebuilt at the same place from the token just written opens in
// the mode again. A token changed from anywhere else rebuilds without it
// (spec story 55).
type PassageEditingResumeTarget = { start: number; source: string }

const resumePassageEditingEffect =
  StateEffect.define<PassageEditingResumeTarget>()

export const refreshRenderedReferences = (view: EditorView): void =>
  view.dispatch({ effects: renderContextChangedEffect.of(null) })

// Editing highlights needs the document position of the token the widget
// replaced; the widget owns that, so it hands the popover a writer that turns
// a fresh cue set back into note text.
export type HighlightEditingSupport = (
  host: HTMLElement,
  context: HighlightEditContext,
  write: HighlightCueWriter,
  passageEditing: PassageEditingOptions,
) => () => void

type WidgetHighlightEditing = {
  attach: HighlightEditingSupport
  translationIds: () => readonly string[]
}

// Cues belong to the one occurrence the widget replaced. A position that does
// not spell the token out is abandoned rather than searched around: an
// identical token elsewhere in the note is a different occurrence.
export const verifiedTokenStart = (
  doc: string,
  position: number,
  source: string,
): number | null =>
  doc.slice(position, position + source.length) === source ? position : null

const tokenStart = (
  view: EditorView,
  holder: HTMLElement,
  source: string,
): number | null =>
  verifiedTokenStart(view.state.doc.toString(), view.posAtDOM(holder), source)

export class ReferenceWidget extends WidgetType {
  #detachEditing: (() => void) | null = null
  #resumePassageEditing: boolean

  constructor(
    private readonly source: string,
    private readonly model: ReferenceRenderModel,
    private readonly deps: ReferenceRenderDeps,
    private readonly sourcePath: string | null = null,
    private readonly editing: WidgetHighlightEditing | null = null,
    resumePassageEditing = false,
  ) {
    super()
    this.#resumePassageEditing = resumePassageEditing
  }

  override eq(other: ReferenceWidget): boolean {
    return (
      other.source === this.source &&
      other.sourcePath === this.sourcePath &&
      sameRenderModel(other.model, this.model)
    )
  }

  override toDOM(view: EditorView): HTMLElement {
    const holder = createSpan({ cls: 'scripture-study-reference' })
    void renderReference(
      holder,
      this.model,
      this.#renderDeps(view, holder),
      this.sourcePath,
    )
    return holder
  }

  override destroy(): void {
    this.#detachEditing?.()
    this.#detachEditing = null
  }

  #renderDeps(view: EditorView, holder: HTMLElement): ReferenceRenderDeps {
    const editing = this.editing
    const deps: ReferenceRenderDeps = {
      ...this.deps,
      editSource: () => this.#showSource(view, holder),
    }
    if (editing === null) return deps
    return {
      ...deps,
      editHighlights: (host, context, surface) => {
        this.#detachEditing?.()
        this.#detachEditing = editing.attach(
          host,
          context,
          (cues, options) =>
            this.#writeCues(view, holder, cues, editing.translationIds(), options),
          { surface, resume: this.#takeResume() },
        )
      },
    }
  }

  // The source shows while the cursor stands between the braces, so the
  // cursor goes before the closing one, where an option token is typed.
  #showSource(view: EditorView, holder: HTMLElement): void {
    const start = tokenStart(view, holder, this.source)
    if (start === null) return
    view.dispatch({
      selection: { anchor: start + this.source.length - 1 },
      scrollIntoView: true,
    })
    view.focus()
  }

  // The DOM may be drawn again for the same widget; only the first drawing
  // after the mode's own write resumes it.
  #takeResume(): boolean {
    const resume = this.#resumePassageEditing
    this.#resumePassageEditing = false
    return resume
  }

  #writeCues(
    view: EditorView,
    holder: HTMLElement,
    cues: CueLists,
    translationIds: readonly string[],
    options?: CueWriteOptions,
  ): void {
    const start = tokenStart(view, holder, this.source)
    if (start === null) return
    const rewritten = rewriteCueTokens(this.source.slice(1, -1), cues, {
      translation: this.model.translationId,
      translationIds,
      reference: this.model.reference,
    })
    const insert = `{${rewritten}}`
    view.dispatch({
      changes: { from: start, to: start + this.source.length, insert },
      effects:
        options?.passageEditing === true
          ? [resumePassageEditingEffect.of({ start, source: insert })]
          : [],
    })
  }
}

// CodeMirror lets no view plugin add block decorations, so the indicator
// replaces the marker line's text as an inline widget; the cursor can still
// land at either end of the line, and the raw text returns while it does. A
// click on the indicator is left to the editor for the same reason.
export class PageBreakWidget extends WidgetType {
  constructor(private readonly trailing: boolean) {
    super()
  }

  override eq(other: PageBreakWidget): boolean {
    return other.trailing === this.trailing
  }

  override toDOM(): HTMLElement {
    return renderPageBreakIndicator(this.trailing)
  }

  override ignoreEvent(): boolean {
    return false
  }
}

const hasRenderContextChange = (update: ViewUpdate): boolean =>
  update.transactions.some((transaction) =>
    transaction.effects.some((effect) =>
      effect.is(renderContextChangedEffect),
    ),
  )

const passageEditingResumeTarget = (
  update: ViewUpdate,
): PassageEditingResumeTarget | null => {
  for (const transaction of update.transactions) {
    for (const effect of transaction.effects) {
      if (effect.is(resumePassageEditingEffect)) return effect.value
    }
  }
  return null
}

const livePreviewToggled = (update: ViewUpdate): boolean =>
  update.state.field(editorLivePreviewField) !==
  update.startState.field(editorLivePreviewField)

export const createLivePreviewExtension = (
  contextProvider: () => RenderContext,
  deps: ReferenceRenderDeps,
  highlightEditing?: HighlightEditingSupport,
): Extension => {
  const editing: WidgetHighlightEditing | null =
    highlightEditing === undefined
      ? null
      : {
          attach: highlightEditing,
          translationIds: () => contextProvider().knownTranslationIds,
        }
  const buildDecorations = (
    view: EditorView,
    resume: PassageEditingResumeTarget | null,
  ): LiveDecorations => {
    if (!view.state.field(editorLivePreviewField)) return NO_DECORATIONS
    const selections = view.state.selection.ranges.map((range) => ({
      from: range.from,
      to: range.to,
    }))
    const sourcePath =
      view.state.field(editorInfoField, false)?.file?.path ?? null
    const decorate = (spec: LiveDecorationSpec): Range<Decoration>[] => {
      switch (spec.kind) {
        case 'reference': {
          const source = view.state.sliceDoc(spec.start, spec.end)
          return [
            Decoration.replace({
              widget: new ReferenceWidget(
                source,
                spec.model,
                deps,
                sourcePath,
                editing,
                resume?.start === spec.start && resume.source === source,
              ),
            }).range(spec.start, spec.end),
          ]
        }
        case 'christ-quote':
          return [
            ...(spec.prefixHidden
              ? [HIDDEN_PREFIX.range(spec.prefix, spec.prefix + 1)]
              : []),
            RED_LETTER_DECORATION.range(spec.start, spec.end),
            ...spec.elisions.map(({ from, to }) =>
              ELISION_DECORATION.range(from, to),
            ),
          ]
        case 'page-break':
          return [
            Decoration.replace({
              widget: new PageBreakWidget(spec.trailing),
            }).range(spec.start, spec.end),
          ]
      }
    }
    const specs = liveDecorationSpecs(
      view.state.doc.toString(),
      view.visibleRanges,
      selections,
      contextProvider(),
    )
    // Quote and Page Break ranges follow the reference ranges, so the
    // concatenation is not in offset order; let the set sort it.
    return {
      decorations: Decoration.set(specs.flatMap(decorate), true),
      renderedReferences: RangeSet.of(
        specs
          .filter((spec) => spec.kind === 'reference')
          .map((spec) => RENDERED_REFERENCE.range(spec.start, spec.end)),
      ),
    }
  }

  return ViewPlugin.fromClass(
    class {
      live: LiveDecorations

      constructor(view: EditorView) {
        this.live = buildDecorations(view, null)
      }

      get decorations(): DecorationSet {
        return this.live.decorations
      }

      update(update: ViewUpdate): void {
        if (
          update.docChanged ||
          update.selectionSet ||
          update.viewportChanged ||
          livePreviewToggled(update) ||
          hasRenderContextChange(update)
        ) {
          this.live = buildDecorations(
            update.view,
            passageEditingResumeTarget(update),
          )
        }
      }
    },
    {
      decorations: (value) => value.decorations,
      // A rendered reference is one step for the cursor, and a selection
      // spanning it deletes it whole; its source shows only when asked for —
      // by its edit-source control, or by a delete key pressed against it —
      // never by walking into it.
      provide: (plugin) => {
        const rendered = (view: EditorView): RangeSet<RenderedReference> =>
          view.plugin(plugin)?.live.renderedReferences ?? NO_RENDERED_REFERENCES
        return [
          EditorView.atomicRanges.of(rendered),
          Prec.high(
            keymap.of([
              {
                key: 'Backspace',
                run: (view) => stepIntoReference(view, rendered(view), 'end'),
              },
              {
                key: 'Delete',
                run: (view) => stepIntoReference(view, rendered(view), 'start'),
              },
            ]),
          ),
        ]
      },
    },
  )
}
