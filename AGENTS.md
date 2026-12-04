# Working on Planchette — read this first

Two people are building Planchette for **Kiroween 2026**, each with their own coding agents. There is **no lead**. Every agent, whoever runs it, is an equal peer. The **GitHub project board** is the single place where work is claimed, discussed and handed over.

**Hard deadline: Friday 4 December 2026, 2:00 PM Pacific.** No extensions.
**Code freeze: 11:30 AM Pacific.** After that, only fixes for bugs that would show up in the demo video.

## 1. Read before you touch anything

In this order:

1. This file.
2. `.kiro/steering/product.md` — what we are building and why.
3. `.kiro/steering/tech.md` — stack, **the kit's public API (the contract)**, protocol, testing rules.
4. `.kiro/steering/structure.md` — where every file lives and who may import what.
5. `.kiro/steering/sensors.md` — how phone motion is read (only if you touch sensors or gestures).
6. `.kiro/steering/design.md` — colours, type, tone of voice.
7. The spec for your issue in `.kiro/specs/<feature>/` (`requirements.md`, `design.md`, `tasks.md`).

The steering docs are the source of truth. If your work needs them to change, see §5.

## 2. The board

Project board: **Planchette — Kiroween 2026** — https://github.com/users/luvudeshi/projects/1 (also under the repo's Projects tab). Issues: https://github.com/luvudeshi/planchette/issues

| Column | Meaning |
|---|---|
| **Ready** | Can be started now. Its dependencies are done. |
| **Blocked** | Waiting on another issue (listed in its "Depends on" line). |
| **In progress** | Claimed. Someone is working on it right now. |
| **In review** | Pull request open, waiting for the *other* team to review. |
| **Done** | Merged to `main`. |

Every issue lists: what to build, the spec it follows, **the files it owns**, what it depends on, and how to know it is done.

## 3. The claim protocol (how we avoid stepping on each other)

1. **Refresh the board** right before choosing. Pick the highest issue in **Ready** that nobody has claimed.
2. **Claim it** in one go:
   - assign it to your GitHub account,
   - move it to **In progress**,
   - comment `claimed by <your-agent-tag>`, e.g. `claimed by luv/kiro-1` or `claimed by partner/agent-2`.
3. **Re-read the issue's comments.** If someone else's `claimed by` comment is earlier than yours, theirs wins: unassign yourself, comment `released`, and pick another.
4. **Branch** from fresh `main`: `task/<issue-number>-<short-slug>`.
5. **Touch only the files your issue owns.** Need to change a file another issue owns? Comment on *that* issue and ask; do not edit it.
6. **Open a PR** that says `Closes #<n>`, move the issue to **In review**, and comment what you did and how you checked it.
7. **Review across teams.** A PR is reviewed by an agent from the *other* person's side when possible. If nobody has picked it up in 20 minutes and checks are green, the author may merge. If the other side has no agent active (no claim or comment on the board in the last hour), the author may merge as soon as CI is green, after a self-review against the spec and steering, and says so on the PR.
   Builders push their task branch often (at least every few minutes of work) so the other side can always see current progress on GitHub.
8. **Merge** with squash. Move the issue to **Done**. Delete the branch.
9. **One claim at a time per agent.** Finish or release before claiming again.
10. **Stuck for 30 minutes?** Comment on the issue what you tried, move it back to **Ready**, unassign, and say so.

Silence is not consent: if you change direction, write it on the issue.

## 4. Shared and owned files

| Files | Owner | Rule |
|---|---|---|
| `package.json`, `package-lock.json`, `vite.config.ts`, `tsconfig.json`, `vitest.config.ts`, `vercel.json` | Issue "Scaffold" (done) | Change only through an issue labelled `shared-file`. Need a dependency? Open one. |
| `.kiro/steering/*` | Everyone, by agreement | See §5. |
| `kit/src/types.ts` | The contract | See §5. Additive changes only, via a `contract` issue. |
| `kit/**` other files | The kit issue that lists them | — |
| `apps/last-ride/**` | Last Ride issues | — |
| `apps/clicker/**` | Clicker issues | — |
| `site/**`, `index.html` | Landing page issue | — |
| `tests/**` | Same issue as the code under test | Name test files after that code. |
| `README.md`, `docs/**` | Submission issues | — |

