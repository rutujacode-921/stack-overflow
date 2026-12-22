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
import axiosInstance from "@/lib/axiosinstance";
import { useI18n } from "@/lib/i18n";
import Link from "next/link";
import React, { useState } from "react";
import { toast } from "react-toastify";

type Method = "email" | "phone";

export default function ForgotPasswordPage() {
  const { t, serverText, errorText } = useI18n();
  const [method, setMethod] = useState<Method>("email");
  const [identifier, setIdentifier] = useState("");
  const [loading, setLoading] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const [success, setSuccess] = useState<{
    message: string;
    previewUrl: string | null;
  } | null>(null);

  const switchMethod = (next: Method) => {
    setMethod(next);
    setIdentifier("");
    setWarning(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWarning(null);
    if (!identifier.trim()) {
      toast.error(
        method === "email"
          ? t("forgot.enterEmail")
          : t("forgot.enterPhone")
      );
      return;
    }
    setLoading(true);
    try {
      const res = await axiosInstance.post("/user/forgot-password", {
        identifier: identifier.trim(),
      });
      setSuccess({
        message: serverText(res.data, "forgot.success"),
        previewUrl: res.data.emailPreviewUrl || null,
      });
      toast.success(t("forgot.success"));
    } catch (err: any) {
      const msg = errorText(err, "forgot.failed");
      if (err.response?.status === 429) {
        setWarning(msg);
      } else {
        toast.error(msg);
      }
    } finally {
      setLoading(false);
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
        <Card>
          <CardHeader className="space-y-1 text-center">
            <CardTitle className="text-xl lg:text-2xl">
              {t("auth.forgot")}
            </CardTitle>
            <CardDescription>
              {t("forgot.subtitle")}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {success ? (
              <div className="space-y-4">
                <div className="rounded-md border border-green-200 bg-green-50 p-4 text-sm text-green-800">
                  {success.message} {t("forgot.lettersOnly")}
                </div>
                {success.previewUrl && (
                  <p className="text-xs text-gray-600">
                    {t("forgot.devMode")}{" "}
                    <a
                      href={success.previewUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-blue-600 hover:underline"
                    >
                      {t("otp.openTestEmail")}
                    </a>
                    .
                  </p>
                )}
                <Link href="/auth">
                  <Button className="w-full bg-blue-600 hover:bg-blue-700 text-sm">
                    {t("forgot.backToLogin")}
                  </Button>
                </Link>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant={method === "email" ? "default" : "outline"}
                    className="text-sm"
                    onClick={() => switchMethod("email")}
                  >
                    {t("auth.email")}
                  </Button>
                  <Button
                    type="button"
                    variant={method === "phone" ? "default" : "outline"}
                    className="text-sm"
                    onClick={() => switchMethod("phone")}
                  >
                    {t("signup.phone")}
                  </Button>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="identifier" className="text-sm">
                    {method === "email"
                      ? t("forgot.registeredEmail")
                      : t("forgot.registeredPhone")}
                  </Label>
                  <Input
                    id="identifier"
                    type={method === "email" ? "email" : "tel"}
                    placeholder={
                      method === "email" ? "m@example.com" : "9876543210"
                    }
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                  />
                </div>

                {warning && (
                  <div
                    role="alert"
                    className="rounded-md border border-yellow-300 bg-yellow-50 p-3 text-sm text-yellow-800"
                  >
                    {warning}
                  </div>
                )}

                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-blue-600 hover:bg-blue-700 text-sm"
                >
                  {loading ? t("forgot.generating") : t("forgot.generate")}
                </Button>
                <p className="text-xs text-gray-600 text-center">
                  {t("forgot.oncePerDay")}
                </p>
                <div className="text-center text-sm">
                  {t("forgot.remembered")}{" "}
                  <Link href="/auth" className="text-blue-600 hover:underline">
                    {t("nav.login")}
                  </Link>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
