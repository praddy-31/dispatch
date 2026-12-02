// Colours and fonts for the window. The only file with colour values in it.
//
// Palette's theme for Dispatch (dispatch.json, sent by the app) is the seed and is kept as
// given: its background, text and accent, and its red/green/yellow/blue as the status
// colours. Everything else (surfaces, text tiers, lines, states) is derived from it by the
// vendored kit (vendor/ui-kit/derive.js). Without Palette, the built-in Tokyo Night (dark) or
// Tokyo Night Light is used and follows the Mac's light/dark setting.
//
// Layouts: the window uses Herdr's sizes (dense pill tabs); the Settings page uses Orca's
// (larger body text and controls, cards of rows, upper-case card titles), scoped to #settings.
import { deriveTheme, applyTheme, applyScoped } from "./vendor/ui-kit/derive.js";

export const STYLE = "rex";
export const LAYOUT = "herdr";
export const SETTINGS_LAYOUT = "orca";

// Light counterpart of the built-in Tokyo Night (Tokyo Night Light), for a Mac in light
// mode without Palette.
const BUILTIN_LIGHT = {
  background: "#e6e7ed", foreground: "#343b58", accent: "#34548a",
  red: "#8c4351", green: "#33635c", yellow: "#8f5e15", blue: "#34548a",
  cyan: "#0f4b6e", orange: "#965027", magenta: "#5a4a78",
};

// Dispatch's own states, named once (a status name or a colour).
const STATES = { updated: "warning", saved: "warning", published: "success", failed: "danger" };

/** The seed and options for a theme payload from the app ({ colours, mode, file }). */
export function seedFor(theme, osDark) {
  const builtIn = !theme.file;
  const light = builtIn && !osDark;
  const c = light ? BUILTIN_LIGHT : theme.colours;
  const mode = builtIn ? (light ? "light" : "dark") : theme.mode === "light" ? "light" : "dark";
  const seed = {
    bg: c.background, fg: c.foreground, accent: c.accent,
    // Terminal colour slots: 1 red, 2 green, 3 yellow, 4 blue become danger/success/warning/info.
    ansi: [c.background, c.red, c.green, c.yellow, c.blue, c.magenta, c.cyan, c.foreground],
    states: { ...STATES, unread: c.accent },
  };
  // Theme colours that can't be derived; used for small marks (code links, deadlines).
  const extra = { "theme-cyan": c.cyan, "theme-orange": c.orange };
  return { seed, mode, extra, boostText: builtIn };
}

const family = (name) => (name && name !== "system" ? name : undefined);

/** Applies the theme, the chosen fonts and the reading size. */
export function apply(theme, fonts = {}, osDark = true) {
  const { seed, mode, extra, boostText } = seedFor(theme, osDark);
  const opts = { mode, extra, boostText, fonts: { ui: family(fonts.ui), reading: family(fonts.reading) } };
  applyTheme(deriveTheme(STYLE, seed, { ...opts, layout: LAYOUT }));
  // Constructable stylesheet: a <style> made by script is dropped under Tauri's CSP nonce.
  applyScoped(deriveTheme(STYLE, seed, { ...opts, layout: SETTINGS_LAYOUT }), "#settings");
  const size = Number(fonts.size) || 15;
  document.documentElement.style.setProperty("--reading-size", `${size}px`);
  return mode;
}
