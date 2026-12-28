import { DARK, LIGHT, type Colors } from "@policydesk/shared/tokens";

const kebab = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
const variables = (colors: Colors) =>
  Object.entries(colors)
    .map(([name, color]) => `--${kebab(name)}:${color}`)
    .join(";");

/** The colours of both themes as CSS variables: `lateText` becomes `--late-text`. */
export const THEME_CSS =
  `:root{color-scheme:light dark;${variables(LIGHT)}}` +
  `@media (prefers-color-scheme:dark){:root{${variables(DARK)}}}`;
