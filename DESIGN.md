---
name: JajaRent
description: Photo-first Nigerian real-estate marketplace and verified deal closing workspace inspired by sunlit modern architecture and Airbnb search clarity.
colors:
  canvas: "#ffffff"
  stone: "#f7f7f5"
  dashboard: "#f2f3f1"
  ink: "#111816"
  ink-muted: "#4b5552"
  ink-faint: "#5c6460"
  line: "#e6e6e1"
  line-strong: "#c8c8c1"
  brand: "#023a2f"
  brand-hover: "#034d3e"
  brand-soft: "#e7f2ef"
  brand-warm: "#b8520d"
  brand-warm-light: "#fe9a4e"
  verified: "#047857"
  amber: "#b45309"
  danger: "#c81e1e"
typography:
  display:
    fontFamily: "\"Plus Jakarta Sans\", sans-serif"
    fontSize: "3.5rem"
    fontWeight: 600
    lineHeight: 1.06
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "\"Plus Jakarta Sans\", sans-serif"
    fontSize: "1.875rem"
    fontWeight: 600
    lineHeight: 1.18
    letterSpacing: "-0.02em"
  title:
    fontFamily: "\"DM Sans\", sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.01em"
  body:
    fontFamily: "\"DM Sans\", sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: "0em"
  label:
    fontFamily: "\"DM Sans\", sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "0.02em"
  mono:
    fontFamily: "\"JetBrains Mono\", monospace"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.35
    letterSpacing: "0em"
rounded:
  sm: "0.5rem"
  md: "0.75rem"
  lg: "1rem"
  xl: "1.5rem"
  pill: "9999px"
spacing:
  xs: "0.25rem"
  sm: "0.5rem"
  md: "1rem"
  lg: "1.5rem"
  xl: "2.5rem"
  2xl: "4rem"
components:
  button-primary:
    backgroundColor: "{colors.brand}"
    textColor: "{colors.canvas}"
    rounded: "{rounded.pill}"
    padding: "0.625rem 1.25rem"
  button-primary-hover:
    backgroundColor: "{colors.brand-hover}"
  button-secondary:
    backgroundColor: "{colors.stone}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "0.625rem 1.125rem"
  search-pill:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0.5rem 0.5rem 0.5rem 1.25rem"
  property-card:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "0rem"
  input-field:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0.625rem 0.875rem"
---

# Design System: JajaRent

## Overview
**Creative North Star: "Sunlit Architectural Clarity"**

JajaRent combines Airbnb's effortless, photography-first browsing rhythm with calm Nigerian architectural clarity. Buyers and renters come to inspect real homes, verify land titles (`C of O`, `Governor's Consent`, `Deed of Assignment`), compare upfront move-in costs in Naira (`₦`), and close viewings or deals directly with verified landlords and licensed agents. Every interface choice serves fast, low-friction discovery and unambiguous transactional trust.

Instead of wrapping listings in heavy SaaS boxes or dark moody scrims, the public marketplace breathes on pure daylight white (`#ffffff`) and warm architectural limestone (`#f7f7f5`). Property photography takes center stage without competing badges or boxed borders; only live pricing, verified status, and primary actions carry visual weight. In operational workspaces (Customer Portal, Uploader Studio, Admin Governance), dense information switches to quiet single-hairline containers on `#f2f3f1` with tabular monospace financial figures.

**Key Characteristics:**
- Unboxed, photo-first listing cards inspired by Airbnb: crisp `16px` (`1rem`) photography directly on canvas, balanced 4:3 framing, and zero stacked drop-shadows.
- Full-bleed architectural hero with an authentic dark scrim framing the white display headline above the centered floating pill search bar.
- Expanding horizontal forest-green service showcase (`Our Expert Property Services`) with keyboard-accessible triggers.
- Deep architectural forest green (`#023a2f`) reserved strictly for primary commitment actions, active states, and focus rings, paired sparingly with terracotta amber (`#b8520d`) for advisory/pending warnings and emerald (`#047857`) for verified documents and completed settlements.
- Slick responsive tactility: cubic-bezier (`0.22, 1, 0.36, 1`) transitions on interactive controls, 44px minimum mobile tap targets, and compact floating mobile search/navigation bars.

---

## Colors
Every foreground-on-surface combination in JajaRent is checked against WCAG 2.1 AA contrast (`>= 4.5:1` for normal body text, `>= 3.0:1` for large headlines and component borders).

### Primary
- **Architectural Forest** (`#023a2f`): Primary buttons, active search tabs, selected pills, keyboard focus outlines (`12.74:1` on `#ffffff`).
- **Canopy Hover** (`#034d3e`): Hover fill state for primary CTAs and solid brand badges.
- **Sage Wash** (`#e7f2ef`): Active sidebar rows, soft verified containers, and positive selection highlights.

