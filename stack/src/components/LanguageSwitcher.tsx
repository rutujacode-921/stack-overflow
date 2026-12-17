import OtpDialog, { OtpChallenge } from "@/components/OtpDialog";
import { useAuth } from "@/lib/AuthContext";
import axiosInstance from "@/lib/axiosinstance";
import { LANGUAGES, LangCode, useI18n } from "@/lib/i18n";
import { Globe } from "lucide-react";
import { useRouter } from "next/router";
import React, { useState } from "react";
import { toast } from "react-toastify";

/**
 * Language picker. Changing language is verified: French by an emailed OTP,
 * every other language by an OTP sent to the registered mobile number.
 */
export default function LanguageSwitcher() {
  const { user, persistUser } = useAuth();
  const { lang, t, applyLanguage } = useI18n();
  const router = useRouter();
  const [pending, setPending] = useState<LangCode | null>(null);
  const [challenge, setChallenge] = useState<OtpChallenge | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const request = async (code: LangCode) => {
    setBusy(true);
    setError(null);
    try {
      const res = await axiosInstance.post("/user/language/request", { language: code });
      if (res.data.changed) {
        applyLanguage(code);
        return;
      }
      setPending(code);
      setChallenge(res.data);
    } catch (err: any) {
      const data = err.response?.data;
      if (data?.code === "PHONE_REQUIRED") {
        toast.warn(t("lang.phoneRequired"));
        if (user?._id) router.push(`/users/${user._id}?edit=1`);
      } else {
        toast.error(data?.message || t("lang.failed"));
      }
    } finally {
      setBusy(false);
    }
  };

  const onSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const code = e.target.value as LangCode;
    if (code === lang) return;
    if (!user) {
      toast.info(t("lang.loginRequired"));
      router.push("/auth");
      return;
    }
    request(code);
  };

  const verify = async (code: string) => {
    if (!challenge) return;
    setBusy(true);
    setError(null);
    try {
      const res = await axiosInstance.post("/user/language/verify", {
        challengeId: challenge.challengeId,
        code,
      });
      if (res.data.data) persistUser(res.data.data);
      applyLanguage(res.data.language);
      setChallenge(null);
      setPending(null);
      toast.success(t("lang.changed"));
    } catch (err: any) {
      setError(err.response?.data?.message || t("lang.failed"));
    } finally {
      setBusy(false);
    }
  };

  const target = LANGUAGES.find((l) => l.code === pending);

  return (
    <>
      <label className="flex items-center gap-1 text-sm text-gray-700">
        <Globe className="w-4 h-4" aria-hidden />
        <span className="sr-only">{t("lang.label")}</span>
        <select
          value={lang}
          onChange={onSelect}
          disabled={busy}
          className="bg-transparent border border-gray-300 rounded px-1.5 py-1 text-sm max-w-[7.5rem]"
        >
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.native}
            </option>
          ))}
        </select>
      </label>
      <OtpDialog
        open={Boolean(challenge)}
        title={t("lang.verifyTitle", { language: target?.native || "" })}
        description={
          challenge?.channel === "email" ? t("lang.verifyEmailHelp") : t("lang.verifySmsHelp")
        }
        challenge={challenge}
        busy={busy}
        error={error}
        onVerify={verify}
        onResend={() => pending && request(pending)}
        onClose={() => {
          setChallenge(null);
          setPending(null);
          setError(null);
        }}
      />
    </>
  );
}
