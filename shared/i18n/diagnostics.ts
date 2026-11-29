import en from "./locales/en/core.json" with { type: "json" };
import zh from "./locales/zh/core.json" with { type: "json" };
import type { Locale } from "./index";
const dictionaries = { en, zh } satisfies Record<
  Locale,
  Record<keyof typeof en, string>
>;
const placeholders = /\{[^{}]*\}/g;
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const patterns = Object.values(dictionaries)
  .flatMap((dictionary) =>
    Object.entries(dictionary).map(([key, template]) => {
      let expression = "^",
        offset = 0;
      for (const match of template.matchAll(placeholders)) {
        expression +=
          escape(template.slice(offset, match.index)) + "([\\s\\S]*?)";
        offset = match.index! + match[0].length;
      }
      expression += escape(template.slice(offset)) + "$";
      return {
        key: key as keyof typeof en,
        pattern: new RegExp(expression),
        size: template.length,
      };
    }),
  )
  .sort((a, b) => b.size - a.size);

// Apply only to diagnostic fields, never to result data or user input.
export function translateDiagnostic(locale: Locale, source: string): string {
  for (const item of patterns) {
    const match = item.pattern.exec(source);
    if (!match) continue;
    let index = 0;
    return dictionaries[locale][item.key].replace(
      placeholders,
      () => match[++index] ?? "",
    );
  }
  return source;
}
