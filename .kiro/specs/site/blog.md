# Blog post page: requirements, design and tasks

Issue #122. One static page at `/blog/` that tells how Hallowand was built.

### Requirement 1: the page

1.1 WHEN a person opens `/blog/` THE page SHALL show the post with one `h1`, a title and a description.
1.2 THE page SHALL load no script. It is plain HTML and CSS.
1.3 THE page SHALL be listed in `vite.config.ts` so the build writes `dist/blog/index.html`.

### Requirement 2: the look follows design.md

2.1 THE stylesheet SHALL take every colour and font family from `kit/styles/tokens.css`. It holds no colour value of its own.
2.2 THE text SHALL be left-aligned in one reading column no wider than 41rem.
2.3 WHEN the window is 1040 px wide or more THE page SHALL show the list of sections in the margin.
2.4 THE only motion SHALL be the planchette beside that list, and only WHEN the reader allows motion.
2.5 THE focus ring SHALL be `3px solid var(--spectral)`.

### Requirement 3: the words

3.1 THE page SHALL hold no draft marks such as `[CONFIRM]`, no em dashes and no exclamation marks in its text.
3.2 THE words SHALL be the team's own text, unchanged.

## Design

Files: `blog/index.html`, `blog/blog.css`, one line in `vite.config.ts`, `tests/unit/blog.test.ts`.

- No TypeScript. Fonts load through CSS `@import` of the Fontsource files, then `kit/styles/tokens.css`.
- Top bar, skip link, button and quiet link match the home page.
- Wide windows: a two-column grid, `17rem` for the section list and up to `41rem` for the post. The list is sticky.
- The planchette beside the list moves with a CSS scroll timeline (`animation-timeline: scroll(root block)`), inside
  `prefers-reduced-motion: no-preference` and `@supports`. Without support it rests beside the first line.
- The three problems are a counted list, so they keep numbers. Other lists use an ember dot.

### Correctness properties

1. Every `var(--x)` in `blog/blog.css` is a token from `kit/styles/tokens.css` or is defined in the file.
2. No hex, `rgb(` or `hsl(` colour value appears in `blog/blog.css`.
3. `animation` appears only inside the reduced-motion block.

## Tasks

- [x] 1. Write `blog/index.html` with the post (1.1, 1.2, 3.1, 3.2)
- [x] 2. Write `blog/blog.css` from the tokens (2.1 to 2.5)
- [x] 3. Add the page to `vite.config.ts` (1.3)
- [x] 4. Write `tests/unit/blog.test.ts` (properties 1 to 3, requirements 1.1 to 1.3 and 3.1)
