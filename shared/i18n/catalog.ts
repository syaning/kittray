import raw from "../../catalog.json" with { type: "json" };
import { createTranslator, type Locale } from "./index";
import en from "./locales/en/catalog.json" with { type: "json" };
import zh from "./locales/zh/catalog.json" with { type: "json" };
const dictionaries = { en, zh } satisfies Record<
  Locale,
  Record<keyof typeof en, string>
>;
const catalogTranslator = createTranslator(en, dictionaries);
const searchText = new Map(
  raw.tools.map((tool) => [
    tool.id,
    [
      tool.id,
      tool.keywords,
      ...Object.values(dictionaries).flatMap((dictionary) =>
        Object.entries(dictionary)
          .filter(
            ([key]) =>
              key.startsWith(`tool.${tool.id}.`) &&
              (key.endsWith(".name") ||
                key.endsWith(".description") ||
                key.includes(".operation.") ||
                key.includes(".choice.")),
          )
          .map(([, value]) => value),
      ),
    ].join(" "),
  ]),
);

// IDs, option values, defaults, examples, and user content are language independent.
export function localizedCatalog(locale: Locale) {
  const t = (key: string) => catalogTranslator(locale)(key as keyof typeof en);
  return {
    categories: raw.categories.map((category) => ({
      ...category,
      name: t(`category.${category.id}.name`),
      description: t(`category.${category.id}.description`),
    })),
    tools: raw.tools.map((tool) => ({
      ...tool,
      searchText: searchText.get(tool.id)!,
      name: t(`tool.${tool.id}.name`),
      description: t(`tool.${tool.id}.description`),
      note: t(`tool.${tool.id}.note`),
      operations: tool.operations.map((operation) => ({
        ...operation,
        label: t(`tool.${tool.id}.operation.${operation.id}`),
      })),
      options: tool.options.map((option) => ({
        ...option,
        label: t(`tool.${tool.id}.option.${option.id}`),
        ...("choices" in option && option.choices
          ? {
              choices: option.choices.map((choice) => ({
                ...choice,
                label: t(`tool.${tool.id}.choice.${option.id}.${choice.value}`),
              })),
            }
          : {}),
      })),
    })),
  };
}
