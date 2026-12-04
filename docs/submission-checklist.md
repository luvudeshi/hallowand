# Submission day checklist

Deadline: **Friday 4 December 2026, 2:00 PM Pacific.** No extensions; late entries are not accepted. The submission locks at the deadline — do not change the repo, video or linked pages after it.

Items marked **(you)** need a human. Everything else is done or being done by the agents.

## 1. Real-phone test — 15 minutes **(you)**

On the laptop open https://planchette-mocha.vercel.app. Phone on the same Wi-Fi.

| Check | Expected | Result |
|---|---|---|
| Open **Last Ride**, scan the QR with the phone camera | Phone page opens; "Tap to let the spirits feel your hand."; after the tap, laptop shows "It moves." | |
| Hold the phone sideways like a wheel, turn it **clockwise** | Kart steers **right** | |
| Flip the phone to the other landscape direction, re-centre, turn clockwise | Still steers **right** | |
| Hold right thumb zone / left thumb zone | Accelerate / brake | |
| Shake the phone | Soul boost fires | |
| Open **Clicker**, "Try the sample deck", scan | Laser dot appears | |
| Point the phone **right** / **up** | Dot moves **right** / **up** | |
| Tap right / left | Next / previous slide | |
| Hold spotlight / ink | Dims around the dot / draws | |
| Phone shows slide number, timer, next-slide image, notes | Yes | |
| On a laptop with no phone, press "No phone? Borrow a ghost one." | Both apps playable with the keyboard | |

If a direction is reversed, tell the agent exactly which check failed (e.g. "clockwise steers left in landscape with the top edge to the left"). The fix goes into `.kiro/steering/sensors.md` first, then code.

## 2. Record the video — 45 minutes **(you)**

Script and shot list: [`docs/video.md`](video.md). Under 3:00. Public on YouTube. Start the upload as early as possible — uploads and processing can take a long time.

## 3. Tools disclosure — 5 minutes **(you and your teammate)**

The Kiroween FAQ says work done in another AI coding tool does not count as Kiro use and should be disclosed. Fill in the "Tools used besides Kiro" section of [`docs/kiro.md`](kiro.md) in your own words: which issues each of you built through which Kiro surface (IDE, CLI, Web), and anything else used. Your teammate asked to write their side themselves (comment on issue #13). Then delete the "To be completed" note.

## 3a. Make the repository public **(you)**

GitHub → `luvudeshi/planchette` → Settings → General → Danger zone → Change visibility → Public. Then check the repo page's **About** box shows **MIT license**. The agents keep the repo free of secrets (CI checks every push), but glance at the latest CI run before flipping.

Run the final rules check after it is public:

```bash
node scripts/check-kiroween.mjs --final
```

## 4. Bonus prizes — optional **(you)**

- **Blog (2,000 credits, top 100):** publish [`docs/blog.md`](blog.md) on dev.to, Medium, Hashnode or the AWS Builder Center under your name, after reading it and making it sound like you. It must say it was written for the Kiroween 2026 hackathon (the draft's first line does). Must be published before the deadline.
- **Social Blitz (Kiro Pro+ for 3 months, 5 winners):** a post on X, LinkedIn, Instagram or TikTok that **starts with `#KiroweenHackathon26`** and shares your favourite thing about Kiro and how it changed how you approach development. Judged on original thoughts vs AI writing — write this one yourself.

## 5. Devpost form **(you)** — finish by 12:45 PM

Text is in [`docs/devpost.md`](devpost.md); the Kiro write-up is [`docs/kiro.md`](kiro.md).

- [ ] Project name, tagline, description (inspiration / what it does / how we built it / challenges / accomplishments / learned / next)
- [ ] Category: **Skeleton Crew**
- [ ] Bonus prizes ticked: Best Demo; Blog and Social Blitz only if posted
- [ ] App URL: https://planchette-mocha.vercel.app (no login needed)
- [ ] GitHub URL: https://github.com/luvudeshi/planchette (public)
- [ ] YouTube URL (public)
- [ ] "How Kiro was used" — paste from `docs/kiro.md`
- [ ] Built with: kiro, kiro-cli, typescript, vite, webrtc, peerjs, pdf.js, canvas, web-audio, fast-check, vitest, vercel
- [ ] Teammate added to the Devpost project and has **accepted** the invite
- [ ] Blog / social URLs if used
- [ ] **Submit** (not just save as draft)

## Rules re-check (from the Official Rules)

- [x] Built with Kiro; `/.kiro` at the repo root, not ignored (CI)
- [x] New project, started 4 December 2026; no pre-existing code
- [x] Open source licence (MIT) in the repo
- [x] Skeleton Crew: two separate app folders, `apps/last-ride/` and `apps/clicker/` (CI)
- [x] No secrets in the repo (CI + Kiro secret-scan hook)
- [ ] Repo public **(you)**
- [ ] Video under 3 minutes, public on YouTube, shows it running, no unlicensed music **(you)**
- [ ] Working app URL free for judges until 29 January 2027 — keep the Vercel project alive
