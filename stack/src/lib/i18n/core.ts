// Translation data and helpers with no React or auth dependencies, so any
// module (including AuthContext, which sits above the language provider) can use them.
import en from "./locales/en.json";
import es from "./locales/es.json";
import fr from "./locales/fr.json";
import hi from "./locales/hi.json";
import pt from "./locales/pt.json";
import zh from "./locales/zh.json";

export const LANGUAGES = [
  { code: "en", label: "English", native: "English", locale: "en-US" },
  { code: "es", label: "Spanish", native: "Español", locale: "es-ES" },
  { code: "hi", label: "Hindi", native: "हिन्दी", locale: "hi-IN" },
  { code: "pt", label: "Portuguese", native: "Português", locale: "pt-BR" },
  { code: "zh", label: "Chinese", native: "中文", locale: "zh-CN" },
  { code: "fr", label: "French", native: "Français", locale: "fr-FR" },
] as const;

export type LangCode = (typeof LANGUAGES)[number]["code"];

export const DICTS: Record<LangCode, Record<string, string>> = { en, es, hi, pt, zh, fr };
export const STORAGE_KEY = "cq_lang";

export type Vars = Record<string, string | number | null | undefined>;

function interpolate(s: string, vars?: Vars) {
  if (!vars) return s;
  for (const [k, v] of Object.entries(vars)) {
    s = s.split(`{${k}}`).join(String(v ?? ""));
  }
  return s;
}

/** Translate outside React (e.g. in AuthContext, which sits above the provider). */
export function translateFor(lang: string, key: string, vars?: Vars) {
  const dict = DICTS[(isLang(lang) ? lang : "en") as LangCode];
  return interpolate(dict?.[key] ?? DICTS.en[key] ?? key, vars);
}

/** The language currently shown, as remembered in this browser. */
export function currentLang(): LangCode {
  try {
    const stored = typeof window !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
    if (isLang(stored)) return stored;
  } catch {}
  return "en";
}

// Response fields that hold dates, and the plan id, are shown in a readable form.
const DATE_FIELDS = ["suspendedUntil", "until"];

/**
 * Text for an API response in the given language. The server tags each
 * user-facing message with a `code`; its translation lives under
 * `errors.<code>` (failures) or `msg.<code>` (successes) and is filled with the
 * response's own fields. Without a translation, English users see the server's
 * text and everyone else sees the translated fallback, so a page never mixes
 * languages.
 */
export function messageFromResponse(data: any, lang: string, fallbackKey: string) {
  const code = data?.code;
  const locale = LANGUAGES.find((l) => l.code === lang)?.locale || "en-US";
  if (code) {
    const vars: Vars = {};
    for (const [k, v] of Object.entries(data || {})) {
      if (v === null || ["string", "number"].includes(typeof v)) vars[k] = v as any;
    }
    for (const k of DATE_FIELDS) {
      if (data?.[k]) {
        vars[k] = new Date(data[k]).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
      }
    }
    if (data?.planId) vars.plan = translateFor(lang, `plan.${data.planId}.name`);
    for (const prefix of ["errors", "msg"]) {
      const key = `${prefix}.${code}`;
      if (key in DICTS.en) return translateFor(lang, key, vars);
    }
  }
  if (lang === "en" && typeof data?.message === "string" && data.message) return data.message;
  return translateFor(lang, fallbackKey);
}

export function isLang(v: unknown): v is LangCode {
  return LANGUAGES.some((l) => l.code === v);
}
