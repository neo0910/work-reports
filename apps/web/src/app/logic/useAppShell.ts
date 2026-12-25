import { useEffect, useState } from "react";
import { nextTheme, resolveTheme, THEME_STORAGE_KEY, type Theme } from "../../shared/lib/theme";

function initialTheme(): Theme {
  if (typeof window === "undefined") return "light";
  const saved = localStorage.getItem(THEME_STORAGE_KEY);
  return resolveTheme(saved, window.matchMedia("(prefers-color-scheme: dark)").matches);
}

export function useAppShell() {
  const [theme, setTheme] = useState<Theme>(initialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => nextTheme(prev));

  return {
    theme,
    toggleTheme,
    themeToggleLabel: theme === "dark" ? "Light mode" : "Dark mode",
    themeIcon: theme === "dark" ? "☀" : "☾",
  };
}
