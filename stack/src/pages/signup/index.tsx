import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { useAuth } from "@/lib/AuthContext";
import { useI18n } from "@/lib/i18n";
import { useState } from "react";
import { useRouter } from "next/router";
import { toast } from "react-toastify";

export default function SignUpPage() {
  const router = useRouter();
  const { Signup, loading } = useAuth();
  const { t } = useI18n();
  const [form, setform] = useState({ name: "", email: "", phone: "", password: "" });
  const handleChange = (e: any) => {
    setform({ ...form, [e.target.id]: e.target.value });
  };
  const handlesubmit = async (e: any) => {
    e.preventDefault();
    if (!form.name || !form.email || !form.password) {
      toast.error(t("auth.allFieldsRequired"));
      return;
    }
    try {
      await Signup(form);
      router.push("/");
    } catch (error) {
      console.log(error);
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
                {t("signup.title")}
              </CardTitle>
              <CardDescription>
                {t("signup.subtitle")}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name" className="text-sm">
                  {t("signup.displayName")}
                </Label>
                <Input
                  id="name"
                  placeholder={t("signup.displayNamePlaceholder")}
                  value={form.name}
                  onChange={handleChange}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email" className="text-sm">
                  {t("auth.email")}
                </Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="m@example.com"
                  value={form.email}
                  onChange={handleChange}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="phone" className="text-sm">
                  {t("signup.phone")} <span className="text-gray-500">({t("common.optional")})</span>
                </Label>
                <Input
                  id="phone"
                  type="tel"
                  placeholder="9876543210"
                  value={form.phone}
                  onChange={handleChange}
                />
                <p className="text-xs text-gray-600">
                  {t("signup.phoneHelp")}
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="password" className="text-sm">
                  {t("auth.password")}
                </Label>
                <Input
                  id="password"
                  type="password"
                  value={form.password}
                  onChange={handleChange}
                />
                <p className="text-xs text-gray-600">
                  {t("signup.passwordHelp")}
                </p>
              </div>

              <div className="flex items-start space-x-2">
                <Checkbox id="terms" className="mt-1" />
                <Label htmlFor="terms" className="text-sm leading-relaxed">
                  {t("signup.agree")}{" "}
                  <Link href="#" className="text-blue-600 hover:underline">
                    {t("signup.terms")}
                  </Link>{" "}
                  {t("common.and")}{" "}
                  <Link href="#" className="text-blue-600 hover:underline">
                    {t("signup.privacy")}
                  </Link>
                </Label>
              </div>

              <Button
                type="submit"
                className="w-full bg-blue-600 hover:bg-blue-700 text-sm"
              >
                {loading ? t("signup.signingUp") : t("auth.signup")}
              </Button>

              <div className="text-center text-sm">
                {t("signup.haveAccount")}{" "}
                <Link href="/auth" className="text-blue-600 hover:underline">
                  {t("nav.login")}
                </Link>
              </div>
            </CardContent>
          </Card>
        </form>
      </div>
    </div>
  );
}
