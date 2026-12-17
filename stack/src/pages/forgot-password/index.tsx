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
import Link from "next/link";
import React, { useState } from "react";
import { toast } from "react-toastify";

type Method = "email" | "phone";

export default function ForgotPasswordPage() {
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
          ? "Enter your registered email address"
          : "Enter your registered phone number"
      );
      return;
    }
    setLoading(true);
    try {
      const res = await axiosInstance.post("/user/forgot-password", {
        identifier: identifier.trim(),
      });
      setSuccess({
        message: res.data.message,
        previewUrl: res.data.emailPreviewUrl || null,
      });
      toast.success("Password reset successfully");
    } catch (err: any) {
      const msg = err.response?.data?.message || "Failed to reset password";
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
              Forgot your password?
            </CardTitle>
            <CardDescription>
              We&apos;ll generate a new password and send it to your registered
              email address.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {success ? (
              <div className="space-y-4">
                <div className="rounded-md border border-green-200 bg-green-50 p-4 text-sm text-green-800">
                  {success.message} It contains only letters. Log in with it
                  right away.
                </div>
                {success.previewUrl && (
                  <p className="text-xs text-gray-600">
                    Development mode, no SMTP configured:{" "}
                    <a
                      href={success.previewUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-blue-600 hover:underline"
                    >
                      open the test email
                    </a>
                    .
                  </p>
                )}
                <Link href="/auth">
                  <Button className="w-full bg-blue-600 hover:bg-blue-700 text-sm">
                    Back to log in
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
                    Email
                  </Button>
                  <Button
                    type="button"
                    variant={method === "phone" ? "default" : "outline"}
                    className="text-sm"
                    onClick={() => switchMethod("phone")}
                  >
                    Phone number
                  </Button>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="identifier" className="text-sm">
                    {method === "email"
                      ? "Registered email address"
                      : "Registered phone number"}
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
                  {loading ? "Generating..." : "Generate new password"}
                </Button>
                <p className="text-xs text-gray-600 text-center">
                  You can use this option once per day.
                </p>
                <div className="text-center text-sm">
                  Remembered it?{" "}
                  <Link href="/auth" className="text-blue-600 hover:underline">
                    Log in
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
