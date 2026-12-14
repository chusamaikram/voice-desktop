# Plan 0006: Marketing landing page (master plan)

Status: **draft for review**. Nothing is built yet. This is the plan to approve before building.

## 1. Goal and success metrics

Turn visitors into **installed, signed-in, dictating users** of Voice for Windows.

| Metric                                | Target (first 90 days) | How we measure                                   |
| ------------------------------------- | ---------------------- | ------------------------------------------------ |
| Visitor → download click              | ≥ 8%                   | `download_click` event                           |
| Download → first dictation            | ≥ 40%                  | server: first `usage_events` row per new profile |
| Visitor → waitlist/email (macOS, Pro) | ≥ 3%                   | form submits                                     |
| Largest Contentful Paint (mobile, 4G) | < 2.0 s                | Lighthouse CI, real-user web-vitals              |
| Lighthouse accessibility              | 100                    | Lighthouse CI                                    |

These are working targets, not promises. Measure for two weeks, then reset them.

## 2. Positioning

- **One-liner:** _Speak anywhere on Windows. Voice types it, cleaned up, in any app._
- **Audience, in order:**
  1. Knowledge workers who write all day (email, Slack, docs).
  2. Developers writing tickets, PR descriptions and AI prompts.
  3. People with RSI or accessibility needs.
  4. Non-native English writers (Enhanced mode polishes grammar).
- **Differentiators** (all real today; claim only what ships):
  - **Works in every app:** text appears live, word by word, where your cursor is.
  - **Instant or Enhanced:** raw speed, or AI clean-up in Natural / Professional / Casual / Email style.
  - **One shortcut:** tap to toggle or hold to talk; a pill you can drag shows it's listening.
  - **Many languages,** including auto-detect for mixed-language speech.
  - **Privacy:** we don't store your transcripts; usage is counted in minutes only. API keys stay on our server, never on your PC.
- **Never claim:** offline mode, macOS or mobile (until they ship), "100% accurate", or fake user numbers. Use no testimonials until we have real, consented ones.

## 3. Information architecture

Single long page `/`, plus:

- `/download`
- `/pricing` (an anchor on `/` at launch)
- `/privacy`
- `/terms`
- `/changelog`
- `/security`

### Page sections, in order

