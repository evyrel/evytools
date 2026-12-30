# evytools 2.0 - visual reconstruction

The supplied 2026 x 1440 image governs geometry. Coordinates below are pixel estimates from the raster, before scaling. Reference credit: Taras Oliinyk / [U1CORE](https://u1core.com), [IQON](https://dribbble.com/shots/25938567-IQON-High-Performance-System-Monitoring-UI-UX-Design). The [extended study](https://contra.com/p/XMPrgE7c-iqon-or-high-performance-system-monitoring-uiux-design) also shows paired hardware panels, live charts and tabbed comparisons. Its studio reel gives no reliable gauge timing. [Additional view one](https://dribbble.com/shots/27153522-Saas-Platform-IQON) and [view two](https://dribbble.com/shots/27152577-Saas-Platform-IQON) did not expose measurable full-resolution artwork here. No source graphics ship.

| element | x, y | width x height | details |
| --- | --- | --- | --- |
| sidebar | 9, 11 | 318 x 1425 | selected row 32,124 273 x 50 radius 14, pitch 55 |
| health | 378, 283 | 199 x 668 | bar 409,424 33 x 496, 40 ticks at 12.42, every fifth longer |
| CPU, GPU | 598 / 1293, 283 | 674 x 311 | radius 28, icon inset 31 size 70 radius 20 |
| memory, volume | 598 / 1293, 615 | 674 x 336 | lower baseline 883 |
| actions | 378 / 1183, 1022 / 1156 | 784 x 113 | icon center 60,57 text inset 108, chevron diameter 36 |

Angular sampling at radii 146-184 around (1044,538) and (1739,538) gives 32 rays including endpoints, 180/31 degrees apart. Radii 140-191, stroke 2-3. Number centered 68 above baseline, label 24 above. Type sizes 60/26/20, card heading 31, secondary 20, action 20/16. Detail control 135 x 49 with 14 radius. Dot pitch about 9.35. Relative unit = available content width / 1590. Use SF via native system stack, one CSS pixel borders and legibility floors at narrow sizes. Center vertically after removing greeting and account. Use system traffic lights. Hover, focus, pressed and motion timings are implementation choices where stills provide no evidence.

The SVG dial rounds percentage to the nearest of 32 fill steps. The value remains numeric at zero and changes to N/A on missing samples. The vertical strip explicitly switches to a known/applicable count during partial scans.

A deterministic canvas samples a radial falloff and noise when its size changes. A separate CSS glow translates over 36 seconds. Visibility changes pause motion, reduced motion fixes its position and turning effects off unmounts the field.

## native comparison

The first 1240 x 800 WKWebView capture used the Intel release profile. Scale the source to 1240 x 882 and crop 52 px from the top, then average luminance at equal weights. The instrument block starts at (231,122), against (231,121) after registration. The first card starts at x366 and the next at x792. Actions start at y575 vs y574. The lower dial baseline was near y495 vs y489. Its bottom inset now uses 20% of the taller row. The capture-only hardware masks use absolute positioning so they leave the headings visible. Raw reference and overlays stay outside Git.

## comparison and motion

The previous [overview](assets/previous-overview.webp) and the [current overview](assets/screenshots/overview.webp) are masked native captures. The following GPU transition is a Chromium recording with explicitly synthetic values. It illustrates interpolation only. It is excluded from hardware measurements.

![synthetic GPU loading demonstration](assets/gauge-demo.gif)

## verification on Intel

On 2026-12-27 both native overview captures reported a viewport and scroll area of 1040 x 727 inside a 1240 x 800 window. The second overlay placed the lower baseline at approximately y489. The hardware masks cleared the titles. The four dials showed live utilization, with separate coverage text for incomplete diagnostics. The reference camera image remains external.

With the visual-qa feature, EVY_REDACT and EVY_VISUAL_SAMPLE enabled, capture each language to an en or ru subfolder with separate log files ending in -en and -ru. Run `node scripts/check-captures.mjs <capture-folder> <log-prefix>` to verify the ordered pages, locale, PNG dimensions and scroll bounds. Inspect content and redactions manually before converting the reviewed captures. The GPU and audio gallery images use a separate acquisition with no EFI loaded.

## repeatable capture on an occluded display

Production pauses polling when WebKit reports a hidden document. A capture build can keep real sensor polling and the dot field active in an occluded window. Use a fresh directory for the separate frontend and set both the Vite mode and Rust feature. Never package that build. The harness waits for CPU, memory and volume readings. It records the animation callback rate only when the document is visible.

```sh
source scripts/env.sh
node_modules/.bin/vite build --mode visual-qa --outDir ../build/intermediate/webqa
TAURI_CONFIG='{"build":{"frontendDist":"../../build/intermediate/webqa"}}' \
  cargo build --manifest-path src-tauri/Cargo.toml --locked --release --features custom-protocol,visual-qa
```

Use the unmodified OpenCore sample at temporary/visual-sample/OC/config.plist under the selected local store. Set EVY_SCREENSHOTS to an empty folder and EVY_VISUAL_LANG to en or ru. Set EVY_REDACT=1 and EVY_VISUAL_SAMPLE=1 when launching the capture executable. Stop the test process after the log reports 20 screens.

On 2026-12-31 the native QA build produced 20 screens per language at 1240 x 800. Both overview viewports measured 1040 x 727 with matching scroll bounds. A monochrome 50% overlay of the scaled reference and the Russian capture aligned the four card edges and dial baselines. The GPU label accommodated the measured temperature in both languages. The desktop reported a hidden document, so frame timing was unavailable. The archived production frontend matched a fresh standard build byte for byte.

The alpha.3 gallery refreshes Overview and Hardware in both languages. CPU and GPU temperatures fit on one line under each utilization value. The two native runs passed the 20-screen checks for both languages. The overlay kept the same crop and scale. The remaining illustrations retain the reviewed alpha.2 captures.
