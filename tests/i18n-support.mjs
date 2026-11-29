import { readFileSync } from "node:fs";
import { resolve } from "node:path";
export const root = resolve(import.meta.dirname, "..");
export const read = (path) =>
  JSON.parse(readFileSync(resolve(root, path), "utf8"));
export const locales = read("shared/i18n/locales.json");
export const catalog = read("catalog.json");
export const messages = (locale) =>
  Object.assign(
    {},
    ...["app", "catalog", "site"].map((domain) =>
      read(`shared/i18n/locales/${locale}/${domain}.json`),
    ),
  );
export const translator = (locale) => {
  const data = messages(locale);
  return (key, values = {}) => {
    if (!Object.hasOwn(data, key))
      throw new Error(`Missing test translation ${locale}: ${key}`);
    return data[key].replace(/\{(\w+)\}/g, (match, key) =>
      Object.hasOwn(values, key) ? String(values[key]) : match,
    );
  };
};
export function appUrl(origin, locale, tool) {
  const url = new URL(origin);
  url.searchParams.set("lang", locale);
  if (tool) url.hash = `/tools/${tool}`;
  return url.href;
}
export const sitePath = (locale, path = "/") =>
  (locale === "en" ? "" : `/${locale}`) + path;
