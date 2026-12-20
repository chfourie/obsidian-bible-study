import { scanReferenceMatches } from '../reference'
import {
  modelFromParsed,
  type ReferenceRenderModel,
  type RenderContext,
} from './reference-render-model'
import { elisionsIn, type ElisionRange } from './red-letter'
import { scanChristQuotes } from './scan-christ-quotes'
import { scanPageBreaks } from './scan-page-breaks'

export type DocRange = {
  from: number
  to: number
}

export type ReferenceDecorationSpec = {
  kind: 'reference'
  start: number
  end: number
  model: ReferenceRenderModel
}

// The prefix is shown again, not the quote, while the cursor or a selection
// touches the quote.
export type ChristQuoteDecorationSpec = {
  kind: 'christ-quote'
  prefix: number
  start: number
  end: number
  prefixHidden: boolean
  elisions: ElisionRange[]
}

export type PageBreakDecorationSpec = {
  kind: 'page-break'
  start: number
  end: number
  trailing: boolean
}

export type LiveDecorationSpec =
  ReferenceDecorationSpec | ChristQuoteDecorationSpec | PageBreakDecorationSpec

type Span = { start: number; end: number }

const overlapsRange = (span: Span, range: DocRange): boolean =>
  span.start < range.to && span.end > range.from

const touches = (span: Span, selection: DocRange): boolean =>
  selection.from <= span.end && selection.to >= span.start

const visible = (span: Span, visibleRanges: readonly DocRange[]): boolean =>
  visibleRanges.some((range) => overlapsRange(span, range))

const touched = (span: Span, selections: readonly DocRange[]): boolean =>
  selections.some((selection) => touches(span, selection))

const visibleUntouched = <T extends Span>(
  spans: readonly T[],
  visibleRanges: readonly DocRange[],
  selections: readonly DocRange[],
): T[] =>
  spans.filter(
    (span) => visible(span, visibleRanges) && !touched(span, selections),
  )

// A rendered reference is one step for the cursor, so only the edit-source
// control or typing the token itself stands a selection end between the braces.
const standsInside = (span: Span, position: number): boolean =>
  position > span.start && position < span.end

const sourceShowing = (span: Span, selections: readonly DocRange[]): boolean =>
  selections.some(
    ({ from, to }) => standsInside(span, from) || standsInside(span, to),
  )

const referenceSpecs = (
  doc: string,
  visibleRanges: readonly DocRange[],
  selections: readonly DocRange[],
  context: RenderContext,
): ReferenceDecorationSpec[] =>
  scanReferenceMatches(doc, { translationIds: context.knownTranslationIds })
    .filter(
      (match) =>
        visible(match, visibleRanges) && !sourceShowing(match, selections),
    )
    .map((match) => ({
      kind: 'reference',
      start: match.start,
      end: match.end,
      model: modelFromParsed(match.parsed, context, match.relativeSpec),
    }))

const christQuoteSpecs = (
  doc: string,
  visibleRanges: readonly DocRange[],
  selections: readonly DocRange[],
): ChristQuoteDecorationSpec[] =>
  scanChristQuotes(doc)
    .map(({ prefix, close }) => ({
      quote: { prefix, start: prefix + 1, end: close + 1 },
      // Visibility and touch run from the prefix, not the spec's `start`, so
      // touching the c counts as touching the quote.
      span: { start: prefix, end: close + 1 },
    }))
    .filter(({ span }) => visible(span, visibleRanges))
    .map(({ quote, span }) => ({
      kind: 'christ-quote',
      ...quote,
      prefixHidden: !touched(span, selections),
      elisions: elisionsIn(doc, quote.start, quote.end),
    }))

const pageBreakSpecs = (
  doc: string,
  visibleRanges: readonly DocRange[],
  selections: readonly DocRange[],
  context: RenderContext,
): PageBreakDecorationSpec[] =>
  context.pageBreaks
    ? visibleUntouched(scanPageBreaks(doc), visibleRanges, selections).map(
        ({ start, end, trailing }) => ({
          kind: 'page-break',
          start,
          end,
          trailing,
        }),
      )
    : []

// Scans the full document so fence state, frontmatter, and escape context
// carry into the visible ranges, then keeps only the visible matches.
export const liveDecorationSpecs = (
  doc: string,
  visibleRanges: readonly DocRange[],
  selections: readonly DocRange[],
  context: RenderContext,
): LiveDecorationSpec[] => [
  ...referenceSpecs(doc, visibleRanges, selections, context),
  ...christQuoteSpecs(doc, visibleRanges, selections),
  ...pageBreakSpecs(doc, visibleRanges, selections, context),
]
