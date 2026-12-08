# Home menu background and corner lanterns

Date: 2026-12-08  
Status: approved by product owner in chat  
Repos: CSKH_VIP_AI_API, CSKH_VIP_AI_CMS, CSKH_VIP_AI_FE

## Goal

Let staff upload decorative images for the public homepage sticky menu bar and for swinging lanterns in the top-left and top-right page corners, with separate PC and mobile assets.

## Scope

In scope:

- Menu bar background only (logo, station nav, website select, access button)
- Four corner lantern images: left/right × PC/mobile
- Two menu backgrounds: PC and mobile
- PNG / JPEG / WebP / GIF, max 5 MB, via existing media library
- Soft CSS swing animation on lanterns
- CMS “Trang chủ” → “Hiển thị”
- Public `GET /api/v1/public/home` and admin `PUT /api/v1/admin/home`
- `docs/03-api.md` update in the API repo

Out of scope:

- Gift VIP
- Ticker / notice strip background
- Banner carousel changes
- Decorative area outside the sticky menu
- Changing global upload validators (GIF already allowed)

## Behavior

| Asset | Missing | Present |
| --- | --- | --- |
| Menu bg PC / mobile | Keep current translucent white header | Cover sticky menu bar for that viewport |
| Lantern left/right × PC/mobile | Hide that corner | Show fixed at that top corner with swing |

- Partial uploads are allowed; do not require all six to save.
- Clearing an image in CMS removes it on next save.
- Lanterns use `pointer-events: none` so they never block menu clicks.
- Breakpoint: match existing FE header (`xl` and below = mobile assets; `xl+` = PC assets).

## Data model (API)

Migration `051_home_menu_decor.sql` on `home_display`:

- `menu_bg_pc_key text null`
- `menu_bg_mobile_key text null`
- `lantern_left_pc_key text null`
- `lantern_right_pc_key text null`
- `lantern_left_mobile_key text null`
- `lantern_right_mobile_key text null`

Keys reference existing `media.object_key` (same pattern as banner `image_key`). Public responses expose resolved public URLs, not raw keys.

## API surface

Extend `HomePage` / `readHome` / `saveHome` / `readHomeDisplay` / `cleanDisplay`:

Public + admin payload additions (URLs on read; keys on write like banners):

- `menu_bg_pc_url` / `menu_bg_pc_key`
- `menu_bg_mobile_url` / `menu_bg_mobile_key`
- `lantern_left_pc_url` / `lantern_left_pc_key`
- `lantern_right_pc_url` / `lantern_right_pc_key`
- `lantern_left_mobile_url` / `lantern_left_mobile_key`
- `lantern_right_mobile_url` / `lantern_right_mobile_key`

On save: each non-null key must exist in `media`; empty/null clears the column. Audit summary includes which decor keys are set. Update `docs/03-api.md` Trang chủ bullets.

## CMS

In `HomeBoard.tsx` under “Hiển thị”, add six `ImageField` controls with clear/remove. Include keys in draft/baseline/dirty/save body. Reuse current image library upload (GIF kept as GIF). Labels VI/ZH via `useTr()`.

## FE

- Extend `IPublicHome` with the six URL fields.
- `client-header.tsx`: apply PC/mobile menu background via CSS `background-image` (or layered img) on the sticky `<header>`; fall back to `bg-[rgba(255,255,255,0.78)]` when unset.
- New small corner component (or inline in layout): two lantern imgs, PC vs mobile via responsive classes, CSS keyframes for gentle swing (`transform-origin` at top of cord), fixed/absolute top corners, low z-index under sticky header interactions but visible (e.g. z-20 under header z-30, or decorative behind content as needed without covering sticky controls). Prefer sitting beside the header so they hang into the page without covering clickable header controls.
- No lantern when URL absent for that side/viewport.

## Testing

- API: save with one key only; public home returns that URL and nulls for the rest; invalid key → 400.
- CMS: dirty state and clear image.
- FE: responsive switch PC/mobile; lanterns do not block clicks; missing assets leave current look.

## Non-goals / constraints

- Do not commit `.env` or `chat-production-test.html`.
- Do not deploy.
- Do not recreate deleted task-transfer or CSKH XX8 report items.
