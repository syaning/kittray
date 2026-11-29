import {
  locales,
  defaultLocale,
  isLocale,
  type Locale,
} from "../../shared/i18n";
import { appUrl } from "./config";
export { locales, defaultLocale, type Locale };
export { translator } from "../../shared/i18n/site";
export function pathWithoutLocale(path: string) {
  const first = path.split("/")[1];
  return isLocale(first) ? path.slice(first.length + 1) || "/" : path;
}
export function sitePath(locale: Locale, path = "/") {
  return (
    (locale === defaultLocale ? "" : `/${locale}`) + pathWithoutLocale(path)
  );
}
export function appHref(locale: Locale, tool?: string) {
  const url = new URL(appUrl + "/");
  url.searchParams.set("lang", locale);
  if (tool) url.hash = `/tools/${encodeURIComponent(tool)}`;
  return url.href;
}
