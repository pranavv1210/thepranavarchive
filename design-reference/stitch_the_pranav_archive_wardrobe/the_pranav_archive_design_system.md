---
name: "THE PRANAV ARCHIVE"
description: "A Westside-inspired luxury fashion retail editorial archive built on Warm Ivory, Charcoal Obsidian, Bodoni Moda, Manrope, layered glass, and warm ambient lighting."
---

## Overview

**THE PRANAV ARCHIVE** is a private, personal digital wardrobe designed with the editorial authority, typographic poise, and retail sophistication of a contemporary luxury fashion house. Clothing photography—both full-bleed campaign compositions and crisp studio catalog frames—acts as the primary content, supported by restrained typography, layered liquid glass, and warm showroom ambient lighting.

### Do's and Don'ts
- **Do** pair `Bodoni Moda` for editorial display, wordmarks, and collection headings with `Manrope` for navigation, metadata, and interactive controls.
- **Do** use full-bleed fashion imagery for splash, home hero, and editorial collection banners while keeping the main wardrobe grid clean, scannable, and image-led.
- **Do** apply warm ambient lighting (diffused champagne and ivory glows) behind hero compositions and dark charcoal showroom sections.
- **Do** use `text-display-mobile` (`32px`) on mobile viewports and `text-display` (`40px`) on `md:`+ viewports.
- **Don't** use generic SaaS cards, bright neon gradients, heavy drop shadows, or cluttered multi-badge overlays.

## Colors

The palette pairs **Warm Ivory** (`#F7F5F0`) and **Porcelain White** (`#FCFBF8`) with **Obsidian Black** (`#141414`) and **Charcoal** (`#242424`) showroom surfaces. **Champagne Accent** (`#B8A58A`) is reserved sparingly for active indicators, fine highlights, and warm ambient light.

```yaml
colors:
  warm-ivory: "#F7F5F0"
  porcelain-white: "#FCFBF8"
  pure-white: "#FFFFFF"
  obsidian: "#141414"
  charcoal: "#242424"
  graphite: "#383838"
  muted-grey: "#858585"
  soft-border: "#E7E4DE"
  champagne: "#B8A58A"
  success: "#3D6B4E"
  on-success: "#FFFFFF"
  warning: "#9C7A3C"
  on-warning: "#161616"
  error: "#A64444"
  on-error: "#FFFFFF"
  light:
    primary: "#141414"
    on-primary: "#FCFBF8"
    primary-container: "#E7E4DE"
    on-primary-container: "#141414"
    secondary: "#383838"
    on-secondary: "#FCFBF8"
    surface: "#F7F5F0"
    on-surface: "#141414"
    surface-variant: "#FCFBF8"
    on-surface-variant: "#383838"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#FCFBF8"
    surface-container: "#F2EFE8"
    surface-container-high: "#E7E4DE"
    outline: "#858585"
    outline-variant: "#E7E4DE"
  dark:
    primary: "#FCFBF8"
    on-primary: "#141414"
    primary-container: "#383838"
    on-primary-container: "#FCFBF8"
    secondary: "#B8A58A"
    on-secondary: "#141414"
    surface: "#141414"
    on-surface: "#F7F5F0"
    surface-variant: "#242424"
    on-surface-variant: "#E7E4DE"
    surface-container-lowest: "#0E0E0E"
    surface-container-low: "#1C1C1C"
    surface-container: "#242424"
    surface-container-high: "#383838"
    outline: "#858585"
    outline-variant: "#383838"
```

## Typography

A Westside-inspired fashion editorial pairing: **Bodoni Moda** (high-contrast modern serif for brand wordmarks, hero titles, and collection headings) paired with **Manrope** (refined geometric sans-serif for navigation, product names, metadata, and forms). Strictly **four foundational sizes** (`40px`, `24px`, `16px`, `12px`), with `display-mobile` (`32px`) for mobile responsiveness.

```yaml
typography:
  display:
    fontFamily: "Bodoni Moda"
    fontSize: 40px
    fontWeight: 500
    lineHeight: 48px
    letterSpacing: -0.5px
  display-mobile:
    fontFamily: "Bodoni Moda"
    fontSize: 32px
    fontWeight: 500
    lineHeight: 38px
    letterSpacing: -0.25px
  heading:
    fontFamily: "Bodoni Moda"
    fontSize: 24px
    fontWeight: 500
    lineHeight: 32px
    letterSpacing: -0.25px
  body:
    fontFamily: "Manrope"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  caption:
    fontFamily: "Manrope"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.4px
```

## Layout & Spacing

Built on a strict **8-point spatial grid** (`8px` through `96px`). Desktop views use a centered `1440px` max-width container with full-bleed editorial sections breaking edge-to-edge, and 4- to 5-column product grids. Mobile views (`390px`) use `16px` margins, 2-column grids, and a floating layered glass dock with `96px` bottom clearance.

```yaml
spacing:
  xs: 8px
  sm: 16px
  md: 24px
  lg: 32px
  xl: 40px
  2xl: 48px
  3xl: 64px
  4xl: 80px
  5xl: 96px
```

## Elevation & Depth

Depth is sculpted through **tonal surface stepping** (`#F7F5F0` → `#FCFBF8` → `#FFFFFF`), **warm ambient showroom lighting** (soft champagne and ivory radial glows behind focal photography), and **layered liquid glass** for floating navigation, search overlays, filter sheets, and media toolbars.

## Shapes

Architectural, tailored corner radii that frame photography without distracting from silhouettes.

```yaml
rounded:
  sm: 12px
  DEFAULT: 16px
  md: 16px
  lg: 20px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Calm, tactile retail motion (`180ms`–`300ms`). Product imagery reveals smoothly on hover (`scale-[1.03]`), layered glass controls respond crisply, and transitions honor `prefers-reduced-motion`.

```yaml
motion:
  state-change:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-enter:
    duration: 260ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.4, 0, 1, 1)
  image-reveal:
    duration: 300ms
    delay: 0ms
    timingFunction: ease-out
```

## Voice & Content Strategy

- **Tone of voice:** Editorial, composed, and personal—like a private luxury fashion archivist.
- **Capitalisation:** Sentence case for UI copy and metadata; restrained uppercase with wide tracking for brand eyebrows and category tags.
- **Terminology:** *Piece*, *archive*, *wardrobe*, *collection*, *silhouette*.

## Components

- `components/button.html` — Primary Obsidian, Secondary Porcelain, Glass Icon, and With-Icon buttons
- `components/card.html` — Editorial Wardrobe Item Card and Showcase Card
- `components/input-field.html` — Glass Search Bar and Tailored Form Input
- `components/chip.html` — Category Pills and Filter Tokens
- `components/modal.html` — Layered Glass Modal and Bottom Sheet
