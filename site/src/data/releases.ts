import data from "../generated/releases.json";
import { locales, defaultLocale, type Locale } from "../i18n";

export type ReleaseAsset = { name: string; url: string; bytes: number };
export type Release = {
  tag: string;
  name: string;
  url: string;
  publishedAt: string;
  body: string;
  assets: ReleaseAsset[];
};
export const releases = data.releases as Release[];
export const latest = releases[0];
export const size = (bytes: number, locale: Locale = defaultLocale) =>
  `${new Intl.NumberFormat(locales[locale].intl, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(bytes / 1024 / 1024)} MB`;
export const date = (value: string, locale: Locale = defaultLocale) =>
  new Date(value).toLocaleDateString(locales[locale].intl, {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
