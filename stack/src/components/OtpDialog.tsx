import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n";
import { Mail, Smartphone } from "lucide-react";
import React, { useEffect, useState } from "react";

export interface OtpChallenge {
  challengeId: string;
  channel: "email" | "sms";
  destination?: string;
  devPreviewUrl?: string;
  devCode?: string;
}

interface Props {
  open: boolean;
  title: string;
  description?: string;
  challenge: OtpChallenge | null;
  busy?: boolean;
  error?: string | null;
  onVerify: (code: string) => void;
  onResend?: () => void;
  onClose: () => void;
  children?: React.ReactNode;
}

/** Shared 6-digit code entry used for login and language-change verification. */
export default function OtpDialog({
  open,
  title,
  description,
  challenge,
  busy,
  error,
  onVerify,
  onResend,
  onClose,
  children,
}: Props) {
  const { t } = useI18n();
  const [code, setCode] = useState("");

  useEffect(() => {
    setCode("");
  }, [challenge?.challengeId]);

  const Icon = challenge?.channel === "sms" ? Smartphone : Mail;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md bg-white text-gray-900">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Icon className="w-5 h-5 text-orange-600" />
            {title}
          </DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (code.length === 6) onVerify(code);
          }}
        >
          {description && <p className="text-sm text-gray-600">{description}</p>}
          {challenge?.destination && (
            <p className="text-sm text-gray-700">
              {challenge.channel === "sms"
                ? t("otp.sentToPhone", { destination: challenge.destination })
                : t("otp.sentToEmail", { destination: challenge.destination })}
            </p>
          )}
          <Input
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="123456"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            className="text-center text-2xl tracking-[0.5em] font-mono"
            aria-label={t("otp.codeLabel")}
          />
          {error && (
            <p role="alert" className="text-sm text-red-600">
              {error}
            </p>
          )}
          {(challenge?.devCode || challenge?.devPreviewUrl) && (
            <div className="rounded border border-dashed border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
              {t("otp.devNotice")}{" "}
              {challenge.devCode && <strong className="font-mono">{challenge.devCode}</strong>}
              {challenge.devPreviewUrl && (
                <a href={challenge.devPreviewUrl} target="_blank" rel="noreferrer" className="underline">
                  {t("otp.openTestEmail")}
                </a>
              )}
            </div>
          )}
          {children}
          <div className="flex items-center justify-between gap-2">
            {onResend ? (
              <Button type="button" variant="ghost" size="sm" onClick={onResend} disabled={busy}>
                {t("otp.resend")}
              </Button>
            ) : (
              <span />
            )}
            <Button
              type="submit"
              disabled={busy || code.length !== 6}
              className="bg-blue-600 hover:bg-blue-700 text-white"
            >
              {busy ? t("common.verifying") : t("otp.verify")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
