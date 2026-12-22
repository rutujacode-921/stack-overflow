import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import OtpDialog, { OtpChallenge } from "@/components/OtpDialog";
import { useAuth } from "@/lib/AuthContext";
import { useI18n } from "@/lib/i18n";
import Link from "next/link";
import { useRouter } from "next/router";
import React, { useState } from "react";
import { toast } from "react-toastify";

const index = () => {
  const router = useRouter();
  const { Login, verifyLoginOtp, resendLoginOtp, loading } = useAuth();
  const { t, errorText } = useI18n();
  const [form, setform] = useState({ email: "", password: "" });
  const [challenge, setChallenge] = useState<OtpChallenge | null>(null);
  const [rememberDevice, setRememberDevice] = useState(true);
  const [otpError, setOtpError] = useState<string | null>(null);
  const handleChange = (e: any) => {
    setform({ ...form, [e.target.id]: e.target.value });
  };
  const handlesubmit = async (e: any) => {
    e.preventDefault();
    if (!form.email || !form.password) {
      toast.error(t("auth.allFieldsRequired"));
      return;
    }
    try {
      const result: any = await Login(form);
      if (result?.otpRequired) {
        setOtpError(null);
        setChallenge(result);
        return;
      }
      router.push("/");
    } catch (error) {
      console.log(error);
    }
  };

  const handleVerify = async (code: string) => {
    if (!challenge) return;
    setOtpError(null);
    try {
      await verifyLoginOtp({ challengeId: challenge.challengeId, code, rememberDevice });
      setChallenge(null);
      router.push("/");
    } catch (err: any) {
      setOtpError(errorText(err, "otp.failed"));
    }
  };

  const handleResend = async () => {
    if (!challenge) return;
    try {
      const next = await resendLoginOtp(challenge.challengeId);
      setChallenge(next);
      setOtpError(null);
      toast.info(t("otp.resent"));
    } catch (err: any) {
      setOtpError(errorText(err, "otp.failed"));
    }
  };
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-6 lg:mb-8">
          <Link href="/" className="flex items-center justify-center mb-4">
            <div className="w-6 h-6 lg:w-8 lg:h-8 bg-orange-500 rounded mr-2 flex items-center justify-center">
              <div className="w-4 h-4 lg:w-6 lg:h-6 bg-white rounded-sm flex items-center justify-center">
                <div className="w-3 h-3 lg:w-4 lg:h-4 bg-orange-500 rounded-sm"></div>
              </div>
            </div>
            <span className="text-lg lg:text-xl font-bold text-gray-800">
              stack<span className="font-normal">overflow</span>
            </span>
          </Link>
        </div>
        <form onSubmit={handlesubmit}>
          <Card>
            <CardHeader className="space-y-1 text-center">
              <CardTitle className="text-xl lg:text-2xl">
                {t("auth.loginTitle")}
              </CardTitle>
              <CardDescription>
                {t("auth.loginSubtitle")}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email" className="text-sm">
                  {t("auth.email")}
                </Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="m@example.com"
                  onChange={handleChange}
                  value={form.email}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password" className="text-sm">
                  {t("auth.password")}
                </Label>
                <Input
                  id="password"
                  type="password"
                  onChange={handleChange}
                  value={form.password}
                />
              </div>
              <Button
                type="submit"
                className="w-full bg-blue-600 hover:bg-blue-700 text-sm"
              >
                {loading ? t("common.loading") : t("nav.login")}
              </Button>
              <div className="text-center text-sm">
                <Link href="/forgot-password" className="text-blue-600 hover:underline">
                  {t("auth.forgot")}
                </Link>
              </div>
              <div className="text-center text-sm">
                {t("auth.noAccount")}{" "}
                <Link href="/signup" className="text-blue-600 hover:underline">
                  {t("auth.signup")}
                </Link>
              </div>
            </CardContent>
          </Card>
        </form>
        <OtpDialog
          open={Boolean(challenge)}
          title={t("auth.newDeviceTitle")}
          description={t("auth.newDeviceHelp")}
          challenge={challenge}
          busy={loading}
          error={otpError}
          onVerify={handleVerify}
          onResend={handleResend}
          onClose={() => setChallenge(null)}
        >
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <Checkbox
              checked={rememberDevice}
              onCheckedChange={(v) => setRememberDevice(v === true)}
            />
            {t("auth.rememberDevice")}
          </label>
        </OtpDialog>
      </div>
    </div>
  );
};

export default index;
