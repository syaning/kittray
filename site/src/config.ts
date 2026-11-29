export const repository = "https://github.com/syaning/kittray";
export const releasesUrl = `${repository}/releases`;
export const siteUrl = (
  process.env.SITE_URL || "http://127.0.0.1:4321"
).replace(/\/$/, "");
export const appUrl = (
  process.env.PUBLIC_APP_URL || "http://127.0.0.1:4173"
).replace(/\/$/, "");
export const toolUrl = (id: string) =>
  `${appUrl}/#/tools/${encodeURIComponent(id)}`;
