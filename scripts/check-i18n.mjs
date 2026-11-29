import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
const root = resolve(import.meta.dirname, "..");
const read = (path) => JSON.parse(readFileSync(resolve(root, path), "utf8"));
const locales = read("shared/i18n/locales.json");
const catalog = read("catalog.json");
assert(locales.en, "English must remain the default language");
const domains = ["app", "catalog", "site", "core"];
const messages = {};
for (const locale of Object.keys(locales)) {
  assert(
    /^[a-z]{2,3}(?:-[a-z0-9]+)*$/.test(locale),
    `Invalid locale ID: ${locale}`,
  );
  for (const field of ["label", "htmlLang", "intl", "ogLocale", "images"])
    assert(locales[locale][field], `${locale}: missing ${field}`);
  for (const domain of domains) {
    const en = read(`shared/i18n/locales/en/${domain}.json`);
    const values = read(`shared/i18n/locales/${locale}/${domain}.json`);
    assert.deepEqual(
      Object.keys(values).sort(),
      Object.keys(en).sort(),
      `${locale}/${domain}: translation keys differ`,
    );
    for (const [key, value] of Object.entries(values)) {
      assert(
        typeof value === "string" && value.length,
        `${locale}: empty ${key}`,
      );
      const tokens = (text) =>
        [...text.matchAll(/\{[^{}]*\}/g)].map((match) => match[0]).sort();
      assert.deepEqual(
        tokens(value),
        tokens(en[key]),
        `${locale}: interpolation differs for ${key}`,
      );
    }
    messages[`${locale}/${domain}`] = values;
  }
  for (const key of ["index", "cli", "web", "desktop", "limits"])
    assert(
      existsSync(resolve(root, `site/src/content/docs/${locale}/${key}.md`)),
      `${locale}: missing guide ${key}`,
    );
}
const expected = new Set();
for (const category of catalog.categories)
  for (const field of ["name", "description"])
    expected.add(`category.${category.id}.${field}`);
for (const tool of catalog.tools) {
  for (const field of ["name", "description", "note"])
    expected.add(`tool.${tool.id}.${field}`);
  for (const operation of tool.operations)
    expected.add(`tool.${tool.id}.operation.${operation.id}`);
  for (const option of tool.options) {
    expected.add(`tool.${tool.id}.option.${option.id}`);
    for (const choice of option.choices || [])
      expected.add(`tool.${tool.id}.choice.${option.id}.${choice.value}`);
  }
}
assert.deepEqual(
  [...expected].sort(),
  Object.keys(messages["en/catalog"]).sort(),
  "Catalog translations must cover every tool, operation, option, and choice",
);
const englishTemplates = new Set();
const runtimeLiterals = new Set();
for (const name of readdirSync(resolve(root, "crates/core/src")).filter(
  (name) => name.endsWith(".rs"),
)) {
  for (const match of readFileSync(
    resolve(root, "crates/core/src", name),
    "utf8",
  ).matchAll(/"(?:[^"\\]|\\.)*"/g)) {
    try {
      runtimeLiterals.add(JSON.parse(match[0]));
    } catch {}
  }
}
for (const value of Object.values(messages["en/core"])) {
  assert(
    runtimeLiterals.has(value),
    `Canonical runtime template no longer matches Rust source: ${value}`,
  );
  assert(
    !englishTemplates.has(value),
    `Ambiguous runtime message template: ${value}`,
  );
  englishTemplates.add(value);
}
console.log(
  `i18n: ${Object.keys(locales).join(", ")}; ${domains.reduce((n, domain) => n + Object.keys(messages[`en/${domain}`]).length, 0)} keys per language; catalog coverage and interpolation passed.`,
);
