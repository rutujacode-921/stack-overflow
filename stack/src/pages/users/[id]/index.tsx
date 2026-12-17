import PlanBadge from "@/components/PlanBadge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import Mainlayout from "@/layout/Mainlayout";
import { useAuth } from "@/lib/AuthContext";
import axiosInstance from "@/lib/axiosinstance";
import { downloadInvoicePdf } from "@/pages/pricing";
import {
  Bookmark,
  Calendar,
  CreditCard,
  Crown,
  Download,
  Edit,
  ExternalLink,
  Headphones,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import React, { useEffect, useState } from "react";
import { toast } from "react-toastify";

const UserProfilePage = () => {
  const { user, persistUser } = useAuth();
  const router = useRouter();
  const { id } = router.query;
  const [users, setusers] = useState<any>(null);
  const [loading, setloading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({
    name: "",
    about: "",
    tags: [] as string[],
  });
  const [newTag, setNewTag] = useState("");

  // Subscription Dashboard state
  const [subData, setSubData] = useState<any>(null);
  const [billingForm, setBillingForm] = useState({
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
  const [savingBilling, setSavingBilling] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  // Bookmarks & Priority Support state
  const [bookmarks, setBookmarks] = useState<any[]>([]);
  const [tickets, setTickets] = useState<any[]>([]);
  const [supportForm, setSupportForm] = useState({ subject: "", message: "" });
  const [submittingTicket, setSubmittingTicket] = useState(false);

  const isOwnProfile = Boolean(user?._id && id && String(id) === String(user._id));

  const loadDashboard = async () => {
    try {
      const [subRes, bmRes, supRes] = await Promise.all([
        axiosInstance.get("/subscription/me"),
        axiosInstance.get("/features/bookmarks"),
        axiosInstance.get("/features/support"),
      ]);
      setSubData(subRes.data);
      const b = subRes.data?.billingDetails || {};
      setBillingForm({
        fullName: b.fullName || "",
        email: b.email || "",
        phone: b.phone || "",
        address: b.address || "",
        city: b.city || "",
        state: b.state || "",
        postalCode: b.postalCode || "",
        country: b.country || "India",
        gstin: b.gstin || "",
      });
      setBookmarks(bmRes.data?.bookmarks || []);
      setTickets(supRes.data?.tickets || []);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    if (!id) return;
    const fetchuser = async () => {
      setloading(true);
      try {
        const res = await axiosInstance.get("/user/getalluser");
        const matcheduser = res.data.data.find((u: any) => u._id === id);
        setusers(matcheduser);
        if (matcheduser) {
          setEditForm({
            name: matcheduser.name || "",
            about: matcheduser.about || "",
            tags: matcheduser.tags || [],
          });
        }
        if (user?._id && String(id) === String(user._id)) {
          await loadDashboard();
        }
      } catch (error) {
        console.log(error);
      } finally {
        setloading(false);
      }
    };
    fetchuser();
  }, [id, user?._id]);

  if (loading) {
    return (
      <Mainlayout>
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-blue-500"></div>
      </Mainlayout>
    );
  }
  if (!users) {
    return (
      <Mainlayout>
        <div className="text-center text-gray-500 mt-4">No user found.</div>
      </Mainlayout>
    );
  }

  const handleSaveProfile = async () => {
    try {
      const res = await axiosInstance.patch(`/user/update/${user?._id}`, {
        editForm,
      });
      if (res.data.data) {
        setusers(res.data.data);
        persistUser(res.data.data);
        setIsEditing(false);
        toast.success("Profile updated successfully!");
      }
    } catch (error) {
      console.log(error);
      toast.error("Something went wrong");
    }
  };

  const handleAddTag = () => {
    const trimmedTag = newTag.trim();
    if (trimmedTag && !editForm.tags.includes(trimmedTag)) {
      setEditForm({ ...editForm, tags: [...editForm.tags, trimmedTag] });
      setNewTag("");
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    setEditForm({
      ...editForm,
      tags: editForm.tags.filter((tag: any) => tag !== tagToRemove),
    });
  };

  const handleSaveBilling = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBilling(true);
    try {
      const res = await axiosInstance.patch("/subscription/billing", {
        billingDetails: billingForm,
      });
      if (res.data?.user) {
        persistUser(res.data.user);
      }
      toast.success("Billing details updated");
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to save billing details");
    } finally {
      setSavingBilling(false);
    }
  };

  const handleCancelSubscription = async () => {
    if (!window.confirm("Cancel your active membership and revert to Free plan?")) {
      return;
    }
    setCancelling(true);
    try {
      const res = await axiosInstance.post("/subscription/cancel");
      if (res.data?.user) {
        persistUser(res.data.user);
        setusers(res.data.user);
      }
      toast.info(res.data?.message || "Subscription cancelled");
      await loadDashboard();
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to cancel subscription");
    } finally {
      setCancelling(false);
    }
  };

  const handleSupportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supportForm.subject.trim() || !supportForm.message.trim()) return;
    setSubmittingTicket(true);
    try {
      const res = await axiosInstance.post("/features/support", supportForm);
      setTickets((prev) => [res.data.ticket, ...prev]);
      setSupportForm({ subject: "", message: "" });
      toast.success("Priority support ticket created");
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to submit ticket");
    } finally {
      setSubmittingTicket(false);
    }
  };

  const profilePlan =
    (isOwnProfile ? subData?.effectivePlan?.id : users.effectivePlanId) ||
    users.subscription?.plan ||
    "free";
  const activePlanObj = subData?.effectivePlan;
  const subscriptionStatus =
    subData?.subscription?.status || users.subscription?.status || "free";

  return (
    <Mainlayout>
      <div className="max-w-6xl space-y-6">
        {/* User Header */}
        <div className="flex flex-col lg:flex-row items-start lg:items-center gap-6">
          <Avatar className="w-24 h-24 lg:w-32 lg:h-32">
            <AvatarFallback className="text-2xl lg:text-3xl">
              {users.name
                .split(" ")
                .map((n: any) => n[0])
                .join("")}
            </AvatarFallback>
          </Avatar>

          <div className="flex-1 min-w-0">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl lg:text-3xl font-bold text-gray-800">
                  {users.name}
                </h1>
                <PlanBadge plan={profilePlan} size="md" />
                {profilePlan === "gold" && (
                  <Badge className="bg-yellow-500 text-gray-900">
                    <Crown className="w-3 h-3 mr-1" /> Featured Profile
                  </Badge>
                )}
                {profilePlan === "silver" && (
                  <Badge className="bg-slate-600 text-white">
                    <Sparkles className="w-3 h-3 mr-1" /> Enhanced Profile
                  </Badge>
                )}
              </div>

              {isOwnProfile && (
                <Dialog open={isEditing} onOpenChange={setIsEditing}>
                  <DialogTrigger asChild>
                    <Button
                      variant="outline"
                      className="flex items-center gap-2 bg-transparent"
                    >
                      <Edit className="w-4 h-4" />
                      Edit Profile
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto bg-white text-gray-900">
                    <DialogHeader>
                      <DialogTitle>Edit Profile</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-6 py-4">
                      <div className="space-y-4">
                        <h3 className="text-lg font-semibold">Basic Information</h3>
                        <div>
                          <Label htmlFor="name">Display Name</Label>
                          <Input
                            id="name"
                            value={editForm.name}
                            onChange={(e) =>
                              setEditForm({ ...editForm, name: e.target.value })
                            }
                            placeholder="Your display name"
                          />
                        </div>
                      </div>
                      <div className="space-y-4">
                        <h3 className="text-lg font-semibold">About</h3>
                        <div>
                          <Label htmlFor="about">About Me</Label>
                          <Textarea
                            id="about"
                            value={editForm.about}
                            onChange={(e) =>
                              setEditForm({ ...editForm, about: e.target.value })
                            }
                            placeholder="Tell us about yourself..."
                            className="min-h-32"
                          />
                        </div>
                      </div>

                      <div className="space-y-4">
                        <h3 className="text-lg font-semibold">
                          Skills & Technologies
                        </h3>
                        <div className="space-y-3">
                          <div className="flex gap-2">
                            <Input
                              value={newTag}
                              onChange={(e) => setNewTag(e.target.value)}
                              placeholder="Add a skill or technology"
                              onKeyPress={(e) =>
                                e.key === "Enter" && handleAddTag()
                              }
                            />
                            <Button
                              type="button"
                              onClick={handleAddTag}
                              variant="outline"
                              size="sm"
                              className="bg-orange-600 text-white"
                            >
                              <Plus className="w-4 h-4" />
                            </Button>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            {editForm.tags.map((tag: any) => (
                              <Badge
                                key={tag}
                                variant="secondary"
                                className="bg-orange-100 text-orange-800 flex items-center gap-1"
                              >
                                {tag}
                                <button
                                  type="button"
                                  onClick={() => handleRemoveTag(tag)}
                                  className="ml-1 hover:text-red-600"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </Badge>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="flex justify-end gap-3 pt-4 border-t">
                        <Button
                          variant="outline"
                          onClick={() => setIsEditing(false)}
                        >
                          Cancel
                        </Button>
                        <Button
                          onClick={handleSaveProfile}
                          className="bg-blue-600 hover:bg-blue-700"
                        >
                          Save Changes
                        </Button>
                      </div>
                    </div>
                  </DialogContent>
                </Dialog>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-sm text-gray-600">
              <div className="flex items-center">
                <Calendar className="w-4 h-4 mr-1" />
                Member since{" "}
                {new Date(users.joinDate).toISOString().split("T")[0]}
              </div>
              {profilePlan !== "free" && (
                <span className="text-xs px-2 py-0.5 rounded bg-green-50 text-green-700 border border-green-200">
                  {profilePlan.toUpperCase()} MEMBER
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Subscription & Billing Dashboard (Owner Only) */}
        {isOwnProfile && subData && (
          <div className="space-y-6">
            <Card className="border-orange-200">
              <CardHeader className="flex flex-row items-center justify-between flex-wrap gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <CreditCard className="w-5 h-5 text-orange-600" />
                    Subscription & Membership Dashboard
                  </CardTitle>
                </div>
                <div className="flex gap-2">
                  <Link href="/pricing">
                    <Button className="bg-orange-600 hover:bg-orange-700 text-white">
                      {profilePlan === "free" ? "Upgrade Plan" : "Change Plan"}
                    </Button>
                  </Link>
                  {subscriptionStatus === "active" && profilePlan !== "free" && (
                    <Button
                      variant="outline"
                      disabled={cancelling}
                      onClick={handleCancelSubscription}
                      className="text-red-600 border-red-300 hover:bg-red-50"
                    >
                      {cancelling ? "Cancelling..." : "Cancel Subscription"}
                    </Button>
                  )}
                </div>
              </CardHeader>

              <CardContent className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="p-3.5 rounded-lg bg-gray-50 border">
                    <p className="text-xs text-gray-500">Active Plan</p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-lg font-bold">
                        {activePlanObj?.name || "Free"}
                      </span>
                      <PlanBadge plan={profilePlan} size="sm" />
                    </div>
                    <p className="text-xs text-gray-600 mt-1">
                      ₹{activePlanObj?.priceInr ?? 0}/month
                    </p>
                  </div>

                  <div className="p-3.5 rounded-lg bg-gray-50 border">
                    <p className="text-xs text-gray-500">Subscription Status</p>
                    <p className="text-lg font-bold capitalize mt-1">
                      <span
                        className={
                          subscriptionStatus === "active"
                            ? "text-green-600"
                            : subscriptionStatus === "cancelled"
                            ? "text-red-600"
                            : "text-gray-700"
                        }
                      >
                        {subscriptionStatus}
                      </span>
                    </p>
                    <p className="text-xs text-gray-600 mt-1">
                      Renewal:{" "}
                      {subData.subscription?.renewalDate
                        ? new Date(
                            subData.subscription.renewalDate
                          ).toLocaleDateString()
                        : "N/A"}
                    </p>
                  </div>

                  <div className="p-3.5 rounded-lg bg-gray-50 border">
                    <p className="text-xs text-gray-500">Questions Asked Today</p>
                    <p className="text-lg font-bold mt-1">
                      {subData.dailyUsage?.usedToday ?? 0} /{" "}
                      {subData.dailyUsage?.limit ?? "Unlimited"}
                    </p>
                    <p className="text-xs text-gray-600 mt-1">
                      Resets daily at midnight
                    </p>
                  </div>

                  <div className="p-3.5 rounded-lg bg-gray-50 border">
                    <p className="text-xs text-gray-500">Saved Bookmarks</p>
                    <p className="text-lg font-bold mt-1">
                      {subData.bookmarkUsage?.count ?? 0} /{" "}
                      {subData.bookmarkUsage?.limit ?? "Unlimited"}
                    </p>
                    <p className="text-xs text-gray-600 mt-1">
                      {activePlanObj?.advancedSearch
                        ? "Advanced search enabled"
                        : "Basic search only"}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Billing Details & Payment History */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Billing Details</CardTitle>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleSaveBilling} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <Label>Full Name</Label>
                        <Input
                          value={billingForm.fullName}
                          onChange={(e) =>
                            setBillingForm({
                              ...billingForm,
                              fullName: e.target.value,
                            })
                          }
                        />
                      </div>
                      <div>
                        <Label>Billing Email</Label>
                        <Input
                          type="email"
                          value={billingForm.email}
                          onChange={(e) =>
                            setBillingForm({
                              ...billingForm,
                              email: e.target.value,
                            })
                          }
                        />
                      </div>
                      <div>
                        <Label>Phone</Label>
                        <Input
                          value={billingForm.phone}
                          onChange={(e) =>
                            setBillingForm({
                              ...billingForm,
                              phone: e.target.value,
                            })
                          }
                        />
                      </div>
                      <div>
                        <Label>GSTIN</Label>
                        <Input
                          value={billingForm.gstin}
                          onChange={(e) =>
                            setBillingForm({
                              ...billingForm,
                              gstin: e.target.value,
                            })
                          }
                        />
                      </div>
                    </div>
                    <div>
                      <Label>Address</Label>
                      <Input
                        value={billingForm.address}
                        onChange={(e) =>
                          setBillingForm({
                            ...billingForm,
                            address: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <Label>City</Label>
                        <Input
                          value={billingForm.city}
                          onChange={(e) =>
                            setBillingForm({
                              ...billingForm,
                              city: e.target.value,
                            })
                          }
                        />
                      </div>
                      <div>
                        <Label>State</Label>
                        <Input
                          value={billingForm.state}
                          onChange={(e) =>
                            setBillingForm({
                              ...billingForm,
                              state: e.target.value,
                            })
                          }
                        />
                      </div>
                      <div>
                        <Label>PIN Code</Label>
                        <Input
                          value={billingForm.postalCode}
                          onChange={(e) =>
                            setBillingForm({
                              ...billingForm,
                              postalCode: e.target.value,
                            })
                          }
                        />
                      </div>
                    </div>
                    <Button
                      type="submit"
                      disabled={savingBilling}
                      className="bg-blue-600 hover:bg-blue-700 text-white"
                    >
                      {savingBilling ? "Saving..." : "Save Billing Details"}
                    </Button>
                  </form>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Payment History & Invoices
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {!subData.payments || subData.payments.length === 0 ? (
                    <p className="text-sm text-gray-500">
                      No payments yet.{" "}
                      <Link
                        href="/pricing"
                        className="text-orange-600 hover:underline"
                      >
                        Explore plans
                      </Link>
                    </p>
                  ) : (
                    <div className="space-y-3 max-h-80 overflow-y-auto">
                      {subData.payments.map((p: any) => (
                        <div
                          key={p._id}
                          className="p-3 border rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                        >
                          <div>
                            <div className="font-semibold text-gray-900">
                              {p.planName} Plan — ₹{p.amount}
                            </div>
                            <div className="text-xs text-gray-500">
                              {p.invoiceNumber} •{" "}
                              {new Date(p.paidAt).toLocaleDateString()} •{" "}
                              {p.paymentId}
                            </div>
                            {p.emailPreviewUrl && (
                              <a
                                href={p.emailPreviewUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-xs text-blue-600 hover:underline inline-flex items-center gap-1 mt-1"
                              >
                                Email receipt preview{" "}
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => downloadInvoicePdf(p.invoiceNumber)}
                            className="shrink-0 flex items-center gap-1"
                          >
                            <Download className="w-3.5 h-3.5" /> Invoice PDF
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Bookmarks & Priority Support */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Bookmark className="w-4 h-4 text-yellow-600" />
                    Saved Bookmarks ({bookmarks.length})
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {bookmarks.length === 0 ? (
                    <p className="text-sm text-gray-500">
                      No bookmarked questions yet.
                    </p>
                  ) : (
                    <ul className="space-y-2 text-sm">
                      {bookmarks.map((q: any) => (
                        <li key={q._id} className="border-b pb-2 last:border-b-0">
                          <Link
                            href={`/questions/${q._id}`}
                            className="text-blue-600 hover:underline font-medium"
                          >
                            {q.questiontitle}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Headphones className="w-4 h-4 text-purple-600" />
                    Priority Customer Support
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {!activePlanObj?.prioritySupport ? (
                    <div className="text-sm text-gray-600 space-y-2">
                      <p>
                        Priority support is available on{" "}
                        <strong>Silver (₹299/mo)</strong> and{" "}
                        <strong>Gold (₹999/mo)</strong> plans.
                      </p>
                      <Link href="/pricing">
                        <Button size="sm" variant="outline">
                          Unlock Priority Support
                        </Button>
                      </Link>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <form onSubmit={handleSupportSubmit} className="space-y-2">
                        <Input
                          placeholder="Subject"
                          value={supportForm.subject}
                          onChange={(e) =>
                            setSupportForm({
                              ...supportForm,
                              subject: e.target.value,
                            })
                          }
                        />
                        <Textarea
                          placeholder="Describe how our priority support team can help..."
                          value={supportForm.message}
                          onChange={(e) =>
                            setSupportForm({
                              ...supportForm,
                              message: e.target.value,
                            })
                          }
                        />
                        <Button
                          type="submit"
                          size="sm"
                          disabled={submittingTicket}
                          className="bg-purple-600 hover:bg-purple-700 text-white"
                        >
                          {submittingTicket
                            ? "Sending..."
                            : "Submit Priority Ticket"}
                        </Button>
                      </form>
                      {tickets.length > 0 && (
                        <div className="space-y-2 pt-2 border-t max-h-40 overflow-y-auto">
                          {tickets.map((t) => (
                            <div
                              key={t._id}
                              className="text-xs p-2 rounded bg-gray-50 border flex justify-between"
                            >
                              <span className="font-medium">{t.subject}</span>
                              <Badge variant="secondary">{t.priority.toUpperCase()}</Badge>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        )}

        {/* About & Top Tags */}
        <div className="grid grid-cols-1 gap-6">
          <Card>
            <CardHeader>
              <CardTitle>About</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-gray-700 leading-relaxed whitespace-pre-line">
                {users.about || "No bio added yet."}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Top Tags</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                {(users.tags || []).map((tag: string) => (
                  <Badge
                    key={tag}
                    variant="secondary"
                    className="bg-blue-100 text-blue-800"
                  >
                    {tag}
                  </Badge>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </Mainlayout>
  );
};

export default UserProfilePage;
