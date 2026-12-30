# Design

Both apps are flat and printed: square corners, thin rules, two typefaces and no cards. Only what carries data is drawn. Everything else is a plain list, table or form.

Both follow the light or dark setting of the device. Their colours are in `packages/shared/src/tokens.ts`. In the web app, `apps/web/src/lib/theme.ts` turns them into CSS custom properties. The fonts are part of each app, in `apps/web/src/app/fonts/` and `apps/phone/assets/fonts/` with their licences, so nobody asks another company's server for them.

The drawings are worked out in `packages/shared/src/rosette.ts` (one policy) and `ribbon.ts` (money by day). They return SVG paths and a description in words for screen readers, and need no browser. The phone app draws them with `react-native-svg`. An insurance type always gets the same pattern from its name.

The logo is one line without an end that weaves through itself in five loops, as the engraved lines on a bond do. Its path is in `packages/shared/src/logo.ts`, its files are in `brand/`, and `node brand/render.mjs` makes every icon and picture from them. Set `SITE_URL` when you build the app, so that the picture has a full address.

A phone needs one font file for each weight, so the ones in `apps/phone/assets/fonts/` were cut from the variable fonts of the web app. Hanken Grotesk has no rupee sign; the one in these files comes from Inter, which has the same licence.

For somebody who asked their phone for less movement, every drawing is finished from the start. The size of the letters follows the phone's setting.
