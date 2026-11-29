import registry from "./locales.json" with { type: "json" };
export const locales = registry;
export type Locale = keyof typeof locales;
export const defaultLocale: Locale = "en";
export const localeStorageKey = "kittray-locale";
export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && Object.hasOwn(locales, value);
}
export function normalizeLocale(value: unknown): Locale {
  if (typeof value !== "string") return defaultLocale;
  const language = value.toLowerCase().split(/[-_]/)[0];
  return isLocale(language) ? language : defaultLocale;
}
export function interpolate(
  text: string,
  values: Record<string, string | number> = {},
) {
  return text.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.hasOwn(values, key) ? String(values[key]) : match,
  );
}
export function createTranslator<T extends Record<string, string>>(
  english: T,
  dictionaries: Record<Locale, Record<keyof T, string>>,
) {
  return (locale: Locale) =>
    (key: keyof T, values?: Record<string, string | number>) =>
      interpolate(dictionaries[locale][key] ?? english[key], values);
}
