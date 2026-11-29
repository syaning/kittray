import en from "./locales/en/app.json" with { type: "json" };
import zh from "./locales/zh/app.json" with { type: "json" };
import { createTranslator } from "./index";
export const translator = createTranslator(en, { en, zh });
