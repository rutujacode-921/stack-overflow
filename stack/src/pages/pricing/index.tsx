import PlanBadge from "@/components/PlanBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import Mainlayout from "@/layout/Mainlayout";
import { useAuth } from "@/lib/AuthContext";
import axiosInstance from "@/lib/axiosinstance";
import { useI18n } from "@/lib/i18n";
import {
  Check,
  CreditCard,
  Download,
  ExternalLink,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useRouter } from "next/router";
import React, { useEffect, useState } from "react";
import { toast } from "react-toastify";

declare global {
  interface Window {
    Razorpay?: any;
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") return resolve(false);
    if (window.Razorpay) return resolve(true);
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export async function downloadInvoicePdf(invoiceNumber: string) {
  const res = await axiosInstance.get(`/subscription/invoice/${invoiceNumber}`, {
    responseType: "blob",
  });
  const blob = new Blob([res.data], { type: "application/pdf" });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${invoiceNumber}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

export default function PricingPage() {
  const router = useRouter();
  const { user, persistUser } = useAuth();
  const { t, formatDate } = useI18n();
  // Plan copy comes from the server in English; translate it by plan id.
  const planText = (plan: any, field: "description", fallback: string) => {
    const key = `plan.${plan.id}.${field}`;
    const v = t(key);
    return v === key ? fallback : v;
  };
  const featureText = (plan: any, i: number, fallback: string) => {
    const key = `plan.${plan.id}.f${i}`;
    const v = t(key);
    return v === key ? fallback : v;
  };
  const [plans, setPlans] = useState<any[]>([]);
  const [activePlanId, setActivePlanId] = useState<string>("free");
  const [loading, setLoading] = useState(true);
  const [selectedPlan, setSelectedPlan] = useState<any>(null);
  const [billingModalOpen, setBillingModalOpen] = useState(false);
  const [testCheckoutData, setTestCheckoutData] = useState<any>(null);
  const [processing, setProcessing] = useState(false);
  const [receiptModal, setReceiptModal] = useState<any>(null);

  const [billing, setBilling] = useState({
    fullName: "",
    email: "",
    phone: "",
    address: "",
    city: "",
    state: "",
    postalCode: "",
    country: "India",
    gstin: "",
  });

  useEffect(() => {
    const fetchPlansAndSub = async () => {
      try {
        const res = await axiosInstance.get("/subscription/plans");
        setPlans(res.data.plans || []);
        if (user) {
          const meRes = await axiosInstance.get("/subscription/me");
          setActivePlanId(meRes.data.effectivePlan?.id || "free");
          const b = meRes.data.billingDetails || {};
          setBilling({
            fullName: b.fullName || user.name || "",
            email: b.email || user.email || "",
            phone: b.phone || "",
            address: b.address || "",
            city: b.city || "",
            state: b.state || "",
            postalCode: b.postalCode || "",
            country: b.country || "India",
            gstin: b.gstin || "",
          });
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchPlansAndSub();
  }, [user?._id]);

  const handleSelectPlan = (plan: any) => {
    if (!user) {
      toast.info(t("pricing.loginToUpgrade"));
      router.push("/auth");
      return;
    }
    if (plan.id === "free" || plan.id === activePlanId) return;
    setSelectedPlan(plan);
    setBillingModalOpen(true);
  };

  const handleVerifyOnServer = async (payload: any) => {
    setProcessing(true);
    try {
      const verifyRes = await axiosInstance.post(
        "/subscription/verify-payment",
        payload
      );
      if (verifyRes.data?.user) {
        persistUser(verifyRes.data.user);
        setActivePlanId(verifyRes.data.effectivePlan?.id || payload.planId);
      }
      setTestCheckoutData(null);
      setBillingModalOpen(false);
      setReceiptModal(verifyRes.data);
      toast.success(verifyRes.data?.message || t("pricing.activated"));
    } catch (err: any) {
      toast.error(err.response?.data?.message || t("pricing.verifyFailed"));
    } finally {
      setProcessing(false);
    }
  };

  const handleStartCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlan) return;
    if (!billing.fullName.trim() || !billing.email.trim()) {
      toast.error(t("pricing.billingRequired"));
      return;
    }

    setProcessing(true);
    try {
      const orderRes = await axiosInstance.post("/subscription/create-order", {
        planId: selectedPlan.id,
        billingDetails: billing,
      });
      const order = orderRes.data;

      if (order.gateway === "razorpay") {
        const loaded = await loadRazorpayScript();
        if (!loaded || !window.Razorpay) {
          toast.error(t("pricing.sdkFailed"));
          setProcessing(false);
          return;
        }
        const rzp = new window.Razorpay({
          key: order.keyId,
          amount: order.amount,
          currency: order.currency,
          name: "Code-Quest Membership",
          description: `${order.plan.name} Plan (Monthly)`,
          order_id: order.orderId,
          prefill: order.prefill,
          theme: { color: "#f97316" },
          handler: async (response: any) => {
            await handleVerifyOnServer({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              planId: selectedPlan.id,
            });
          },
        });
        rzp.open();
        setProcessing(false);
      } else {
        setBillingModalOpen(false);
        setTestCheckoutData(order);
        setProcessing(false);
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || t("pricing.checkoutFailed"));
      setProcessing(false);
    }
  };

  return (
    <Mainlayout>
      <div className="max-w-6xl mx-auto">
        <div className="mb-8 text-center">
          <Badge className="bg-orange-100 text-orange-800 mb-3">
            <Sparkles className="w-3.5 h-3.5 mr-1" /> {t("pricing.badge")}
          </Badge>
          <h1 className="text-2xl lg:text-3xl font-bold text-gray-900">
            {t("pricing.title")}
          </h1>
          <p className="text-gray-600 mt-2 max-w-2xl mx-auto text-sm lg:text-base">
            {t("pricing.subtitle")}
          </p>
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-orange-500" />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
            {plans.map((plan) => {
              const isCurrent = activePlanId === plan.id;
              const isGold = plan.id === "gold";
              return (
                <Card
                  key={plan.id}
                  className={`flex flex-col justify-between ${
                    isGold
                      ? "border-2 border-yellow-400 shadow-md"
                      : isCurrent
                      ? "border-2 border-orange-500"
                      : "border border-gray-200"
                  }`}
                >
                  <CardHeader>
                    <div className="flex items-center justify-between mb-2">
                      <CardTitle className="text-lg font-bold">
                        {t(`plan.${plan.id}.name`)}
                      </CardTitle>
                      {plan.badge ? (
                        <PlanBadge plan={plan.badge} size="sm" />
                      ) : (
                        <Badge variant="secondary">{t("pricing.starter")}</Badge>
                      )}
                    </div>
                    <div className="flex items-baseline gap-1">
                      <span className="text-3xl font-bold text-gray-900">
                        ₹{plan.priceInr}
                      </span>
                      <span className="text-sm text-gray-500">{t("pricing.perMonthSuffix")}</span>
                    </div>
                    <CardDescription className="pt-1 text-xs">
                      {planText(plan, "description", plan.description)}
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="flex-1 flex flex-col justify-between gap-6">
                    <ul className="space-y-2.5 text-sm text-gray-700">
                      {plan.features.map((feat: string, i: number) => (
                        <li key={feat} className="flex items-start gap-2">
                          <Check className="w-4 h-4 text-green-600 shrink-0 mt-0.5" />
                          <span>{featureText(plan, i, feat)}</span>
                        </li>
                      ))}
                    </ul>

                    <Button
                      disabled={isCurrent || plan.id === "free"}
                      onClick={() => handleSelectPlan(plan)}
                      className={`w-full ${
                        isCurrent
                          ? "bg-gray-200 text-gray-700 hover:bg-gray-200"
                          : isGold
                          ? "bg-yellow-500 hover:bg-yellow-600 text-gray-900 font-semibold"
                          : "bg-orange-600 hover:bg-orange-700 text-white"
                      }`}
                    >
                      {isCurrent
                        ? t("pricing.current")
                        : plan.id === "free"
                        ? t("pricing.default")
                        : t("pricing.upgradeTo", { plan: t(`plan.${plan.id}.name`) })}
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {/* Billing Details Modal before Razorpay Checkout */}
        <Dialog open={billingModalOpen} onOpenChange={setBillingModalOpen}>
          <DialogContent className="max-w-lg bg-white text-gray-900">
            <DialogHeader>
              <DialogTitle>
                {t("pricing.billingTitle", {
                  plan: selectedPlan ? t(`plan.${selectedPlan.id}.name`) : "",
                  price: selectedPlan?.priceInr,
                })}
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={handleStartCheckout} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="fullName">{t("billing.fullName")} *</Label>
                  <Input
                    id="fullName"
                    required
                    value={billing.fullName}
                    onChange={(e) =>
                      setBilling({ ...billing, fullName: e.target.value })
                    }
                  />
                </div>
                <div>
                  <Label htmlFor="billingEmail">{t("billing.email")} *</Label>
                  <Input
                    id="billingEmail"
                    type="email"
                    required
                    value={billing.email}
                    onChange={(e) =>
                      setBilling({ ...billing, email: e.target.value })
                    }
                  />
                </div>
                <div>
                  <Label htmlFor="phone">{t("signup.phone")}</Label>
                  <Input
                    id="phone"
                    placeholder="+91 9876543210"
                    value={billing.phone}
                    onChange={(e) =>
                      setBilling({ ...billing, phone: e.target.value })
                    }
                  />
                </div>
                <div>
                  <Label htmlFor="gstin">GSTIN ({t("common.optional")})</Label>
                  <Input
                    id="gstin"
                    placeholder="22AAAAA0000A1Z5"
                    value={billing.gstin}
                    onChange={(e) =>
                      setBilling({ ...billing, gstin: e.target.value })
                    }
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="address">{t("billing.address")}</Label>
                <Input
                  id="address"
                  placeholder={t("billing.addressPlaceholder")}
                  value={billing.address}
                  onChange={(e) =>
                    setBilling({ ...billing, address: e.target.value })
                  }
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <Label htmlFor="city">{t("billing.city")}</Label>
                  <Input
                    id="city"
                    value={billing.city}
                    onChange={(e) =>
                      setBilling({ ...billing, city: e.target.value })
                    }
                  />
                </div>
                <div>
                  <Label htmlFor="state">{t("billing.state")}</Label>
                  <Input
                    id="state"
                    value={billing.state}
                    onChange={(e) =>
                      setBilling({ ...billing, state: e.target.value })
                    }
                  />
                </div>
                <div>
                  <Label htmlFor="postalCode">{t("billing.pin")}</Label>
                  <Input
                    id="postalCode"
                    value={billing.postalCode}
                    onChange={(e) =>
                      setBilling({ ...billing, postalCode: e.target.value })
                    }
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setBillingModalOpen(false)}
                >
                  {t("common.cancel")}
                </Button>
                <Button
                  type="submit"
                  disabled={processing}
                  className="bg-orange-600 hover:bg-orange-700 text-white"
                >
                  {processing
                    ? t("pricing.preparing")
                    : t("pricing.proceed", { price: selectedPlan?.priceInr })}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        {/* Razorpay Test Checkout Modal (used when live Razorpay keys are not set) */}
        <Dialog
          open={Boolean(testCheckoutData)}
          onOpenChange={(open) => !open && setTestCheckoutData(null)}
        >
          <DialogContent className="max-w-md bg-white text-gray-900">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-blue-600" />
                {t("pricing.testCheckout")}
              </DialogTitle>
            </DialogHeader>
            {testCheckoutData && (
              <div className="space-y-4">
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-blue-900 font-medium">
                      {t("pricing.monthlyPlan", { plan: t(`plan.${testCheckoutData.plan.id}.name`) })}
                    </span>
                    <span className="text-xl font-bold text-blue-900">
                      ₹{testCheckoutData.amountInr}
                    </span>
                  </div>
                  <p className="text-xs text-blue-700 mt-1">
                    {t("pricing.orderId")}: {testCheckoutData.orderId}
                  </p>
                </div>

                <div className="text-xs text-gray-600 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-green-600" />
                  <span>{t("pricing.testMode")}</span>
                </div>

                <div className="flex justify-end gap-2">
                  <Button
                    variant="outline"
                    onClick={() => setTestCheckoutData(null)}
                  >
                    {t("common.cancel")}
                  </Button>
                  <Button
                    disabled={processing}
                    className="bg-blue-600 hover:bg-blue-700 text-white"
                    onClick={() =>
                      handleVerifyOnServer({
                        razorpay_order_id: testCheckoutData.orderId,
                        testCheckoutToken: testCheckoutData.testCheckoutToken,
                        planId: testCheckoutData.plan.id,
                      })
                    }
                  >
                    {processing
                      ? t("pricing.activating")
                      : t("pricing.simulate", { price: testCheckoutData.amountInr })}
                  </Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>

        {/* Payment Success & Invoice Receipt Modal */}
        <Dialog
          open={Boolean(receiptModal)}
          onOpenChange={(open) => !open && setReceiptModal(null)}
        >
          <DialogContent className="max-w-md bg-white text-gray-900">
            <DialogHeader>
              <DialogTitle className="text-green-700">
                {t("pricing.activatedTitle")}
              </DialogTitle>
            </DialogHeader>
            {receiptModal && (
              <div className="space-y-4 text-sm">
                <p className="text-gray-700">{receiptModal.message}</p>
                <div className="bg-gray-50 border rounded-lg p-3 space-y-1.5">
                  <p>
                    <strong>{t("pricing.invoiceNo")}:</strong>{" "}
                    {receiptModal.payment?.invoiceNumber}
                  </p>
                  <p>
                    <strong>{t("pricing.plan")}:</strong>{" "}
                    {t("billing.planLine", {
                      plan: receiptModal.payment?.planName,
                      amount: receiptModal.payment?.amount,
                    })}
                  </p>
                  <p>
                    <strong>{t("pricing.renewalDate")}:</strong>{" "}
                    {receiptModal.subscription?.renewalDate
                      ? formatDate(receiptModal.subscription.renewalDate)
                      : "-"}
                  </p>
                  <p>
                    <strong>{t("pricing.confirmationEmail")}:</strong>{" "}
                    {receiptModal.payment?.emailStatus}
                  </p>
                  {receiptModal.payment?.emailPreviewUrl && (
                    <a
                      href={receiptModal.payment.emailPreviewUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                    >
                      {t("billing.emailPreview")} <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 justify-end">
                  <Button
                    variant="outline"
                    onClick={() =>
                      downloadInvoicePdf(receiptModal.payment.invoiceNumber)
                    }
                    className="flex items-center gap-1.5"
                  >
                    <Download className="w-4 h-4" /> {t("billing.invoicePdf")}
                  </Button>
                  <Button
                    className="bg-orange-600 hover:bg-orange-700 text-white"
                    onClick={() => {
                      setReceiptModal(null);
                      router.push(`/users/${user?._id}`);
                    }}
                  >
                    {t("pricing.goToProfile")}
                  </Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </Mainlayout>
  );
}