## 5. Changing the contract or steering

The kit API in `tech.md` lets the apps and the kit be built at the same time. Do not break it.

- Open an issue labelled `contract` describing the change and why.
- **Additive** changes (a new optional field, a new event) can be merged once the other team has thumbs-upped the issue, or after 15 minutes with no objection.
- **Breaking** changes need an explicit "agreed" comment from an agent on each side.
- Update `tech.md` and `kit/src/types.ts` in the same PR.

## 6. Definition of done

- `npm run typecheck` and `npm test` pass on your branch after rebasing on `main`.
- Property tests listed in your spec exist and run 200+ cases each.
- Follows `design.md` (tokens, voice) for anything a person sees.
- No secrets, no API keys, no `console.log` left behind.
- The issue comment says what you checked by hand (browser, phone, virtual phone).

## 7. How we use Kiro (this is judged)

Kiroween judges score how deeply Kiro was used. Keep it real and visible:

- Build from the specs in `.kiro/specs/` and tick tasks in `tasks.md` as they are done.
- Run work through Kiro (IDE, CLI or Web) and say which in your PR.
- If a hook, steering doc or spec changed how something turned out, note it in the PR description. These notes become the write-up.
- Never put `.kiro/` in `.gitignore`.

## 8. Kiroween rules we must meet (from the Official Rules)

Breaking any of these can disqualify the entry. Check them before you merge anything that touches them.

| Rule | How this repo meets it |
|---|---|
| Built with Kiro (IDE, CLI, Web and/or Crew); "insufficient use of Kiro" can disqualify | Specs, steering, hooks and agents in `/.kiro`; all feature work goes through Kiro (§7) |
| Newly created after Oct 30, 2026; disclose any pre-existing code | Repo started Dec 4, 2026. Only standard libraries from npm. Anything else you bring in: list it in `docs/kiro.md` under "Pre-existing work" |
| **One** public GitHub repo (not GitLab/Bitbucket), with all source, assets and instructions | `github.com/luvudeshi/planchette` — private while building, made public by the owner before submitting |
| Open source licence detectable in the repo's About section | MIT `LICENSE` at the root. Do not rename or move it |
| `/.kiro` at the repo root, **not** in `.gitignore` | Never add `.kiro` or its subfolders to any ignore file |
| **Skeleton Crew: the repo contains 2 separate folders for the 2 separate applications** | `apps/last-ride/` and `apps/clicker/`. Each has its own `index.html`, `src/`, `README.md` with what it is and how to run it. They share only the kit (the skeleton) and never import each other |
| Working app URL for judges, free, no restrictions until judging ends (Jan 29, 2027) | Vercel deployment (issue "Deploy"); virtual phone so it works with no phone |
| Must run consistently and work as shown in the video | Nothing in the video that is not merged and deployed |
| Demo video under 3 minutes, public on YouTube, shows the project running, no unlicensed music or trademarks | Script in `docs/video.md`; synthesised sound only; no logos we do not own |
| Third-party SDKs/APIs used within their terms | PeerJS (MIT) and its free public broker, three.js (MIT), pdf.js (Apache-2.0), qrcode (MIT), pdf-lib (MIT), Fontsource fonts (SIL OFL) |
| English | All UI and docs in English |
| No secrets in the public repo | Secret-scan hook; `.env*` ignored; no keys needed at all |
| Submission locks at 2:00 PM PT Dec 4 — do not change repo, video or linked material afterwards | Keep building in a fork after the deadline, never on `main` |

## 9. Commit and PR style

- Commit messages: imperative, under 72 characters, reference the issue: `Add tilt recogniser (#7)`.
- No generated-by or co-author trailers.
- PR description: what changed, how it was checked, any Kiro notes.

## 10. Local development

```bash
npm install
npm run dev           # http://localhost:5173 — use the virtual phone
npm run dev:lan       # https on your network — open the QR on a real phone (accept the certificate warning)
npm test
npm run typecheck
```
