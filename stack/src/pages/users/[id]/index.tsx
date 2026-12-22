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
import ReputationPanel from "@/components/profile/ReputationPanel";
import SessionsPanel from "@/components/profile/SessionsPanel";
import TransferPanel from "@/components/profile/TransferPanel";
import ProfilePosts from "@/components/profile/ProfilePosts";
import { useI18n } from "@/lib/i18n";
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
  Trophy,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import React, { useEffect, useState } from "react";
import { toast } from "react-toastify";

const UserProfilePage = () => {
  const { user, persistUser } = useAuth();
  const { t, formatDate, errorText, serverText } = useI18n();
  const [repRefresh, setRepRefresh] = useState(0);
  const [followBusy, setFollowBusy] = useState(false);
  const router = useRouter();
  const { id } = router.query;
  const [users, setusers] = useState<any>(null);
  const [loading, setloading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({
    name: "",
    about: "",
    phone: "",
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
        const res = await axiosInstance.get(`/user/profile/${id}`);
        const matcheduser = res.data.data;
        setusers(matcheduser);
        if (matcheduser) {
          setEditForm({
            name: matcheduser.name || "",
            about: matcheduser.about || "",
            phone: matcheduser.phone || "",
            tags: matcheduser.tags || [],
          });
        }
        if (router.query.edit === "1" && user?._id && String(id) === String(user._id)) {
          setIsEditing(true);
        }
        if (user?._id && String(id) === String(user._id)) {
          await loadDashboard();
        }
      } catch (error) {
        setusers(null);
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
        <div className="text-center text-gray-500 mt-4">{t("profile.notFound")}</div>
      </Mainlayout>
    );
  }

  const handleSaveProfile = async () => {
    try {
      const res = await axiosInstance.patch(`/user/update/${user?._id}`, {
        editForm,
      });
      if (res.data.data) {
        setusers((prev: any) => ({ ...prev, ...res.data.data }));
        persistUser(res.data.data);
        setIsEditing(false);
        toast.success(t("profile.updated"));
        if (res.data.profileBonusAwarded) {
          toast.success(t("profile.bonusAwarded"));
          setRepRefresh((n) => n + 1);
        }
      }
    } catch (error: any) {
      toast.error(errorText(error, "common.error"));
    }
  };

  const toggleFollow = async () => {
    if (!user) {
      router.push("/auth");
      return;
    }
    setFollowBusy(true);
    try {
      const res = await axiosInstance.post(`/feed/follow/${users._id}`);
      setusers((prev: any) => ({
        ...prev,
        isFollowing: res.data.following,
        followersCount: res.data.followersCount,
      }));
    } catch (err: any) {
      toast.error(errorText(err, "common.error"));
    } finally {
      setFollowBusy(false);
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
      toast.success(t("billing.updated"));
    } catch (err: any) {
      toast.error(errorText(err, "billing.failed"));
    } finally {
      setSavingBilling(false);
    }
  };

  const handleCancelSubscription = async () => {
    if (!window.confirm(t("sub.confirmCancel"))) {
      return;
    }
    setCancelling(true);
    try {
      const res = await axiosInstance.post("/subscription/cancel");
      if (res.data?.user) {
        persistUser(res.data.user);
        setusers(res.data.user);
      }
      toast.info(serverText(res.data, "sub.cancelled"));
      await loadDashboard();
    } catch (err: any) {
      toast.error(errorText(err, "common.error"));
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
      toast.success(t("support.created"));
    } catch (err: any) {
      toast.error(errorText(err, "common.error"));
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
                    <Crown className="w-3 h-3 mr-1" /> {t("profile.featured")}
                  </Badge>
                )}
                {profilePlan === "silver" && (
                  <Badge className="bg-slate-600 text-white">
                    <Sparkles className="w-3 h-3 mr-1" /> {t("profile.enhanced")}
                  </Badge>
                )}
              </div>

              {!isOwnProfile && user && (
                <Button
                  onClick={toggleFollow}
                  disabled={followBusy}
                  variant={users.isFollowing ? "outline" : "default"}
                  className="flex items-center gap-2"
                >
                  {users.isFollowing ? <UserCheck className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
                  {users.isFollowing ? t("feed.following") : t("feed.follow")}
                </Button>
              )}
              {isOwnProfile && (
                <Dialog open={isEditing} onOpenChange={setIsEditing}>
                  <DialogTrigger asChild>
                    <Button
                      variant="outline"
                      className="flex items-center gap-2 bg-transparent"
                    >
                      <Edit className="w-4 h-4" />
                      {t("profile.edit")}
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto bg-white text-gray-900">
                    <DialogHeader>
                      <DialogTitle>{t("profile.edit")}</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-6 py-4">
                      {!users.profileBonusAwarded && (
                        <p className="text-sm rounded bg-amber-50 border border-amber-200 text-amber-900 px-3 py-2">
                          {t("profile.bonusHint")}
                        </p>
                      )}
                      <div className="space-y-4">
                        <h3 className="text-lg font-semibold">{t("profile.basicInfo")}</h3>
                        <div>
                          <Label htmlFor="name">{t("signup.displayName")}</Label>
                          <Input
                            id="name"
                            value={editForm.name}
                            onChange={(e) =>
                              setEditForm({ ...editForm, name: e.target.value })
                            }
                            placeholder={t("signup.displayNamePlaceholder")}
                          />
                        </div>
                        <div>
                          <Label htmlFor="phone">{t("profile.mobile")}</Label>
                          <Input
                            id="phone"
                            type="tel"
                            value={editForm.phone}
                            onChange={(e) =>
                              setEditForm({ ...editForm, phone: e.target.value })
                            }
                            placeholder="9876543210"
                          />
                          <p className="text-xs text-gray-500 mt-1">{t("profile.mobileHelp")}</p>
                        </div>
                      </div>
                      <div className="space-y-4">
                        <h3 className="text-lg font-semibold">{t("profile.about")}</h3>
                        <div>
                          <Label htmlFor="about">{t("profile.aboutMe")}</Label>
                          <Textarea
                            id="about"
                            value={editForm.about}
                            onChange={(e) =>
                              setEditForm({ ...editForm, about: e.target.value })
                            }
                            placeholder={t("profile.aboutPlaceholder")}
                            className="min-h-32"
                          />
                        </div>
                      </div>

                      <div className="space-y-4">
                        <h3 className="text-lg font-semibold">
                          {t("profile.skills")}
                        </h3>
                        <div className="space-y-3">
                          <div className="flex gap-2">
                            <Input
                              value={newTag}
                              onChange={(e) => setNewTag(e.target.value)}
                              placeholder={t("profile.addSkill")}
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
                          {t("common.cancel")}
                        </Button>
                        <Button
                          onClick={handleSaveProfile}
                          className="bg-blue-600 hover:bg-blue-700"
                        >
                          {t("profile.saveChanges")}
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
                {t("profile.memberSince", { date: formatDate(users.joinDate) })}
              </div>
              <a href="#reputation" className="flex items-center gap-1 font-semibold text-amber-700">
                <Trophy className="w-4 h-4" />
                {t("profile.reputationCount", { count: users.reputation ?? 0 })}
              </a>
              <span>
                <strong>{users.followersCount ?? 0}</strong> {t("profile.followers")} ·{" "}
                <strong>{users.followingCount ?? 0}</strong> {t("profile.following")}
              </span>
              {profilePlan !== "free" && (
                <span className="text-xs px-2 py-0.5 rounded bg-green-50 text-green-700 border border-green-200">
                  {t("profile.planMember", { plan: profilePlan.toUpperCase() })}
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
                    {t("sub.dashboard")}
                  </CardTitle>
                </div>
                <div className="flex gap-2">
                  <Link href="/pricing">
                    <Button className="bg-orange-600 hover:bg-orange-700 text-white">
                      {profilePlan === "free" ? t("sub.upgrade") : t("sub.change")}
                    </Button>
                  </Link>
                  {subscriptionStatus === "active" && profilePlan !== "free" && (
                    <Button
                      variant="outline"
                      disabled={cancelling}
                      onClick={handleCancelSubscription}
                      className="text-red-600 border-red-300 hover:bg-red-50"
                    >
                      {cancelling ? t("sub.cancelling") : t("sub.cancel")}
                    </Button>
                  )}
                </div>
              </CardHeader>

              <CardContent className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="p-3.5 rounded-lg bg-gray-50 border">
                    <p className="text-xs text-gray-500">{t("sub.activePlan")}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-lg font-bold">
                        {activePlanObj?.name || "Free"}
                      </span>
                      <PlanBadge plan={profilePlan} size="sm" />
                    </div>
                    <p className="text-xs text-gray-600 mt-1">
                      {t("sub.perMonth", { price: activePlanObj?.priceInr ?? 0 })}
                    </p>
                  </div>

                  <div className="p-3.5 rounded-lg bg-gray-50 border">
                    <p className="text-xs text-gray-500">{t("sub.status")}</p>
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
                        {t(`sub.statusValue.${subscriptionStatus}`)}
                      </span>
                    </p>
                    <p className="text-xs text-gray-600 mt-1">
                      {subscriptionStatus === "cancelled" ? t("sub.accessUntil") : t("sub.renewal")}:{" "}
                      {subData.subscription?.renewalDate
                        ? formatDate(subData.subscription.renewalDate)
                        : t("common.na")}
                    </p>
                  </div>

                  <div className="p-3.5 rounded-lg bg-gray-50 border">
                    <p className="text-xs text-gray-500">{t("sub.questionsToday")}</p>
                    <p className="text-lg font-bold mt-1">
                      {subData.dailyUsage?.usedToday ?? 0} /{" "}
                      {subData.dailyUsage?.limit ?? t("common.unlimited")}
                    </p>
                    <p className="text-xs text-gray-600 mt-1">
                      {t("sub.resets")}
                    </p>
                  </div>

                  <div className="p-3.5 rounded-lg bg-gray-50 border">
                    <p className="text-xs text-gray-500">{t("sub.savedBookmarks")}</p>
                    <p className="text-lg font-bold mt-1">
                      {subData.bookmarkUsage?.count ?? 0} /{" "}
                      {subData.bookmarkUsage?.limit ?? t("common.unlimited")}
                    </p>
                    <p className="text-xs text-gray-600 mt-1">
                      {activePlanObj?.advancedSearch
                        ? t("sub.advancedOn")
                        : t("sub.basicOnly")}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Billing Details & Payment History */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">{t("billing.title")}</CardTitle>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleSaveBilling} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <Label>{t("billing.fullName")}</Label>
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
                        <Label>{t("billing.email")}</Label>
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
                        <Label>{t("signup.phone")}</Label>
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
                      <Label>{t("billing.address")}</Label>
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
                        <Label>{t("billing.city")}</Label>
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
                        <Label>{t("billing.state")}</Label>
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
                        <Label>{t("billing.pin")}</Label>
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
                      {savingBilling ? t("common.saving") : t("billing.save")}
                    </Button>
                  </form>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    {t("billing.history")}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {!subData.payments || subData.payments.length === 0 ? (
                    <p className="text-sm text-gray-500">
                      {t("billing.noPayments")}{" "}
                      <Link
                        href="/pricing"
                        className="text-orange-600 hover:underline"
                      >
                        {t("billing.explore")}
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
                              {t("billing.planLine", { plan: p.planName, amount: p.amount })}
                            </div>
                            <div className="text-xs text-gray-500">
                              {p.invoiceNumber} •{" "}
                              {formatDate(p.paidAt)} •{" "}
                              {p.paymentId}
                            </div>
                            {p.emailPreviewUrl && (
                              <a
                                href={p.emailPreviewUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-xs text-blue-600 hover:underline inline-flex items-center gap-1 mt-1"
                              >
                                {t("billing.emailPreview")}{" "}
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
                            <Download className="w-3.5 h-3.5" /> {t("billing.invoicePdf")}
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
                    {t("sub.savedBookmarks")} ({bookmarks.length})
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {bookmarks.length === 0 ? (
                    <p className="text-sm text-gray-500">
                      {t("profile.noBookmarks")}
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
                    {t("support.title")}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {!activePlanObj?.prioritySupport ? (
                    <div className="text-sm text-gray-600 space-y-2">
                      <p>{t("support.availability")}</p>
                      <Link href="/pricing">
                        <Button size="sm" variant="outline">
                          {t("support.unlock")}
                        </Button>
                      </Link>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <form onSubmit={handleSupportSubmit} className="space-y-2">
                        <Input
                          placeholder={t("support.subject")}
                          value={supportForm.subject}
                          onChange={(e) =>
                            setSupportForm({
                              ...supportForm,
                              subject: e.target.value,
                            })
                          }
                        />
                        <Textarea
                          placeholder={t("support.messagePlaceholder")}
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
                            ? t("common.sending")
                            : t("support.submit")}
                        </Button>
                      </form>
                      {tickets.length > 0 && (
                        <div id="support" className="space-y-2 pt-2 border-t max-h-72 overflow-y-auto">
                          {tickets.map((ticket) => (
                            <div key={ticket._id} className="text-xs p-2 rounded bg-gray-50 border space-y-1">
                              <div className="flex justify-between gap-2">
                                <span className="font-medium">{ticket.subject}</span>
                                <span className="flex gap-1 shrink-0">
                                  <Badge variant="outline">{t(`support.status.${ticket.status}`)}</Badge>
                                  <Badge variant="secondary">{ticket.priority.toUpperCase()}</Badge>
                                </span>
                              </div>
                              {ticket.adminReply && (
                                <div className="rounded border border-indigo-200 bg-indigo-50 p-2 text-indigo-900">
                                  <p className="font-semibold">
                                    {t("support.staffReply")}
                                    {ticket.repliedAt && (
                                      <span className="font-normal text-indigo-700"> · {formatDate(ticket.repliedAt)}</span>
                                    )}
                                  </p>
                                  <p className="whitespace-pre-wrap break-words">{ticket.adminReply}</p>
                                </div>
                              )}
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

        {/* Reputation (public) */}
        <ReputationPanel userId={String(users._id)} refreshKey={repRefresh} />

        <ProfilePosts userId={String(users._id)} />

        {/* Security & transfers (owner only) */}
        {isOwnProfile && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <SessionsPanel />
            <TransferPanel onTransferred={() => setRepRefresh((n) => n + 1)} />
          </div>
        )}

        {/* About & Top Tags */}
        <div className="grid grid-cols-1 gap-6">
          <Card>
            <CardHeader>
              <CardTitle>{t("profile.about")}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-gray-700 leading-relaxed whitespace-pre-line">
                {users.about || t("profile.noBio")}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("profile.topTags")}</CardTitle>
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
