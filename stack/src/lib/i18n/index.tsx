import { useAuth } from "@/lib/AuthContext";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  currentLang,
  DICTS,
  isLang,
  LANGUAGES,
  messageFromResponse,
  STORAGE_KEY,
  translateFor,
  type LangCode,
  type Vars,
} from "./core";

export { currentLang, LANGUAGES, messageFromResponse, translateFor };
export type { LangCode };

interface I18nValue {
  lang: LangCode;
  locale: string;
  t: (key: string, vars?: Vars) => string;
  formatDate: (d: string | number | Date, opts?: Intl.DateTimeFormatOptions) => string;
  formatDateTime: (d: string | number | Date) => string;
  timeAgo: (d: string | number | Date) => string;
  applyLanguage: (code: LangCode) => void;
  /** Message for a failed request, in the current language. */
  errorText: (err: any, fallbackKey?: string) => string;
  /** Message for a successful response, in the current language. */
  serverText: (data: any, fallbackKey: string) => string;
}

const I18nContext = createContext<I18nValue | null>(null);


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

  const t = useCallback((key: string, vars?: Vars) => translateFor(lang, key, vars), [lang]);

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
      errorText: (err, fallbackKey = "common.error") =>
        messageFromResponse(err?.response?.data, lang, fallbackKey),
      serverText: (data, fallbackKey) => messageFromResponse(data, lang, fallbackKey),
    };
  }, [lang, locale, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside I18nProvider");
  return ctx;
}
