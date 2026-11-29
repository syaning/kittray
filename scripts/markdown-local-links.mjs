import registry from "../shared/i18n/locales.json" with { type: "json" };
// Sätteri plugin factory: localize links in the Markdown AST at build time.
export default function localizedLinks(context) {
  const locale = context.fileURL?.pathname.match(
    /\/content\/docs\/([^/]+)\//,
  )?.[1];
  if (!locale || locale === "en" || !Object.hasOwn(registry, locale))
    return null;
  return {
    name: "kittray-localized-links",
    link(node, ctx) {
      if (node.url.startsWith("/") && !node.url.startsWith("//"))
        ctx.setField(node, "url", `/${locale}${node.url}`);
    },
  };
}
