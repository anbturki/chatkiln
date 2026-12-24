import { useState } from "react";

export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];
export const THEME_NAMES: Record<Theme, string> = {
  system: "As the system",
  light: "Light",
  dark: "Dark",
};

const KEY = "theme";
const systemDark = window.matchMedia("(prefers-color-scheme: dark)");

const kept = (): Theme =>
  THEMES.find((theme) => theme === localStorage.getItem(KEY)) ?? "system";

function apply(theme: Theme): void {
  const isDark = theme === "dark" || (theme === "system" && systemDark.matches);
  document.documentElement.classList.toggle("dark", isDark);
}

systemDark.addEventListener("change", () => apply(kept()));

export function useTheme() {
  const [theme, setTheme] = useState(kept);
  const change = (next: Theme) => {
    localStorage.setItem(KEY, next);
    apply(next);
    setTheme(next);
  };
  return { theme, change };
}
