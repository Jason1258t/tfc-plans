---
name: css-modules
description: Site styles — where CSS lives (CSS Modules, shared/ui, theme tokens), the rules that keep it predictable (camelCase, data-* instead of template classes, cascade layers, third-party DOM), the class audit (scripts/ui/classes.mjs), and proving "nothing changed visually" with before/after screenshots (scripts/ui/shots.mjs). Use for any style change, «вынеси кнопку/инпут в shared», «почисти мёртвые стили», «проверь, что ничего не поехало», and for moving a component's CSS.
---

# Site styles: rules → class audit → screenshots → ship

The site's CSS Modules migration is finished: every component owns its styles in `X.module.css` next to `X.tsx`,
repeated UI lives once in `src/shared/ui`, app-wide tokens and base styles in `src/app/theme`. This skill is how to
work inside that layout. **A refactor must look exactly the same** — visual changes only when the user asked.

Workflow (task, worktree, commit, ship) — skill `dev-session` / `ship`. Everything the user sees — Russian.

## Layout

```
src/app/theme/          global, loaded once from main.tsx
  index.css             `@layer theme, ui;` + `@import './x.css' layer(theme)` for each file below
  tokens.css            :root variables (colors, radii, shadows, fonts, --header-h), dark theme
  base.css              reset, html/body, form font inherit, links, focus ring, selection
  legacy-ui.css         only the shared fade-in animation
  markdown.css          .md content (react-markdown output — tag selectors, must stay global)
  utilities.css         generated item chips, layout/text helpers (.row, .grow), .empty, .sr-only, .crash, .hide-sm
src/shared/ui/          reusable UI, no business logic, no Firestore, no page knowledge
  Button.tsx  Button.module.css          flat: one component = one .tsx + its .module.css
  Segmented/                             a folder only for a multi-file component; index.ts exports only the public part
  index.ts                              re-exports ONLY the public API: import { Button, Input } from '@/shared/ui'
src/pages/<x>/          page slice: <X>Page.tsx + .module.css, ui/Y.tsx + ui/Y.module.css, index.ts
```

- Used by **one** page → that page's `ui/`; by **2+** pages → `shared/ui` (pure UI) or an `entities/…` slice (knows a
  domain object). Layout helpers `.row` / `.grow` stay theme utilities — no `Stack`/`Row` wrappers.
- A new global rule goes into the matching theme file, never into page CSS. No global CSS outside `src/app/theme`.

## Rules

- **Tokens only.** Colors, radii, shadows, fonts — `var(--…)` from `tokens.css`; a reused literal becomes a token.
- **Class names.** kebab-case in CSS, camelCase in code: `.task-row` → `styles.taskRow` (`vite.config.ts`:
  `localsConvention = 'camelCaseOnly'`; `styles['task-row']` is `undefined`). `import styles from './X.module.css'`,
  combine with `cx` from `@/shared/lib`.
- **State and variants — attributes, not template classes:** `aria-pressed`, `aria-selected`, `aria-expanded`,
  `disabled`, `data-variant="primary"`, `data-kind={kind}` → `.tab[aria-selected='true']`. `` `k-${kind}` `` does not
  survive modules — a `data-*` attribute or an explicit map `{ add: styles.kAdd, … }`.
- **Cascade layers.** `app/theme/index.css` declares `@layer theme, ui` and imports each theme file with
  `layer(theme)`; shared UI and page modules stay **unlayered**, so they always win. Keep that order in a mechanical
  change. A passed `className` does not automatically win — match the existing specificity and prove it with
  screenshots. Moving shared UI into its own layer is a separate change with its own baseline; never hide a regression
  with `!important`.
- **Third-party DOM** (CodeMirror `.cm-*`, `cm-live-markdown` `.lmd*`, remark-gfm `.task-list-item`): keep the name
  global, scoped under a local class — `.editor :global(.cm-content) { … }`. No `:global` for our own classes.
- **Shared components:** semantic props (`variant`, `size`, `icon`, `block`), pass-through of native props, `ref`
  forwarding for inputs, `className` merged last. No outer margins inside — spacing belongs to the parent. No domain
  knowledge or domain CSS in `shared/ui` (recipe status is a badge in `shared/pack-data`; the nutrition cell style
  belongs to the reference page). Export it from `shared/ui/index.ts`, short Russian JSDoc on props. A component
  lifted out of page CSS looks pixel for pixel like the old rule — `classes.mjs <class>` lists every rule that styles
  it, page overrides included.
- **Breakpoints:** test the real ones — `hide-sm` at 600 px, importance pills hidden at 560 px — not just 1440 and 390.
- **Onboarding targets are tags/roles/aria/text**, never class names (`src/lib/onboarding.ts`). A class target becomes
  a hash and the step silently falls back to the middle of the screen. After changing markup or labels, open the tour
  of the page and check every step highlights the right element.
- Generic state words (`.active`, `.on`, `.selected`, `.done`, `.primary`) mean different things in different files —
  each module has its own. `Modal` renders through a portal into `body`: page descendant selectors don't reach it.

## Class audit — `scripts/ui/classes.mjs`

