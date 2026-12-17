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
      toast.info("Please log in to upgrade your membership");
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
      toast.success(verifyRes.data?.message || "Subscription activated!");
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Payment verification failed");
    } finally {
      setProcessing(false);
    }
  };

  const handleStartCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlan) return;
    if (!billing.fullName.trim() || !billing.email.trim()) {
      toast.error("Billing name and email are required");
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
          toast.error("Failed to load Razorpay Checkout SDK");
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
      toast.error(err.response?.data?.message || "Could not start checkout");
      setProcessing(false);
    }
  };

  return (
    <Mainlayout>
      <div className="max-w-6xl mx-auto">
        <div className="mb-8 text-center">
          <Badge className="bg-orange-100 text-orange-800 mb-3">
            <Sparkles className="w-3.5 h-3.5 mr-1" /> Premium Membership
          </Badge>
          <h1 className="text-2xl lg:text-3xl font-bold text-gray-900">
            Upgrade Your Code-Quest Plan
          </h1>
          <p className="text-gray-600 mt-2 max-w-2xl mx-auto text-sm lg:text-base">
            Unlock higher daily question limits, advanced search filters,
            unlimited bookmarks, priority support, and Gold VIP community access.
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
                        {plan.name}
                      </CardTitle>
                      {plan.badge ? (
                        <PlanBadge plan={plan.badge} size="sm" />
                      ) : (
                        <Badge variant="secondary">Starter</Badge>
                      )}
                    </div>
                    <div className="flex items-baseline gap-1">
                      <span className="text-3xl font-bold text-gray-900">
                        ₹{plan.priceInr}
                      </span>
                      <span className="text-sm text-gray-500">/month</span>
                    </div>
                    <CardDescription className="pt-1 text-xs">
                      {plan.description}
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="flex-1 flex flex-col justify-between gap-6">
                    <ul className="space-y-2.5 text-sm text-gray-700">
                      {plan.features.map((feat: string) => (
                        <li key={feat} className="flex items-start gap-2">
                          <Check className="w-4 h-4 text-green-600 shrink-0 mt-0.5" />
                          <span>{feat}</span>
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
                        ? "Current Plan"
                        : plan.id === "free"
                        ? "Default Plan"
                        : `Upgrade to ${plan.name}`}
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
                Billing Details — {selectedPlan?.name} Plan (₹
                {selectedPlan?.priceInr}/month)
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={handleStartCheckout} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="fullName">Full Name *</Label>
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
                  <Label htmlFor="billingEmail">Billing Email *</Label>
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
                  <Label htmlFor="phone">Phone</Label>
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
                  <Label htmlFor="gstin">GSTIN (Optional)</Label>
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
                <Label htmlFor="address">Address</Label>
                <Input
                  id="address"
                  placeholder="Street, Apartment / Suite"
                  value={billing.address}
                  onChange={(e) =>
                    setBilling({ ...billing, address: e.target.value })
                  }
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <Label htmlFor="city">City</Label>
                  <Input
                    id="city"
                    value={billing.city}
                    onChange={(e) =>
                      setBilling({ ...billing, city: e.target.value })
                    }
                  />
                </div>
                <div>
                  <Label htmlFor="state">State</Label>
                  <Input
                    id="state"
                    value={billing.state}
                    onChange={(e) =>
                      setBilling({ ...billing, state: e.target.value })
                    }
                  />
                </div>
                <div>
                  <Label htmlFor="postalCode">PIN Code</Label>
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
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={processing}
                  className="bg-orange-600 hover:bg-orange-700 text-white"
                >
                  {processing
                    ? "Preparing Order..."
                    : `Proceed to Pay ₹${selectedPlan?.priceInr}`}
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
                Razorpay Test Checkout
              </DialogTitle>
            </DialogHeader>
            {testCheckoutData && (
              <div className="space-y-4">
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-blue-900 font-medium">
                      {testCheckoutData.plan.name} Plan (Monthly)
                    </span>
                    <span className="text-xl font-bold text-blue-900">
                      ₹{testCheckoutData.amountInr}
                    </span>
                  </div>
                  <p className="text-xs text-blue-700 mt-1">
                    Order ID: {testCheckoutData.orderId}
                  </p>
                </div>

                <div className="text-xs text-gray-600 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-green-600" />
                  <span>
                    Test Mode Checkout (add <code>RAZORPAY_KEY_ID</code> &{" "}
                    <code>RAZORPAY_KEY_SECRET</code> in <code>server/.env</code>{" "}
                    for live Razorpay)
                  </span>
                </div>

                <div className="flex justify-end gap-2">
                  <Button
                    variant="outline"
                    onClick={() => setTestCheckoutData(null)}
                  >
                    Cancel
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
                      ? "Activating..."
                      : `Simulate Successful Payment ₹${testCheckoutData.amountInr}`}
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
                Membership Activated!
              </DialogTitle>
            </DialogHeader>
            {receiptModal && (
              <div className="space-y-4 text-sm">
                <p className="text-gray-700">{receiptModal.message}</p>
                <div className="bg-gray-50 border rounded-lg p-3 space-y-1.5">
                  <p>
                    <strong>Invoice #:</strong>{" "}
                    {receiptModal.payment?.invoiceNumber}
                  </p>
                  <p>
                    <strong>Plan:</strong> {receiptModal.payment?.planName} (₹
                    {receiptModal.payment?.amount}/month)
                  </p>
                  <p>
                    <strong>Renewal Date:</strong>{" "}
                    {receiptModal.subscription?.renewalDate
                      ? new Date(
                          receiptModal.subscription.renewalDate
                        ).toLocaleDateString()
                      : "-"}
                  </p>
                  <p>
                    <strong>Confirmation Email:</strong>{" "}
                    {receiptModal.payment?.emailStatus}
                  </p>
                  {receiptModal.payment?.emailPreviewUrl && (
                    <a
                      href={receiptModal.payment.emailPreviewUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                    >
                      View Email Preview <ExternalLink className="w-3.5 h-3.5" />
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
                    <Download className="w-4 h-4" /> Download Invoice
                  </Button>
                  <Button
                    className="bg-orange-600 hover:bg-orange-700 text-white"
                    onClick={() => {
                      setReceiptModal(null);
                      router.push(`/users/${user?._id}`);
                    }}
                  >
                    Go to Profile Dashboard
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
