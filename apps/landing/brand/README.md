# Brand assets

Source for the Voice logo and the raster images in `../public`.

| File                           | What it is                                                         |
| ------------------------------ | ------------------------------------------------------------------ |
| `public/logo-mark.svg`         | The mark: five waveform bars forming a "V" on the accent gradient. |
| `public/logo.svg`              | Mark plus "Voice" wordmark (system font).                          |
| `public/favicon.svg`           | Simplified three-bar mark that stays legible at 16 px.             |
| `public/safari-pinned-tab.svg` | One-colour mark for Safari pinned tabs.                            |
| `og.html`                      | Template for `public/og-image.png` (1200×630 social card).         |
| `icon.html`                    | Template for `public/icon-192.png` and `public/icon-512.png`.      |
| `apple-touch-icon.html`        | Template for `public/apple-touch-icon.png` (180, full-bleed).      |
| `favicon.html`                 | Template for `public/favicon-32.png`.                              |

Colours: gradient `#5b54e8 → #7c3aed`, canvas `#0b0c10`, text `#eceef4` (same tokens as the admin
dashboard).

## Regenerate the PNGs

Edit the SVGs or templates, then from the repo root in Git Bash:

```sh
bash apps/landing/brand/render.sh
```

It uses the Edge (or Chrome) already installed on the machine in headless mode, so nothing is
downloaded. Set `BROWSER_BIN` to point at another Chromium binary. The script is manual only; it is
not part of any build or install step. Check the results by eye before committing.

Headless Chromium has a minimum window size, so the icon templates are laid out at 512 CSS px and
scaled down with `--force-device-scale-factor`, and `favicon.html` uses a fixed 32 px layout.
