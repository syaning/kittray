import { useEffect, useRef, type ReactNode } from "react";
import { Check, Globe, Moon, Palette, Settings2, Sun, X } from "lucide-react";
import { translator } from "../../../shared/i18n/app";
import { isLocale, locales, type Locale } from "../../../shared/i18n";
import { themes, type Theme } from "../preferences";

// Add sections and controls here without changing the workbench or tool state.
const sections = [
  {
    id: "appearance",
    title: "app.settingsAppearance",
    icon: Palette,
    fields: ["theme"],
  },
  { id: "language", title: "app.language", icon: Globe, fields: ["locale"] },
] as const;
type SettingId = (typeof sections)[number]["fields"][number];

type Props = {
  open: boolean;
  onClose: () => void;
  locale: Locale;
  onLocaleChange: (locale: Locale) => void;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
};

export function SettingsDialog({
  open,
  onClose,
  locale,
  onLocaleChange,
  theme,
  onThemeChange,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const tx = translator(locale);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    else if (!open && element.open) element.close();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  const controls: Record<SettingId, ReactNode> = {
    theme: (
      <fieldset className="theme-options">
        <legend>{tx("app.settingsTheme")}</legend>
        <p id="theme-description" className="settings-description">
          {tx("app.settingsThemeDescription")}
        </p>
        <div className="theme-choices">
          {themes.map((value) => {
            const Icon = value === "light" ? Sun : Moon;
            return (
              <label
                key={value}
                className={`theme-choice ${theme === value ? "is-selected" : ""}`}
              >
                <input
                  type="radio"
                  name="theme"
                  value={value}
                  checked={theme === value}
                  onChange={() => onThemeChange(value)}
                  aria-describedby="theme-description"
                />
                <span
                  className={`theme-swatch theme-swatch-${value}`}
                  aria-hidden="true"
                >
                  <span />
                  <span>
                    <i />
                    <i />
                    <i />
                  </span>
                </span>
                <span className="theme-choice-caption">
                  <Icon size={17} />
                  {tx(
                    value === "light"
                      ? "app.settingsLight"
                      : "app.settingsDark",
                  )}
                  <Check
                    size={16}
                    className="theme-selected"
                    aria-hidden="true"
                  />
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
    ),
    locale: (
      <div className="settings-language">
        <label htmlFor="settings-locale">
          {tx("app.settingsLanguageLabel")}
        </label>
        <p id="language-description" className="settings-description">
          {tx("app.settingsLanguageDescription")}
        </p>
        <select
          id="settings-locale"
          value={locale}
          aria-describedby="language-description"
          onChange={(event) => {
            if (isLocale(event.target.value))
              onLocaleChange(event.target.value);
          }}
        >
          {Object.entries(locales).map(([id, item]) => (
            <option key={id} value={id} lang={item.htmlLang}>
              {item.label}
            </option>
          ))}
        </select>
      </div>
    ),
  };
  return (
    <dialog
      ref={dialog}
      id="app-settings"
      className="settings-dialog"
      aria-labelledby="settings-title"
      aria-describedby="settings-intro"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          const bounds = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < bounds.left ||
            event.clientX > bounds.right ||
            event.clientY < bounds.top ||
            event.clientY > bounds.bottom
          )
            event.currentTarget.close();
        }
      }}
    >
      <header className="settings-header">
        <div className="settings-heading">
          <Settings2 size={21} />
          <h2 id="settings-title">{tx("app.settings")}</h2>
        </div>
        <button
          className="icon-button"
          aria-label={tx("app.settingsClose")}
          onClick={() => dialog.current?.close()}
        >
          <X size={20} />
        </button>
      </header>
      <p id="settings-intro" className="settings-intro">
        {tx("app.settingsIntro")}
      </p>
      <div className="settings-sections">
        {sections.map(({ id, title, icon: Icon, fields }) => (
          <section
            key={id}
            className="settings-section"
            aria-labelledby={`settings-section-${id}`}
          >
            <h3 id={`settings-section-${id}`}>
              <Icon size={17} />
              {tx(title)}
            </h3>
            {fields.map((field) => (
              <div key={field}>{controls[field]}</div>
            ))}
          </section>
        ))}
      </div>
      <footer className="settings-footer">
        <Check size={14} />
        <span>{tx("app.settingsSaved")}</span>
      </footer>
    </dialog>
  );
}
