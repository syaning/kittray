import { translator } from "../../shared/i18n/app";
import { useEffect, useState } from "react";
import {
  locales,
  defaultLocale,
  isLocale,
  localeStorageKey,
  normalizeLocale,
  type Locale,
} from "../../shared/i18n";

function initialLocale(): Locale {
  const query = new URLSearchParams(location.search).get("lang");
  if (query !== null) return normalizeLocale(query);
  try {
    const saved = localStorage.getItem(localeStorageKey);
    return isLocale(saved) ? saved : defaultLocale;
  } catch {
    return defaultLocale;
  }
}
export function useLocale() {
  const [locale, setState] = useState(initialLocale);
  const t = translator(locale);
  useEffect(() => {
    document.documentElement.lang = locales[locale].htmlLang;
    document.documentElement.dataset.locale = locale;
    document.title = t("app.title");
    try {
      localStorage.setItem(localeStorageKey, locale);
    } catch {}
    if ("__TAURI_INTERNALS__" in window)
      void import("@tauri-apps/api/window")
        .then(({ getCurrentWindow }) =>
          getCurrentWindow().setTitle(t("app.title")),
        )
        .catch(() => {});
  }, [locale]);
  function setLocale(next: Locale) {
    setState(next);
    const url = new URL(location.href);
    url.searchParams.set("lang", next);
    history.replaceState(null, "", url);
  }
  return { locale, setLocale, t };
}
