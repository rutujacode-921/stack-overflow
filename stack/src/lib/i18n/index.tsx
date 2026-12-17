import { useAuth } from "@/lib/AuthContext";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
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

const DICTS: Record<LangCode, Record<string, string>> = { en, es, hi, pt, zh, fr };
const STORAGE_KEY = "cq_lang";

type Vars = Record<string, string | number | null | undefined>;

interface I18nValue {
  lang: LangCode;
  locale: string;
  t: (key: string, vars?: Vars) => string;
  formatDate: (d: string | number | Date, opts?: Intl.DateTimeFormatOptions) => string;
  formatDateTime: (d: string | number | Date) => string;
  timeAgo: (d: string | number | Date) => string;
  applyLanguage: (code: LangCode) => void;
}

const I18nContext = createContext<I18nValue | null>(null);

const isLang = (v: unknown): v is LangCode => LANGUAGES.some((l) => l.code === v);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  // Start in English so server and first client render match, then switch.
  const [lang, setLang] = useState<LangCode>("en");

  useEffect(() => {
    let next: LangCode = "en";
    if (user?.preferredLanguage && isLang(user.preferredLanguage)) {
      next = user.preferredLanguage;
    } else {
      try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (isLang(stored)) next = stored;
      } catch {}
    }
    setLang(next);
  }, [user?.preferredLanguage]);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {}
  }, [lang]);

  const locale = LANGUAGES.find((l) => l.code === lang)!.locale;

  const t = useCallback(
    (key: string, vars?: Vars) => {
      let s = DICTS[lang]?.[key] ?? DICTS.en[key] ?? key;
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          s = s.split(`{${k}}`).join(String(v ?? ""));
        }
      }
      return s;
    },
    [lang]
  );

  const value = useMemo<I18nValue>(() => {
    const fmtDate = (d: string | number | Date, opts?: Intl.DateTimeFormatOptions) =>
      new Date(d).toLocaleDateString(locale, opts || { year: "numeric", month: "short", day: "numeric" });
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    return {
      lang,
      locale,
      t,
      formatDate: fmtDate,
      formatDateTime: (d) =>
        new Date(d).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" }),
      timeAgo: (d) => {
        const secs = Math.round((new Date(d).getTime() - Date.now()) / 1000);
        const abs = Math.abs(secs);
        if (abs < 60) return rtf.format(secs, "second");
        if (abs < 3600) return rtf.format(Math.round(secs / 60), "minute");
        if (abs < 86400) return rtf.format(Math.round(secs / 3600), "hour");
        if (abs < 604800) return rtf.format(Math.round(secs / 86400), "day");
        return fmtDate(d);
      },
      applyLanguage: (code) => setLang(code),
    };
  }, [lang, locale, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside I18nProvider");
  return ctx;
}
