# Mystique logo

Mark: a smiling dog face (closed happy eyes, floppy ears) on a warm-ink tile.  
The mark should feel friendly and a little mysterious. The rest of the UI stays muted, so the dog stands out.  
Tile: warm ink `#131210`. Face: mint `#DAE7DE`. Features: sage `#345453`.  
Accent color (UI chrome, not the mark tile): jade `#3ECF9B` (Night) / `#087F56` (Day).

## Files

| File                      | Use                                                                 |
| ------------------------- | ------------------------------------------------------------------- |
| `mystique-dog.svg`        | Dog only (no tile). Converted from the source raster.               |
| `mystique-dog-source.png` | Original raster of the face.                                        |
| `mystique-mark.svg`       | Primary badge (ink tile + dog). README, About dialog, favicon.      |
| `mystique-app-icon.svg`   | 1024 master for macOS / Windows / Linux icons.                      |
| `mystique-app-icon.png`   | Raster of the master; input to `pnpm tauri icon`.                   |

The About dialog (`AboutModal.svelte`) loads `/brand/mystique-mark.svg`, and `static/favicon.svg` is a copy of the mark. Do not redraw the mark.

## Clear space

Keep an empty margin of at least ¼ the mark height on every side.

## Minimum sizes

- Tiled mark: 24px
- App icon source: 1024px

## Color

- Full color on warm ink or warm paper.
- Monochrome: one ink. On dark surfaces use jade or paper; on light surfaces use ink or dark jade.
- Connection hues identify connections, so keep them off the mark.

## Do not

- Stretch or rotate the dog
- Redraw the dog or add extra highlights
- Put the mark on a busy photograph without a solid field
- Use purple, Inter, or a generic "AI SaaS" treatment

## Regenerating raster icons

```bash
# 1024 PNG from the master SVG (resvg, rsvg-convert, or Quick Look)
# then:
pnpm tauri icon static/brand/mystique-app-icon.png
```

That writes `src-tauri/icons/*`. Copy a 32×32 PNG to `static/favicon.png` if the favicon should match.
