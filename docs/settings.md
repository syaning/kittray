# Application settings

The top-bar Settings button opens the same panel in the browser and Tauri desktop applications. Command/Ctrl + comma also opens it. Changes take effect immediately; there is no separate Save action.

## Current preferences

| Group      | Preference                    | Behavior                                                                                             |
| ---------- | ----------------------------- | ---------------------------------------------------------------------------------------------------- |
| Appearance | Light or dark                 | Dark is the initial default; the selected theme is saved locally.                                    |
| Language   | English or Simplified Chinese | English is the initial default; an explicit URL language takes precedence over the saved preference. |

Settings preserve the active tool, operation, input, options, favorites, and existing output. They never rerun a tool. Both preferences work offline. The native window title follows the selected language.

## Structure and extension

- `web/src/components/SettingsDialog.tsx` owns the accessible native dialog, section registry, and controls. Add a section or a field to the registry and its typed control map.
- `web/src/preferences.ts` defines validated preferences, defaults, and local-storage persistence. Add a typed definition and hook for new stored preferences. Keep existing storage keys, or provide an explicit migration when a format changes.
- `web/src/i18n.ts` remains the source of truth for language precedence, the URL, and native window titles. The dialog uses this hook through its parent; it does not maintain a second language state.
- `shared/i18n/locales/<locale>/app.json` provides localized labels and descriptions. Add each new message to every supported language.

Use the existing section layout for additional options. Introduce subsection navigation only when there are enough groups to need it. Validate persisted values and preserve existing user preferences during upgrades.

The modal uses HTML `dialog.showModal()` for native modality, keyboard handling, and focus return. An explicit Close button and backdrop dismissal are also available. Background scrolling is restored on close, and tool shortcuts are suspended while settings are open.

## Tool discovery and favorites

Keep every installed tool discoverable by default. Categories and search cover the full catalog; Favorites provides a personal selection without hiding tools or breaking deep links. Individual visibility switches would create an additional list to maintain and could make new tools harder to discover, so this version does not add them.

If a much larger catalog makes navigation cumbersome, first consider a default-start-view preference (All tools or Favorites), favorite ordering, and optional category collapse persistence. Tool enablement belongs to a separate future plugin-management feature if tools gain installation costs or platform permissions.

## Verification

`pnpm test:web` exercises both languages, settings persistence, theme and language changes with retained tool data, keyboard access and focus return, favorites filtering, mobile layout, and offline behavior. Native desktop verification also checks appearance, language, and window titles.
