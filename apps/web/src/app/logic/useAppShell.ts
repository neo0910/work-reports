import { useEffect, useState } from "react";
import { nextTheme, resolveTheme, THEME_STORAGE_KEY, type Theme } from "../../shared/lib/theme";

function initialTheme(): Theme {
  if (typeof window === "undefined") return "light";
  const saved = localStorage.getItem(THEME_STORAGE_KEY);
  return resolveTheme(saved, window.matchMedia("(prefers-color-scheme: dark)").matches);
}

export function useAppShell() {
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const toggleTheme = () => setTheme((prev) => nextTheme(prev));

  return {
    theme,
    online,
    toggleTheme,
    themeToggleLabel: theme === "dark" ? "Light mode" : "Dark mode",
    themeIcon: theme === "dark" ? "☀" : "☾",
  };
}