### Secondary & Status
- **Warm Terracotta** (`#b8520d`): Actionable advisory notices, high-contrast warning links, and pending review accents (`4.94:1` on `#ffffff`).
- **Sunlit Amber** (`#fe9a4e`): High-contrast highlight accent restricted exclusively to dark forest surfaces (`#023a2f`, `6.03:1`).
- **Title Verified Emerald** (`#047857`): Verified property titles (`C of O` / `Consent`), confirmed payment badges, and completed transactions (`5.48:1` with `#ffffff` text).
- **Alert Crimson** (`#c81e1e`): Form errors, permanent rejection confirmations, and destructive actions (`5.74:1` on `#ffffff`).

### Neutral
- **Daylight Canvas** (`#ffffff`): Public page ground, search pills, input fields, modals, and drawers.
- **Warm Limestone** (`#f7f7f5`): Secondary surface sections, footer canvas, image fallback placeholders, and quiet chips.
- **Studio Mist** (`#f2f3f1`): Background canvas inside Customer, Studio, and Admin workspaces.
- **Obsidian Ink** (`#111816`): Primary headings, prices, form labels, and active navigation (`18.01:1` on `#ffffff`).
- **Slate Moss** (`#4b5552`): Body copy, property locations, subtitles (`7.72:1` on `#ffffff`, `7.20:1` on `#f7f7f5`).
- **Pewter Mute** (`#5c6460`): Metadata, helper captions, timestamps (`6.09:1` on `#ffffff`, `5.68:1` on `#f7f7f5`).
- **Hairline Stone** (`#e6e6e1`): Structural dividers, table rules, and subtle un-hovered input/card borders.
- **Defined Stone** (`#c8c8c1`): Hover borders and dashed upload dropzone boundaries.

### Named Rules
**The Daylight Contrast Rule.** Never place muted grey (`#71717a` or lighter) text on limestone (`#f7f7f5`) or shaded tiles; always use `#4b5552` (`ink-muted`) or `#5c6460` (`ink-faint`) so small metadata stays above `5.6:1`.
**The Earned Warmth Rule.** Reserve `#fe9a4e` strictly as foreground highlights on `#023a2f`; never use orange/amber as light-background small body copy (use `#b8520d` instead).

---

## Typography
**Display / Body / Mono Fonts:** `"Plus Jakarta Sans"` leads page headlines with clean geometric warmth, `"DM Sans"` anchors all body text, forms, and navigation at crisp legibility, and `"JetBrains Mono"` is restricted strictly to Nigerian Naira amounts (`₦`), offer/transaction references, and numeric breakdowns.

### Hierarchy
- **Display** (`Plus Jakarta Sans`, `600`, `2.5rem-3.5rem`, `line-height: 1.06`, tracking `-0.025em`): Hero headlines only.
- **Headline** (`Plus Jakarta Sans`, `600`, `1.5rem-1.875rem`, `line-height: 1.18`, tracking `-0.02em`): Section titles ("Recommended in Lagos", "Explore Homes & Plots") and drawer/page titles.
- **Title** (`DM Sans`, `600`, `1rem-1.125rem`, `line-height: 1.35`, tracking `-0.01em`): Listing card titles, bento card headers, and modal titles.
- **Body** (`DM Sans`, `400/500`, `0.875rem-0.9375rem`, `line-height: 1.55`, measure `65-75ch`): Property descriptions, portals, tables, and form inputs. Dashboard views step down one notch cleanly (`html.dash-scope` sets `sm` to `0.8125rem`).
- **Label** (`DM Sans`, `600`, `0.75rem`, `line-height: 1.25`): Button labels, status pills, and navigation tabs (prefer sentence case; avoid decorative tracked uppercase eyebrows).
- **Mono** (`JetBrains Mono`, `500/600`, `font-variant-numeric: tabular-nums`): Exclusively Naira values, fee totals, square meters, and audit reference IDs.

---

## Layout
- **Container**: Centered `max-w-7xl` (`80rem`) on public browsing pages with `px-4 sm:px-6 lg:px-8` gutters; `max-w-[1400px]` in workspaces alongside a fixed `w-60` desktop sidebar.
- **Grids**: Marketplace discovery renders 1 column (`mobile`) -> 2 columns (`sm`) -> 4 columns (`lg`) with `gap-6` (`1.5rem`) and crisp vertical photo rhythm. Split map discovery switches seamlessly between `list` (full width) and sticky desktop split view (`lg:grid-cols-12`, map pinned at right).
- **Section Rhythm**: Public sections separate by `pb-14 sm:pb-16` (`3.5rem-4rem`) with generous vertical breathing room above headings (`mb-5` to `mb-7`).
- **Mobile Navigation & Bars**: Public and dashboard layouts reserve bottom safe padding (`pb-20 md:pb-0`) for the persistent 56px mobile tab bar (`MobileBottomNav`), and property detail views swap it for a sticky decision bar (`Request Inspection` / `Make Offer`).

---

## Elevation & Depth
Elevation is declared **once** per element to prevent visual clutter ("box-in-box" SaaS syndrome).
- **Flat Canvas Cards (`.glass-bento`, `.dash-card`)**: Crisp `1px solid #e6e6e1` (`--color-line`) border with **zero box-shadow** and zero double-borders inside.
- **Unboxed Marketplace Cards**: Property cards sit borderless on `#ffffff` canvas; interaction shows through a smooth image scale (`1.03x`) and subtle text underline rather than lifting shadows.
- **Floating Interactive Layers**: Search pills (`--shadow-elevated`), popovers (`--shadow-card-hover`), and portaled modals/drawers (`--shadow-floating`) carry soft directional ambient elevation with hairline outer definition.

