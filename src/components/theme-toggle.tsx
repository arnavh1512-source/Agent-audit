"use client";

import { useSyncExternalStore } from "react";
import { THEME_STORAGE_KEY } from "./theme-script";

type Theme = "light" | "dark";

const listeners = new Set<() => void>();

/** The theme actually showing: an explicit choice, or else the OS preference. */
function getTheme(): Theme {
  const explicit = document.documentElement.getAttribute("data-theme");
  if (explicit === "light" || explicit === "dark") return explicit;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", onChange);
  return () => {
    listeners.delete(onChange);
    media.removeEventListener("change", onChange);
  };
}

function setTheme(theme: Theme) {
  document.documentElement.setAttribute("data-theme", theme);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage can be blocked; the theme still applies for this page view.
  }
  listeners.forEach((l) => l());
}

export function ThemeToggle() {
  // On the server we can't know the theme, so we render a neutral label (null).
  const theme = useSyncExternalStore(subscribe, getTheme, () => null);
  const next: Theme = theme === "dark" ? "light" : "dark";

  // The accessible name is the visible text ("Dark mode"), so voice-control users can
  // say what they see (WCAG 2.5.3 Label in Name). " mode" is visually hidden on small screens.
  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      className="whitespace-nowrap rounded-md border border-border bg-surface px-2.5 py-1.5 text-sm text-foreground hover:bg-surface-muted sm:px-3"
    >
      {theme === null ? "Theme" : next === "dark" ? "Dark" : "Light"}
      {theme !== null && <span className="sr-only sm:not-sr-only"> mode</span>}
    </button>
  );
}
