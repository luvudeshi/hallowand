# Design: blog post page

Files: `blog/index.html`, `blog/blog.css`, one line in `vite.config.ts`, `tests/unit/blog.test.ts`.

- No TypeScript. Fonts load through CSS `@import` of the Fontsource files, then `kit/styles/tokens.css`.
- Top bar, skip link, button and quiet link match the home page.
- Wide windows: a two-column grid, `17rem` for the section list and up to `41rem` for the post. The list is sticky.
- The planchette beside the list moves with a CSS scroll timeline (`animation-timeline: scroll(root block)`), inside
  `prefers-reduced-motion: no-preference` and `@supports`. Without support it rests beside the first line.
- The three problems are a counted list, so they keep numbers. Other lists use an ember dot.

## Correctness properties

1. Every `var(--x)` in `blog/blog.css` is a token from `kit/styles/tokens.css` or is defined in the file.
2. No hex, `rgb(` or `hsl(` colour value appears in `blog/blog.css`.
3. `animation` appears only inside the reduced-motion block.
