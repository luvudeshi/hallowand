# Requirements: blog post page

Issue #122. One static page at `/blog/` that tells how Hallowand was built.

## Requirement 1: the page

1.1 WHEN a person opens `/blog/` THE page SHALL show the post with one `h1`, a title and a description.
1.2 THE page SHALL load no script. It is plain HTML and CSS.
1.3 THE page SHALL be listed in `vite.config.ts` so the build writes `dist/blog/index.html`.

## Requirement 2: the look follows design.md

2.1 THE stylesheet SHALL take every colour and font family from `kit/styles/tokens.css`. It holds no colour value of its own.
2.2 THE text SHALL be left-aligned in one reading column no wider than 41rem.
2.3 WHEN the window is 1040 px wide or more THE page SHALL show the list of sections in the margin.
2.4 THE only motion SHALL be the planchette beside that list, and only WHEN the reader allows motion.
2.5 THE focus ring SHALL be `3px solid var(--spectral)`.

## Requirement 3: the words

3.1 THE page SHALL hold no draft marks such as `[CONFIRM]`, no em dashes and no exclamation marks in its text.
3.2 THE words SHALL be the team's own text, unchanged.