---

## Shapes
- **Pill Controls (`9999px`)**: Top search bar desktop frame, filter category chips, sort toggles, status pills, and compact action pills.
- **Photos & Media (`16px` / `1rem`)**: Property card thumbnails, market destination cards, and gallery previews use `rounded-2xl`.
- **Workspace Cards & Panels (`16px-20px`)**: Dashcards, inspector panes, and modals (`rounded-t-3xl sm:rounded-3xl` bottom-sheet-to-dialog pattern on viewports).
- **Form Inputs (`12px` / `0.75rem`)**: Text, phone, and comma-formatted Naira inputs share uniform `rounded-xl` geometry and `min-h-[44px]` height on touch contexts.

---

## Components

### Search Pill (`HeroSearchBar`)
- Centered white `rounded-full` search container (`padding: 8px 8px 8px 20px`) with subtle vertical hairline dividers separating `Where`, `Type`, and `Max budget`, terminating in a pill `Search` primary button (`#023a2f`).
- Collapses on phones into a compact summary pill (`Where in Nigeria?` + 44px round `#023a2f` search button) that expands smoothly on tap.

### Unboxed Property Card (`PropertyCard`)
- Borderless layout on white canvas: `aspect-[4/3] rounded-2xl` photo with smooth hover zoom (`0.45s cubic-bezier(0.22, 1, 0.36, 1)`), top-left category pill (`Rent`, `Buy`, `Shortlet`, `Land`), top-right 40px save heart toggle.
- Below image (`pt-3`): crisp title + verified shield indicator (never stacked heavy badges across the photo), one-line location (`Area, City`), room/area specs (`3 bd · 3 ba`), and bold tabular `₦` price alongside an interactive portaled `<PriceBreakdownTag />`.

### Inputs & Currency Formatting (`CurrencyInput`, `PhoneInput`, `Combobox`)
- Crisp `1px` border (`#e6e6e1`), `#c8c8c1` on hover, and `#023a2f` border + `3px rgba(2, 58, 47, 0.14)` ring on `:focus-within` / `:focus`.
- Financial inputs live-format with commas (`100,000`) and inline `₦` prefix.
- Disabled state swaps cursor to `not-allowed` at 50% opacity; error state displays explicit red recovery text underneath.

### Modals & Drawers (`Modal`, `Drawer`)
- Portaled to `document.body` with backdrop blur, `Escape` key handler, `role="dialog"`, `aria-modal="true"`, body scroll lock, and `40px` (`h-10 w-10`) close button. Mobile renders `Modal` as an edge-to-edge swipe-style bottom sheet (`rounded-t-3xl`).

### Empty States & Cross-Flow Connectivity (`EmptyState`)
- Clean white surface (`rounded-2xl border border-line bg-white`) paired with a compact domain-specific SVG UI-preview illustration (`unavailable`, `listings`, `search`, `deals`, `calendar`, `messages`, `notifications`, `queue`) in Limestone (`#f6f7f5`) and Forest Green (`#023a2f`). Never render dead dashed boxes or yellow warning banners for routine empty/unavailable states.
- Every empty state includes a direct primary action (`action`) and optional `secondaryAction` (resetting active filters, starting a draft, or jumping to `/properties`) so users always have a clear next move.
- Workspaces stay connected across flows: property detail views include location breadcrumbs (`Explore > State > Area`) and actionable save/offer/viewing toasts to `/account`; portal KPI and performance tiles jump to filtered views; and inquiry/deal/review cards link back to their listing and deal hub.

---

## Do's and Don'ts

### Do:
- **Do** preserve clear contrast (`18:1` on daylight surfaces, white scrim overlays on photography) above the fold so the search bar and hero headline read immediately.
- **Do** format every Naira price input with live comma grouping (`1,500,000`) and pair dynamic ancillary fees transparently using `<PriceBreakdownTag />` or fee previews.
- **Do** keep at least `44px` effective tap target height/area on mobile filters, tabs, nav items, and save/close icon buttons.
- **Do** support keyboard `:focus-visible` and `:focus-within` highlights across custom comboboxes, search pills, and card links.
- **Do** show explicit loading skeletons, plain-language error recovery actions, and empty states across every view.

### Don't:
- **Don't** wrap marketplace property cards in nested bordered boxes or heavy card shadows; let crisp `16px`-rounded photography carry the grid.
- **Don't** place `ink-faint` lighter than `#5c6460` on limestone (`#f7f7f5`) or use raw `#d97226` orange text on white surfaces.
- **Don't** kill UI transitions globally with `0.01ms` under `prefers-reduced-motion` (preserve subtle color/opacity state feedback while stopping continuous shimmer/transform motion).
- **Don't** use clickable `<div>` cards, decorative emojis, Unicode glyphs in place of icons, ALL-CAPS eyebrow kickers, em dashes in UI copy, or invented metrics.
