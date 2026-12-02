import { localizedCatalog } from "../../../shared/i18n/catalog";
import { defaultLocale, type Locale } from "../i18n";
import { quote, examples } from "./cli";

const icons: Record<string, string> = {
  datetime: "clock",
  data: "data",
  encoding: "encoding",
  checksum: "shield",
  text: "text",
  generator: "spark",
  image: "image",
  pdf: "office",
  web: "globe",
  converter: "convert",
  office: "office",
};
export function toolData(locale: Locale) {
  const catalog = localizedCatalog(locale);
  const categoryInfo = catalog.categories.map((category) => ({
    ...category,
    icon: icons[category.id],
  }));
  const tools = catalog.tools.map((tool) => {
    const input =
      tool.inputKind === "pdf"
        ? " --input document.pdf"
        : tool.inputKind === "image"
          ? " --input image.png"
          : tool.inputKind === "none"
            ? ""
            : ` --text ${quote(tool.sample)}`;
    const secondary =
      tool.secondary &&
      ["diff", "timezone", "datecalc", "url"].includes(tool.id)
        ? ` --secondary ${quote(tool.secondary)}`
        : "";
    return {
      ...tool,
      categoryInfo: categoryInfo.find(
        (category) => category.id === tool.category,
      )!,
      cli:
        examples[tool.id] ||
        `kittray ${tool.id} ${tool.operations[0].id}${input}${secondary}`,
    };
  });
  return {
    tools,
    categories: categoryInfo.map((category) => ({
      ...category,
      tools: tools.filter((tool) => tool.category === category.id),
    })),
    operationCount: tools.reduce(
      (total, tool) => total + tool.operations.length,
      0,
    ),
  };
}
export const { tools, categories, operationCount } = toolData(defaultLocale);
