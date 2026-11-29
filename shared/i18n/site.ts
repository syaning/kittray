import en from "./locales/en/site.json" with { type: "json" };
import zh from "./locales/zh/site.json" with { type: "json" };
import { createTranslator } from "./index";
export const translator = createTranslator(en, { en, zh });
