import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "@/locales/en.json";
import fr from "@/locales/fr.json";
import type { Language } from "@/lib/types";

declare module "i18next" {
  interface CustomTypeOptions {
    resources: { translation: typeof en };
  }
}

const STORAGE_KEY = "omw-crm.language";

/** Before signing in: the last language used here, then the browser's. */
function initialLanguage(): Language {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "fr" || stored === "en") return stored;
  } catch {
    // Storage unavailable: fall back to the browser.
  }
  return navigator.language.toLowerCase().startsWith("en") ? "en" : "fr";
}

i18n.use(initReactI18next).init({
  // `satisfies` fails the build when French misses a text that English has.
  resources: { en: { translation: en }, fr: { translation: fr satisfies typeof en } },
  lng: initialLanguage(),
  fallbackLng: "en",
  interpolation: { escapeValue: false },
});

function apply(language: string) {
  document.documentElement.lang = language;
  try {
    localStorage.setItem(STORAGE_KEY, language);
  } catch {
    // Storage unavailable: the choice just won't persist.
  }
}
apply(i18n.language);
i18n.on("languageChanged", apply);

export default i18n;