1. **Header** (sticky, blurred background): logo; links to How it works, Features, Pricing and FAQ; "Sign in" (opens the app's download page); **Download for Windows** button.
2. **Hero**
   - Headline: one-liner and supporting line.
   - Main button: **Download for Windows (free)**. Secondary: **See it in action** (scrolls to the demo).
   - Small print: "Windows 10/11 · Free plan: 30 min/day". Pull limits from the live config so they never go stale.
   - Visual: the actual pill over an email draft, with a looping, captioned typing animation (CSS/Lottie, no video autoplay with sound).
3. **Live demo: the AI part** (section 5).
4. **How it works:** three steps (press shortcut → speak → text appears) with small looping clips.
5. **Instant vs Enhanced:** side-by-side "as spoken" vs "enhanced", with a style switcher (Natural, Professional, Casual, Email). Use pre-generated real outputs from our own pipeline, labelled as examples.
6. **Works everywhere:** a grid of app categories (email, chat, docs, IDEs, browsers). Show generic icons only, no third-party logos without permission.
7. **Languages:** chips rendered from the live enabled-language list (`GET /v1/public/config`, section 7), plus "auto-detect".
8. **Privacy and security:** plain-language promises, each linking to `/privacy` and `/security`.
9. **Pricing:** Free (30 min/day) and Pro (600 min/day). Limits are read from config; prices are set by the business. Include a FAQ on what a "minute" is.
10. **FAQ:** 8–10 real questions (shortcut conflicts, admin rights, antivirus/SmartScreen, data, languages, cancelling).
11. **Final call to action:** download, plus "Get notified for macOS" (email capture).
12. **Footer:** legal, status page, contact, socials.

## 4. Design

- **Same brand as the dashboard:** reuse its theme tokens (accent indigo→violet gradient, dark surfaces, type scale) through a shared `packages/ui-tokens` CSS file, so the app, dashboard and site look like one product.
- **Light and dark:** default to the system setting; the hero works in both.
- **Motion:** subtle and purposeful, honouring `prefers-reduced-motion`. No scroll-jacking.
- **Imagery:** real UI captures at 2x, served as WebP/AVIF with `width`/`height` set. No stock photos of people at laptops.
- **Accessibility:** WCAG 2.2 AA, visible focus, captions on every clip, all text at least 4.5:1 contrast, keyboard-only checks.

## 5. AI-powered features

1. **Try it in the browser.**
   - Visitors press a button, speak for up to **15 seconds**, and watch live words appear, then the Enhanced version.
   - Uses the same server pipeline through a new **public demo endpoint**:
     - Anonymous; at most 15 s of audio, 3 tries per IP per day, and a global daily budget cap (for example 300 demo minutes/day), then it pauses with a friendly message.
     - No storage of audio or text; logs hold metrics only.
     - Bot protection before the mic opens: Cloudflare Turnstile or similar. This is a new external service; it needs your approval and an account.
     - Separate rate-limit bucket and kill switch in dashboard **Configuration** (`demo_enabled`, `demo_daily_minutes`).
   - Fallback when the mic is denied or the demo is paused: pre-recorded clips.
2. **Style playground (no mic).** Paste or pick a messy sentence and see it rewritten in the four styles. It uses the LLM only (cheap), is rate-limited the same way, and limits input to 500 characters. Good for SEO pages too.
3. **"Write in your language".** The demo detects the spoken language (multi) and shows the language chip. This shows off the language list.
4. **AI in the content process (internal, not on the page).**
   - Draft FAQ and comparison pages with an LLM, then have a human edit and check every fact. Never auto-publish.
   - Generate image alt text, then have a human review it.

The demo spends money on every use. The budget cap and kill switch are mandatory. Paid APIs are called only from our server (company rule).

## 6. Technology

| Choice      | Recommendation                                                                      | Why                                                                                                        | Alternative                                                           |
| ----------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Framework   | **Astro 5 static site** in `apps/landing`                                           | Pages ship as plain HTML (best LCP and SEO); React islands only for the demo. Works in our npm workspaces. | Vite + React with prerendering (no new framework, weaker SEO tooling) |
| Styling     | Tailwind 4 plus shared tokens                                                       | Same as the dashboard                                                                                      | —                                                                     |
| Demo island | React + WebAudio (`AudioWorklet` → 16 kHz PCM) over the existing WebSocket protocol | Reuses `stt.session`                                                                                       | —                                                                     |
| Hosting     | Render **static site**, like the dashboard                                          | One provider; security headers in `render.yaml`                                                            | Cloudflare Pages                                                      |
| Analytics   | Plausible or Umami (cookieless)                                                     | No cookie banner needed; privacy promise holds                                                             | GA4 (needs consent)                                                   |
| Forms       | Server endpoint `/v1/public/waitlist` → Supabase table, double opt-in email         | Keeps data in our own database                                                                             | Third-party form service                                              |

New dependencies need approval, with exact versions, at build time: `astro`, `@astrojs/react`, `@astrojs/sitemap`, and Turnstile (external).

## 7. Server work this needs

- `GET /v1/public/config`: public, cached 5 min. Enabled languages, plan limits, and whether the demo is on. No user data.
- `WS /v1/public/demo/stream`: anonymous demo stream with the limits in section 5. Reuses `DictationSession`, with a short max session time and a separate quota store.
- `POST /v1/public/enhance-demo`: style playground (500 characters, rate-limited, budget-capped).
- `POST /v1/public/waitlist`: email, validated, rate-limited, double opt-in.
- Dashboard **Configuration**: a "Public site" block (demo on/off, daily demo minutes, waitlist on/off), and Overview charts for demo use and downloads.

## 8. SEO and content

- **Every page:** title and meta description, Open Graph/Twitter cards (generated image), `SoftwareApplication` and `FAQPage` JSON-LD, sitemap, robots, canonical URLs.
- **Intent pages** (one per month, human-edited):
  - "Voice typing for Windows"
  - "Dictation for Slack / Outlook / VS Code"
  - "Speech to text in Urdu / Hindi / Arabic" (from the enabled languages)
  - "Voice to text for RSI"
- `/changelog` kept up to date from release notes, which shows the product is alive.

## 9. Download and trust

- `/download` detects Windows, links the signed installer (MSI/NSIS from `tauri build`), and shows the version, size and SHA-256.
- **Code signing is required before launch** so SmartScreen doesn't scare users away. The certificate is a business purchase.
- A "Not on Windows?" email capture.

## 10. Legal and privacy

- `/privacy` and `/terms` reviewed by a human or lawyer. Describe exactly: email sign-in via Supabase, audio streamed to Deepgram, text sent to the selected LLM provider for Enhanced mode, no transcript storage, usage minutes stored.
- Cookieless analytics, so no consent banner is needed. If marketing pixels are ever added, add a consent banner at the same time.

## 11. Delivery phases

| Phase | Scope                                                                                                  | Est.     |
| ----- | ------------------------------------------------------------------------------------------------------ | -------- |
| 0     | Approve this plan, the copy and pricing; buy domain and code-signing cert                              | business |
| 1     | `apps/landing` Astro scaffold, shared tokens, header/hero/footer, legal stubs, deploy to Render static | 2–3 days |
| 2     | All static sections, real UI captures, FAQ, pricing from `/v1/public/config`, SEO basics, analytics    | 3–4 days |
| 3     | Style playground (LLM, rate-limited) and dashboard demo controls                                       | 2 days   |
| 4     | Live mic demo (WebAudio, public WS, Turnstile, budget cap)                                             | 3–4 days |
| 5     | `/download` with signed builds, waitlist double opt-in, changelog                                      | 2 days   |
| 6     | Lighthouse CI budgets, a11y pass, launch checklist, first two SEO pages                                | 2 days   |

Each phase is its own branch and PR. The demo phases (3–4) are high-risk because they are public endpoints that spend money: they need a security review before merge.

## 12. Risks

- **Demo abuse drives up STT/LLM cost:** per-IP and global caps, bot check, kill switch, and alerts when 80% of the daily budget is used.
- **Overclaiming:** copy review against section 2's "never claim" list before each release.
- **SmartScreen warnings on unsigned builds:** code signing in phase 0.
- **Stale numbers on the page:** limits and languages come from the API, never hard-coded.

## 13. Open decisions for you

1. Prices for Pro (monthly/annual), and whether to show "Pro coming soon" at launch.
2. Domain name and brand name ("Voice" is hard to search for and trademark; consider a distinctive name).
3. Astro (recommended) or staying on Vite/React.
4. Turnstile (or another bot check) for the public demo.
5. Analytics: Plausible (paid, hosted) or self-hosted Umami.
