// Texts, as in gnw-catalog: the first visit follows the browser's language; a choice made
// with the selector is remembered in this browser; a missing text falls back to English.
// Adding a language = one file in js/lang/ and one line in each list below.
import es from "./lang/es.js";
import en from "./lang/en.js";
import fr from "./lang/fr.js";
import de from "./lang/de.js";
import it from "./lang/it.js";
import ptPT from "./lang/pt-PT.js";
import ptBR from "./lang/pt-BR.js";
import ru from "./lang/ru.js";
import zh from "./lang/zh.js";
import zhHant from "./lang/zh-Hant.js";
import ja from "./lang/ja.js";
import ko from "./lang/ko.js";

// In the selector's order, each named in its own language.
export const LANGS = { es: "Español", en: "English", fr: "Français", de: "Deutsch", it: "Italiano",
  "pt-PT": "Português (Portugal)", "pt-BR": "Português (Brasil)", ru: "Русский", zh: "简体中文", "zh-Hant": "繁體中文", ja: "日本語", ko: "한국어" };

const T = { es, en, fr, de, it, "pt-PT": ptPT, "pt-BR": ptBR, ru, zh, "zh-Hant": zhHant, ja, ko };

// A browser language tag -> one of ours: "zh-TW", "zh-HK", "zh-MO" and "zh-Hant-*" are
// Traditional Chinese, any other "zh" Simplified; "pt-BR" is Brazilian Portuguese, any other
// "pt" European; the rest by their first two letters.
function pick(tag) {
  const t = String(tag).toLowerCase();
  if (t.startsWith("zh")) return /hant|-tw|-hk|-mo/.test(t) ? "zh-Hant" : "zh";
  if (t.startsWith("pt")) return /-br/.test(t) ? "pt-BR" : "pt-PT";
  return T[t.slice(0, 2)] ? t.slice(0, 2) : null;
}

const KEY = "assets-extractor.lang";

export function initialLang() {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && T[saved]) return saved;
  } catch { /* storage blocked: follow the browser */ }
  for (const l of navigator.languages || [navigator.language || "en"]) {
    const code = pick(l);
    if (code) return code;
  }
  return "en";
}

export function saveLang(lang) {
  try { localStorage.setItem(KEY, lang); } catch { /* not remembered, still applied */ }
}

let current = "en";
export function setLang(lang) {
  current = T[lang] ? lang : "en";
  document.documentElement.lang = current === "zh" ? "zh-Hans" : current;
}
export function lang() { return current; }

// t("download", name): {0}, {1}... are the arguments, in order.
export function t(key, ...args) {
  // (a text missing for a few minutes after an update, while GitHub Pages still serves an older
  // language file next to a newer page: shown as nothing, never as its key)
  let s = T[current][key] ?? T.en[key] ?? "";
  args.forEach((v, i) => { s = s.replaceAll(`{${i}}`, v); });
  return s;
}

// Fill every [data-i18n] element.
export function applyTexts(rootEl = document) {
  for (const el of rootEl.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
}
