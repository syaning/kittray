import { useEffect, useState } from "react";

export const themes = ["light", "dark"] as const;
export type Theme = (typeof themes)[number];

type Preference<T> = {
  key: string;
  default: T;
  accepts: (value: unknown) => value is T;
};

// Keep existing storage keys so upgrades retain personal preferences.
const appearance: Preference<Theme> = {
  key: "theme",
  default: "dark",
  accepts: (value): value is Theme => themes.some((theme) => theme === value),
};

function usePreference<T>(definition: Preference<T>) {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved: unknown = JSON.parse(
        localStorage.getItem(definition.key) || "null",
      );
      return definition.accepts(saved) ? saved : definition.default;
    } catch {
      return definition.default;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(definition.key, JSON.stringify(value));
    } catch {}
  }, [value, definition.key]);
  return [value, setValue] as const;
}

export function useTheme() {
  const [theme, setTheme] = usePreference(appearance);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  return [theme, setTheme] as const;
}