```bash
npm run ui:classes -- --css <file.css>              # every class of the file, grouped
npm run ui:classes -- --component src/pages/X.tsx   # what the component takes and from which CSS
npm run ui:classes -- <class> [<class>…]            # all rules + all usages of a class
npm run ui:classes -- --dupes --dir src/pages       # repeated declaration sets → shared/ui candidates
npm run ui:classes -- --check                       # styles.x missing in a module = typo → exit 1; unused module classes
```

| Group                      | Meaning                                  | What to do                                                                    |
| -------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------- |
| свой                       | used only by files importing this CSS    | move into the module                                                          |
| ОБЩИЙ                      | used by files that don't import it       | find the owner: a child component → its own module; repeated UI → `shared/ui` |
| ЧУЖОЙ                      | defined elsewhere, here only an override | a prop/variant of the shared component, or a local class via `className`      |
| НЕ НАЙДЕН                  | no usage anywhere                        | delete — **only this group**                                                  |
| слово в строке / шаблонный | a dynamic class built in code            | read the code → `data-*`                                                      |
| рисует библиотека          | class from node_modules                  | keep global, `:global(...)` under a local class                               |

`[стилизуется ещё в …]` — other files style the same class: screenshot those pages too. **`⚠ СЕЛЕКТОРЫ В КОДЕ`** — code
finds elements by class (tour targets, `querySelector`): rewrite to tags/aria **before** converting, or the selector
silently finds nothing. The script reads the TS AST: a class built far from `className` shows as «слово в строке»; it
never claims «НЕ НАЙДЕН» for a word that appears in any string.

## Screenshots — `scripts/ui/shots.mjs`

Take them for any style change: **`before` right before the first edit**, `after` right after the last one.

```bash
npm run ui:shots -- list
npm run ui:shots -- capture before --only <page>     # desktop 1440×900 + mobile 390×844 (scale 2, touch UA), full page
npm run ui:shots -- capture after  --only <page>
npm run ui:shots -- diff before after                # ✓ ≤ 0.1 % changed pixels and same size; ✗ writes diff PNGs
```

- Scenarios — `scripts/ui/scenarios.json` (`path`, `waitFor`, `actions`, `fullPage`, `mask`, `theme`), named
  `<page>.<state>`; add one for every state the change touches (tabs, dialogs, empty/error, dark theme for the main
  view) and commit it with the branch. **Selectors use tags and a11y, never our class names** (`main`,
  `[role=dialog]`, `input[aria-label='…']`, `clickText`): a class becomes a hash after a move. No stable hook → add an
  `aria-label` **before** the change.
- Mobile is a real touch device (scale 2, Pixel UA): `(hover: none)` rules apply there and nowhere in the desktop
  shots.
- Shots land in `$TMPDIR/tfc-shots/<branch>/<before|after>`. Installed Chrome (or `CHROME_PATH`), a persistent profile
  with nick `ClaudeTest`, onboarding off, animations frozen; `TFC_SHOTS_PROFILE=<dir>` overrides the profile, a profile
  held by another run falls back to the next free `shots-profile-N`, several captures at once are fine. The worktree
  has no `node_modules` of its own — Vite takes packages and fonts from the main checkout (`server.fs.allow`), so the
  shots render Inter; no `npm ci` or symlink.
- **Open every ✗ diff PNG** and the pair of shots; fix until ✓ except changes the user asked for. A height change is
  always a real layout change. **Open a baseline before accepting a zero diff** — an empty picture proves nothing.
- Data is live Firestore: a diff only in a data row is noise — say so. A large shot matrix — local fixtures/data, not
  new shared records (50k reads/day). Unsure whether a diff is yours — rebuild the baseline with the old files
  (`git show HEAD:<path> > <path>`, `capture before2`, put your version back, `capture after2`, `diff`). Never
  `git stash` — it is shared between worktrees.
- Dev server of the worktree: the port `worktree_add` printed (`npm run dev -- --port <port> --strictPort`; Claude Code
  app: `preview_start name=wt-<short>`). **Stop it before `ship`** — a running Vite breaks the worktree removal.
  Temporary React fixtures need a root HTML entry (Vite injects the Refresh preamble); copy pack data as
  `cp -R public/. public/` into the worktree, never `public public`; remove fixtures and check `git status` before commit.

## Moving a component's CSS

1. `classes.mjs --css <file>` and `--component`: inventory; rewrite «СЕЛЕКТОРЫ В КОДЕ» to a11y hooks; take `before`.
2. `git mv X.css X.module.css`, `import styles from './X.module.css'`. Moving files and converting CSS are **separate
   branches** — otherwise the shots mix two changes.
3. In the module: delete «НЕ НАЙДЕН»; «ЧУЖОЙ» overrides → local classes; descendant selectors into the child's module
   or a passed `className`; `@media` blocks move with their rules at the same breakpoints.
4. In TSX: `className={cx(styles.taskRow, selected && styles.selected)}`; shared UI → components. Keep the DOM
   structure and element types — selectors, a11y and tests by text rely on them.
5. `classes.mjs --check`, `npx tsc -b && npm run lint`, `npx prettier --write <changed files>`, `capture after`,
   `diff`, the shots of the other users of a touched shared component; browser console clean; the page tour.
6. Remove the old global import; nothing may import a deleted file. Docs: only if _how to style things_ changed
   (a new shared component, a new rule) — `docs/state/site-ui.md` → «Styles». Stop the dev server, `ship`.
