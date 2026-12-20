# Scripture Study — v1 Specification

Scripture Study is an Obsidian plugin that turns a vault into a full bible reading and study tool: `{curly-brace}` scripture references with styled rendering and inline/block display, a reader pane (translation switching, multi-translation verse view, intersecting-reference lookup), verse annotations as vault notes, offline translation downloads, and Strong's concordance support.

This document consolidates every decision from the [wayfinder map](https://github.com/chfourie/obsidian-bible-study/issues/1). Terminology follows the glossary in [CONTEXT.md](../CONTEXT.md); the verse-identity decision is [ADR 0001](adr/0001-bcv-encoded-verse-ids-on-kjv-grid.md); data-source findings are in [docs/research/scripture-data-sources.md](research/scripture-data-sources.md).

Plugin id: `scripture-study`. Stack: TypeScript, Svelte 5, esbuild + esbuild-svelte, vitest, eslint-plugin-obsidianmd — conventions mirrored from `obsidian-journal-folder`. The scaffold is committed and green (issue #5).

Addendum: non-biblical books (readable, referencable, cross-referencable works on the same id grid — the paragraph Books *Humility*, Andrew Murray, and *IN*, and the verse-atom Book *1 Enoch*, R. H. Charles 1912, with its Editorial marks, Line letters and Footnotes) are specified in [spec-books.md](spec-books.md).

---

## 1. Domain model

### 1.1 Verse identity — BCV ids on the Canonical Grid

- Canonical internal id of a verse: integer `BBBCCCVVV` — book 1–66 in Protestant/OSIS order, chapter, verse. John 15:4 = `043015004`. ([ADR 0001](adr/0001-bcv-encoded-verse-ids-on-kjv-grid.md))
- The grid is fixed KJV versification (~31,102 verses), translation-independent. A translation that omits/renumbers a verse has a content gap (absent key) at that grid position; the grid never changes per translation. Per-translation versification drift (≈3–5 spots, e.g. 3 John 15) is a documented content-layer limitation, not a model concern.
- A reference normalizes to `{book, ranges: [{startId, endId}]}` — a **set of verse ranges**, never crossing a book boundary. Overlap/sort/containment are plain integer interval math; enumeration/adjacency uses a versification-aware `nextVerse()` over the shipped versification data (verse counts per chapter).
- Ids are stable forever; the encoding leaves room for non-canon books later (out of v1 scope).

### 1.2 Vault reference index

- **In-memory, no persistence in v1.** Full vault scan on plugin load, deferred to `layout-ready`, chunked, with a `{`-presence pre-filter before parsing. Rebuild each load; persistent caching only if real vaults prove slow.
- **Incremental updates:** re-parse on modify (debounced), fix up on rename, evict on delete. Annotations re-indexed via frontmatter `ref`.
- **Unit stored: the occurrence** — `{file, position, normalized ranges, source: body | annotation-frontmatter}`.
- **Intersection query:** normalized reference → all occurrences sharing ≥1 verse id (translation-agnostic), grouped by file, annotations flagged as their own class. Ordering: annotations first, then file path A→Z, then position within file.

## 2. Reference grammar

Curly braces with bare space-separated tokens: `{John 15:1-17}`, `{John 15:4 nkjv}`, `{John 15:4 nkjv block}`.

- **Canon & book names:** 66-book Protestant canon, English-only v1. Case-insensitive matching against English full names + OSIS abbreviations + three-letter abbreviations; optional trailing period; `1Jn` / `1 Jn` both accepted. Lookup table is many-names → book-id, so localized tables can slot in later. Deuterocanon out of v1.
- **Verse forms:** single verse (`John 15:4`), intra-chapter range (`John 15:1-17`), whole chapter (`John 15`), chapter range (`John 2-3`), whole book (`John`), cross-chapter range (`John 15:26-16:4`), comma lists (`John 15:4,7`, `John 15:4-6,9`, `John 2, 3`, `John 2, 4:5-8`). Spaces after commas are allowed.
- **Option tokens:** translation id, display keyword (`inline` | `block`), the anchor keyword (`anchor`) and the local keyword (`local`) in any order after the reference — disjoint closed vocabularies, each matched case-insensitively, first of a kind wins. Bare (no keyword) = chip only. A whole-book reference takes option tokens once at least one of them is one, the rest highlighted as invalid like any reference's; when no token classifies, the braces are plain text, keeping `{Mark Twain}` out of the grammar.
- **Anchor rule:** `anchor` makes a full reference a Pinned Anchor: every later relative reference (`{:3}`) in the note body resolves against the nearest Pinned Anchor before it, even when an unpinned full reference stands closer; with no Pinned Anchor earlier, the nearest full reference anchors. A later pin replaces the earlier and holds to the end of the body. Any full reference can be pinned, including whole-book, whole-chapter and Book citations; on a relative reference `anchor` is an invalid token. An invalid pinned reference and a frontmatter one never anchor. The pinned chip looks no different.
- **Local rule:** `local` keeps a reference out of the Mentions, as a note in an excluded folder (§Settings — Mentions) is kept out: it neither makes its note a Mention on any surface — the Study Panel's Mentions section, the reader's ◆ markers and counts, the in-note intersection panel — nor appears among that Mention's occurrences, while the note's other references mention as usual. Valid on any reference, full or relative; it is judged per reference, so a local anchor's relative references still mention, and a relative reference marked `local` leaves its anchor mentioning. An Annotation or Cross-Reference keeps its local references. The chip renders as usual.
- **Errors:** invalid reference part (unknown book, bad structure, out-of-range chapter/verse per versification data) → the whole `{...}` renders as plain text, unstyled (interop safety valve for Templater/JSON braces). Valid reference with unknown/duplicate/conflicting trailing tokens → invalid tokens highlighted and ignored (first valid token wins), reference renders normally.
- **Escaping:** inline code spans and fenced code blocks never parsed; `\{John 15:4}` escapes to literal text. No per-note disable flag in v1.
- **Editor modes:** Reading mode renders fully. Live Preview renders identically via CodeMirror 6 decorations and keeps a reference rendered wherever the cursor goes: the cursor crosses a rendered reference in one step and a selection may span it. Its raw source shows only while the cursor, or one end of a selection, stands between its braces — which a **edit-edit-source control** (a `<>` icon in the chip, before the Passage Editing control; at the end of a Book block's citation line, or of the block itself while no line is drawn) brings about by placing the cursor before the closing brace, as Backspace pressed just after a rendered reference does (Delete just before it places the cursor after the opening brace) rather than deleting anything, and which holds for a reference still being typed. The reference renders again once the cursor leaves the braces. No partial editing UI. Source mode shows raw text.
- **Autocompletion:** typing inside an unclosed `{` pops an editor suggest: book names while the book part is typed (canonical name inserted, matched against all aliases), then option keywords (`inline`, `block`, `anchor`, `local`) and known translation ids once the verse spec is present; option kinds already used are omitted, and `anchor` is offered only after a full reference's spec, never after a relative one.

## 3. Rendering in notes

### 3.1 Bare reference (chip)

Clickable pill/chip: normalized reference text, plus translation label only when explicitly specified (`John 15:4 · NKJV`; vault-default translation shows no label), small nav icon at the end. Whole chip opens the reader at the passage. Accent color, subtle background, tag-like, visually distinct from wiki-links. One style in v1.

### 3.2 `inline` mode

A subtly tinted block holding the chip and the verse text together: the passage starts on the chip's line and runs as continuous text. No verse numbers for a single verse; superscript verse numbers for multi-verse references. Never a scroll box. No attribution line; the chip's translation label is the citation. A reference of more than 180 verses does not render the passage — the chip stays, and a muted one-liner ("Reference too long to display") stands in for the text (same cap as block and the Study Panel; whole chapters still fit, Psalm 119 being 176).

### 3.3 `block` mode

The same tinted block, with the chip on its own line above the passage. Body = one verse per line, superscript verse numbers always. Muted attribution line at the bottom (see §3.6). Same 180-verse cap as inline: over the cap, chip plus the too-long one-liner, no passage fetch.

### 3.4 Red-letter

Words of Christ styled red (theme-adjustable CSS variable) wherever verse text renders — inline, block, reader — when the translation data marks them; silently absent otherwise.

### 3.4a Christ Quote

A note author's own quotation of Christ, written `c"Abide in me"` or `c“Abide in me”`. Grammar: a lowercase `c` at a word start (line start, or after whitespace or punctuation), immediately followed by a straight `"` or curly `“` opening mark; the quote ends at the first closing mark of the same kind (`"` or `”`) within the same paragraph. A paragraph ends at a blank line, a fence, a heading, a list item, a table row or a deeper blockquote line, and a table cell is a paragraph of its own; a plain continuation line, whether indented or under a `>`, stays in the paragraph it follows. Anything else — mid-word `c` (`Isaac"…"`), capital `C"`, a closing mark of the other kind, an unterminated quote, or one closing only in a later paragraph — is plain text. Single quotes never take part.

Rendering: the `c` is hidden and the quote, marks included, is wrapped in the red-letter class of §3.4, so it uses the same CSS variable as translation red-letter; no setting, reader option or new CSS. Inline markdown inside the quote renders as usual and stays red; a reference chip inside it renders as its usual chip. An ellipsis inside the quote — a run of three or more dots or the one-character `…` — is the author's elision, not a word of Christ, and keeps the normal text colour on every rendering path. Several Christ Quotes in one paragraph each render independently. Same in Reading mode, Live Preview (the `c` reappears only while the cursor or selection touches the quote; the colour stays) and the Study Panel's rendered Annotation bodies; Source mode shows the raw text.

Exclusions: inline code, fenced code blocks and frontmatter are never scanned, as for references. Escape: a backslash before the opening mark (`c\"…"`) keeps the text literal, `c"…"` with no backslash and no colour, detected from note source as reference escapes are. Before a curly mark (`c\“…”`) markdown leaves the backslash in the rendered text, since it only swallows `\` before ASCII punctuation; the render strips it all the same, so both escapes read alike. Christ Quotes are decoration only — never an Occurrence, never indexed, no effect on Mentions, Annotations or Cross-References. The reader's Red letter option and the Derived red letter setting govern translation text only and never hide a Christ Quote.

### 3.5 Async states

Chip renders immediately in all modes. Loading → subtle shimmer/placeholder ("Loading John 15:4…"), text swaps in. Unavailable (offline/error) → muted one-liner ("John 15:4 (NKJV) unavailable offline") with retry icon — degraded state, never an error box. Cache refresh after expiry swaps silently.

### 3.6 Selection & attribution

Rendered verse text is normal selectable/copyable DOM text. Attribution rule: if the translation's stored metadata carries a copyright string, show it; if absent (public domain), show nothing. Block: bottom attribution line. Inline: none. No manual curation, no popovers. Page-footer aggregation rejected for v1.

### 3.7 Page Break

A **Page Break** (CONTEXT.md) is a body line whose trimmed text is exactly `===`, with a blank line or the note edge before it; frontmatter counts as the edge, so the body's first line can be one. Text may follow on the very next line and starts the new page; a marker that another `===` or `---` line underlines is a heading, not a Page Break. Lines in frontmatter, fenced code, list items, tables, blockquotes and callouts are never Page Breaks; spaces around the marker are tolerated, but a marker indented four or more spaces, or by a tab, is an indented code block and never a Page Break; `=== more` is a paragraph; `===` under a line of text stays the setext heading underline it always was; `===` right under a heading, a horizontal rule or a fence close renders as a paragraph of plain text and is no Page Break; `\===` is the escape and renders as the plain text `===`; `---` stays a horizontal rule.

Reading view: the post-processor replaces a top-level paragraph holding only the marker (or lifts the marker line off the front of the paragraph it opens) with one block element carrying a plugin class, the Lucide `separator-horizontal` icon and the label "page break". On screen it shows as a dashed rule in the theme's rule colour with a centered pill in the reference-chip family, muted text, not selectable. The element carries a trailing modifier when no non-blank line follows it in the note source. Obsidian's PDF export renders through reading view, so a print media rule is the whole export form: the element's visuals vanish (no height, rule or pill) and `break-after: page` turns the page; the trailing form breaks nothing, so two consecutive Page Breaks yield a blank page and one at the end of the note never adds an empty trailing page.

Live Preview shows the same indicator as a widget over the marker line when no cursor or selection touches it, raw text when one does, trailing or not. The `pageBreaks` setting (§8 General, "Page breaks", default on) carried in the shared render context switches every surface off at once, leaving `===` ordinary text. Only notes carry Page Breaks — the reader and Study Panel surfaces are untouched by the term, though an Annotation body rendered in the Study Panel goes through the same post-processor.

## 4. Reader pane

An Obsidian workspace leaf. Prototype (visual reference until implementation): [prototypes/reader-pane-prototype](../prototypes/reader-pane-prototype).

- **One layout with two independent toggles**, each with a global settings default plus in-pane switching (in-pane state is ephemeral per-pane workspace state, never written back to settings):
  1. **Nav** — book/chapter picker as *left tree panel* or *breadcrumb top links* with prev/next chapter steppers.
  2. **Layout** — *verse-per-line* or *continuous prose* (continuous honors pericope/paragraph data when provided).
- **Companion material lives in the Study Panel**, never in the reader: clicking a verse selects it (shift-click extends the span) and the panel shows its details. The reader pane itself renders scripture text only.
- **Multi-translation verse view:** stacked (abbreviation + text, one under another; full translation name as tooltip), not columns. The fallback translation is never substituted here — unavailable translations show an unavailable row.
- **Indicators:** trailing marks after verse text — ● annotation (amber), ◆n intersecting notes (blue).
- **Entry points:** nav icon/chip on a rendered reference opens the reader at that passage (current-passage highlight: tint + left bar; dismissible entry-context banner); the command-palette entry and the ribbon panel's **Open scripture reader** always open the scripture side, at the position scripture was last left (a reader sitting inside a book comes back out; one already on scripture keeps its place), and Cmd/Ctrl-activating opens it in a reader tab of its own.
- **Shared elements:** translation pill switcher in the toolbar; per-translation copyright attribution line under the chapter; Strong's mode toggle (§7.3).

## 5. Annotations

- **Schema:** `ref` is the only frontmatter key — raw grammar string without braces (e.g. `John 15:4-6,9`). Canonicalized when the plugin writes it; any valid grammar string accepted hand-typed. No translation/created/type/tags keys. Invalid `ref` → note silently not indexed as an annotation. Any note with a valid `ref` is an annotation, however created.
- **Folder & filenames:** one configurable folder, default `Annotations/`, created on demand, organization-only — identity lives in frontmatter, so a moved/renamed note keeps working. Filename = canonicalized ref with `:` → `.` (`John 15.4-6,9.md`); collisions suffix ` 1`, ` 2`, ….
- **Template:** optional template-file setting (default none). Create flow copies the template body then sets `ref` (overwriting any in the template). No variable substitution in v1 (Templater/core Templates remain compatible).
- **Create-from-reader:** "Annotate" on a verse or multi-verse selection (ref = the span); command-palette "New annotation" prompts for a ref pre-filled from an open reader. Note opens in a split beside the reader, cursor on the first body line; indicators update immediately via index create events.
- **Reader display:** one folded row per annotation in the Study Panel, titled by its scripture address with the note's own name muted beside it — the slot References give the translation label — so two annotations on one address are told apart while folded, with the References row grammar — chevron and heading toggle it by click or keyboard, and an open row renders the note's whole markdown body in the panel's own scroll (no inner scroll box), read-only. Which rows stand open is remembered per tab for the tab's lifetime, keyed by the note's path, so a re-sort or a save changes no fold; a tab the panel has no memory of starts its annotations folded, or open where the global “Annotations start expanded” setting (default off) says so — flipping that setting reaches only the tabs that have arranged no annotation row, leaving the rest as the reader left them, and References rows start folded whatever it says. The Annotations heading carries the collapse-all / expand-all pair the References heading carries, acting on the annotation rows alone, beside the reader's add-annotation action. The edit icon stands in the row's trailing slot, where References place the open-in-reader icon, shown while the row's head is hovered or the icon focused, and opens the note in an editor split — a new pane with the Cmd/Ctrl modifier; modify events refresh on save. No rule divides the rows: they keep the References rows' spacing. Ordering is a global setting: creation date oldest-first (default) or file path A→Z.
- **In-note intersection surface:** annotations appear there too, grouped first ("Annotations", then "Mentions"). The count indicator and its panel are screen-only: a print media rule hides them, so a PDF export shows the rendered reference without the ● / ◆ counts.

## 5a. Cross-references

- **Concept:** a symmetric, n-ary connection between References (CONTEXT: Cross-Reference); a vault note per connection (ADR 0015 supersedes 0003).
- **Schema:** three frontmatter keys. `type: cross-reference` declares the note; `refs` is a YAML list of grammar strings without braces, one per member; `summary` is a one-line string. Canonicalized when the plugin writes them (grammar form, never the citation label); any valid grammar string accepted hand-typed. Missing `type` or missing `refs` → not a cross-reference, silently (body still indexes as a mention). A note carrying `ref` as well is also an Annotation; both index. A member that fails to parse (typo, uninstalled Book) is skipped but preserved verbatim through every plugin rewrite, keeping its place in the list — its original index, or trailing the list once the list is shorter than that — and, where there are several, their relative order. Fewer than two parseable members still indexes; the two-member floor is a strip rule only.
- **Indexing:** each parseable member is an occurrence with source `cross-reference-frontmatter`, position 0. A cross-reference note is never a Mention, whatever its body references, and marks no verse and counts in no in-note intersection — unless it carries `ref` too, when it marks and counts as the Annotation it also is. A declared note stays indexed with no parseable member at all, so a later edit reaches it.
- **Folder & filenames:** one configurable folder (default `Cross-References/`), created on demand, organisation-only. Filename = first two members' labels joined with ` + `, then ` (+n)` for further members, `:` → `.`; collisions suffix ` 1`, ` 2`, …. Regenerated after a member edit only while the current name is the one the plugin last generated for the members the note held — members as written, so a member the plugin can no longer parse still counts toward the `(+n)`, and a trailing number reads as the plugin's own collision suffix, so a suffixed note follows its members without taking a further suffix; a hand-renamed note, and one whose first two members include text the plugin cannot parse, keep their name. A summary-only edit never renames. The rename goes through Obsidian's file manager, so links to the note follow it.
- **Template:** optional template-file setting (default none). Create copies the template then sets the three keys, overwriting any of them in the template. A configured path with no file there is no error: the note is composed without a template.
- **Body:** free-form, the user's own. The plugin never writes it after create. Rewrites touch only the `refs` block and `summary` key; every other key, key order and the body stay byte-identical.
- **Create/edit/delete:** the reader's collection strip is the sole create surface (no command). It gathers members and the summary on create and on edit. Delete moves the note to trash via Obsidian's configured trash behaviour. A save or delete the vault refuses leaves the strip open, showing "Could not save: …" / "Could not delete: …".
- **Study Panel row:** every member — the passage in view's own leading, so what is on screen anchors the row — then the summary, then two icons — edit (opens the strip seeded with the note's parseable members and its summary) and note (opens the note beside the reader; modifier click → new tab, as a member reference opens). The note icon is filled when the body has non-whitespace content and outlined otherwise, tooltips "Open note (has notes)" / "Open note". Template boilerplate counts as content. Row order per the existing Bible-order-led-by-the-viewed-chapter rule. Refresh flows from vault index events.
- **In-note surface:** a cross-reference note focused as a tab lists its members as the passages it references, via the frontmatter-occurrence path annotations already use.

## 6. Translations: modules and storage

> **v1.1 revision** (multi-API grilling, 2026-08-16): the online tier (API.Bible: per-passage fetch, expiring passage cache, FUMS, API key) and the getBible source are **removed**. All translations are downloadable modules. Catalogue source: **bolls.life**. This is a personal-use licensing stance — bolls serves copyrighted texts (NIV, ESV, NKJV, LSB…) without publisher agreements, so community-store submission is off the table while they're included.

### 6.1 Sources

- **bolls.life** — the sole catalogue source. Catalogue: `https://bolls.life/static/bolls/app/views/languages.json` (149 translations, 31 languages; fetched live with a bundled snapshot fallback). Full-translation dumps: `https://bolls.life/static/translations/<ID>.json`. Book numbering matches the 1–66 grid; no red-letter markup (red-letter stays dormant for bolls modules); NKJV `comment` cross-references are dropped at normalize time.
- **BSB release artifact** — the tagged BSB module published as a GitHub release on this repo (§7.1), unchanged.
- **KJV is always tagged**, sourced from bolls: its dump carries word-level `<S>` Strong's tags, normalized into the same word-span format as BSB, `strongsTagged` manifest capability set (mirrors the single-module decision made for BSB — no plain/tagged split).

### 6.2 Module storage

- Modules live in the plugin data dir (e.g. `.obsidian/plugins/scripture-study/modules/`), never as vault files, never synced. Each device re-downloads; synced `data.json` carries installed-module ids so a fresh device offers one-click re-download.
- **Normalize at download time** into one plugin-owned format: per-book JSON keyed by verse id, plus `manifest.json` (id, name, language, license/copyright string, source, source checksum, format version, capability flags):

  ```
  modules/web/
    manifest.json
    001.json … 066.json
  ```

- Read path is source-agnostic (`verse id → text`); content gaps = absent keys. The manifest feeds the settings list, the block attribution line, and update detection (no source checksums from bolls — update = re-download).

### 6.3 Fallback ladder

Requested translation → single configurable **offline fallback translation** (restricted to installed offline modules, defaults to first installed) → unavailable state with install CTA. Never silent: the chip/block names the translation actually served (e.g. "WEB *(NKJV unavailable)*"). Applies to reading surfaces only — never the reader's stacked view.

### 6.4 First run

Nudge only: reader/blocks show an "install a translation" CTA with **BSB** as the suggested one-click default (tagged; Strong's mode lights up once the dictionaries are also enabled in settings — the nudge installs only the translation). Nothing downloads without consent.

## 7. Strong's

**In scope v1, lookup-only** (occurrence search is out of scope).

### 7.1 Data & modules

- **Tagged translations: BSB and KJV.** BSB is built from the public-domain Berean `bsb_tables.tsv` (word-level `Str Heb`/`Str Grk` columns, verified). One BSB module, always tagged, downloadable, not bundled.
- **Repo-side pipeline:** a one-off script in `scripts/` converts the TSV to per-book JSON with word-level tag spans + manifest; artifacts published as a GitHub release on this repo. The plugin downloads pre-normalized JSON (fetch, checksum-verify, store) — no on-device TSV parsing. The release artifact is BSB's *only* source (avoids drift between Berean revisions and the tag snapshot).
- **Capability model:** Strong's-tagging is a per-translation capability — manifest flag, tags stored as inert spans beside verse text. KJV's tags come from bolls' `<S>` markup at normalize time (§6.1) — the v1 out-of-scope ruling on tagged KJV is superseded by the v1.1 source change.
- **Dictionaries:** STEPBible TBESH/TBESG (CC BY 4.0) as a shared separate module serving all tagged translations; "Enable Strong's" downloads only the dictionaries.

### 7.2 Interaction

Reader-toolbar **Strong's mode** toggle, visible only when the viewed translation is tagged and the dictionaries are installed; default configurable like other reader toggles. In Strong's mode, tapping a word renders its entries (Strong's number, original-script lemma, transliteration, short gloss, TBESH/TBESG definition, CC BY attribution line) in the Study Panel. Multiple tags stack entries in tag order. No hover popup; normal reading/selection stays inert. Untagged translations simply lack the feature.

## 8. Settings

Plain `PluginSettingTab` + `Setting` API (Svelte permitted for the translation list if the imperative API gets painful). Five sections:

1. **General** — Default translation (dropdown: installed downloadable modules + enabled online translations); Offline fallback translation (dropdown: installed offline modules only). Bootstrap rules: auto-set to first candidate when one appears; on deletion, reassign to first remaining or unset (back to nudge state); disabled placeholder ("No translations installed — see Translations below") when empty. Page breaks (toggle, default on) — renders a line holding only `===` as a Page Break in notes and PDF export (§3.7), off when another plugin claims the marker.
2. **Translations** — Language filter (default English, persisted); management list per §6: one flat list from the bolls catalogue + BSB, per-row actions (Download/progress/Update/Delete), Strong's badge on tagged translations (BSB, KJV). No API key, no online rows (v1.1).
3. **Strong's** — Enable Strong's toggle (downloads/removes the dictionaries module), note pointing at badged translations when none installed, STEPBible CC BY attribution.
4. **Reader** — three toggle defaults: Navigation (tree / breadcrumb), Layout (verse-per-line / continuous), Strong's mode (off / on). Defaults seed new panes only; in-pane switches are ephemeral.
5. **Annotations** — Folder (folder-suggest, default `Annotations/`), Template file (file-suggest, default none), Display ordering (creation oldest-first default / path A→Z), Annotations start expanded (toggle, default off).
6. **Cross-references** — Folder (folder-suggest, default `Cross-References/`), Template file (file-suggest, default none).
7. **Mentions** — Excluded folders: a folder-suggest entry adds a vault folder to a list, each listed folder with a Remove. A note in an excluded folder, or in any folder below it, is never a Mention on any surface — the Study Panel's Mentions section, the reader's ◆ markers and counts, the in-note intersection panel — while what it declares (Annotation, Cross-Reference) still shows. Folders match on whole path segments (`Journal` excludes `Journal/2026/…`, not `Journal Notes/…`); entries are stored trimmed of blanks and slashes, once each, blanks dropped. The index keeps the notes, filtering at query time, so a note moved out or a folder struck from the list reappears at once, and open surfaces refresh without a restart.

Ruled out of the v1 surface: bare-ref display-mode setting (display mode comes from grammar tokens only — keeps source portable), chip style variants, first-run nudge configuration, cache TTL/size caps (compliance constants).

## 9. Architecture

Components and their dependency direction (each consumes only what's above it):

1. **Versification data** — static verse-counts-per-chapter table (KJV grid); validation, `nextVerse()`, ordinal↔BCV mapping.
2. **Reference core** — grammar parser (book-name table, verse forms, option tokens, error rules) producing normalized references; interval math on verse ranges.
3. **Vault index** — occurrence scanning/updating, intersection query (§1.2).
4. **Module layer** — module download/normalize/store (bolls client + BSB release client), manifests, fallback resolution (§6).
5. **Rendering** — Reading-mode post-processor + Live Preview CM6 decorations for chip/inline/block; async states; red-letter; attribution (§3).
6. **Reader pane** — workspace leaf, toggles, stacked view, indicators, entry points (§4).
7. **Annotations** — schema, create flows, reader/in-note display (§5); cross-references as sibling notes (§5a).
8. **Strong's** — tagged-module spans, dictionaries module, Strong's mode UI (§7); plus the repo-side BSB build pipeline in `scripts/`.
9. **Settings tab** — §8, thin over the layers above.

### Suggested implementation order

1. Versification data + reference core (pure, fully unit-testable).
2. Vault index + intersection query.
3. Module layer with one downloadable translation end-to-end.
4. Note rendering (chip → inline → block), async states.
5. Reader pane shell + nav + layout toggles; entry points.
6. Fallback ladder + attribution.
7. Annotations.
8. BSB build pipeline + tagged module + Strong's dictionaries + Strong's mode.
9. Settings tab completion + first-run nudge polish.

Steps 1–5 need no API key and deliver a usable offline reader; 6–9 layer on independently.

## 10. Out of scope for v1

- Strong's occurrence search ("other places this number appears").
- User-supplied module import (translations & dictionaries) — motivating case requires DRM circumvention.
- Tagged KJV (needs STEPBible TAGNT/TAHOT alignment work; only ready-made source is license-shaky).
- Deuterocanon / non-English book names / localized grammar.
- Persistent index cache; per-translation versification mapping; page-footer attribution aggregation; multiple chip styles; inline length expander (capped instead: §3.2); general non-bible reference block type (superseded — [spec-books.md](spec-books.md) §4: normal display modes cover books, no separate callout); community-store release (own effort, post-spec).

## 11. Open items (non-blocking)

- Local repo folder rename to `obsidian-bible-study` — user's call.
