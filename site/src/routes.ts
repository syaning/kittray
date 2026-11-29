import source from "../../catalog.json";
import { locales, sitePath, type Locale } from "./i18n";
export const routes = [
  { path: "/", page: "home" },
  { path: "/tools/", page: "tools" },
  ...source.tools.map((tool) => ({
    path: `/tools/${tool.id}/`,
    page: "tool",
    toolId: tool.id,
  })),
  { path: "/download/", page: "download" },
  { path: "/changelog/", page: "changelog" },
  { path: "/privacy/", page: "privacy" },
  { path: "/about/", page: "about" },
  ...["index", "cli", "web", "desktop", "limits"].map((docKey) => ({
    path: docKey === "index" ? "/docs/" : `/docs/${docKey}/`,
    page: "docs",
    docKey,
  })),
];
export function localizedRoutes() {
  return (Object.keys(locales) as Locale[]).flatMap((locale) =>
    routes.map((route) => ({
      params: {
        path:
          sitePath(locale, route.path).replace(/^\/+|\/+$/g, "") || undefined,
      },
      props: { ...route, locale },
    })),
  );
}
