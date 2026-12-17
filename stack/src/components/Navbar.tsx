import LanguageSwitcher from "@/components/LanguageSwitcher";
import NotificationBell from "@/components/NotificationBell";
import PlanBadge from "@/components/PlanBadge";
import { useAuth } from "@/lib/AuthContext";
import { useI18n } from "@/lib/i18n";
import { Crown, Menu, Search, Trophy } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useEffect, useState } from "react";

const Navbar = ({ handleslidein }: any) => {
  const { user, Logout } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  const [hasMounted, setHasMounted] = useState(false);
  const [searchText, setSearchText] = useState("");

  useEffect(() => {
    setHasMounted(true);
  }, []);

  useEffect(() => {
    if (typeof router.query.q === "string") {
      setSearchText(router.query.q);
    }
  }, [router.query.q]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchText.trim();
    router.push(trimmed ? `/?q=${encodeURIComponent(trimmed)}` : "/");
  };

  const handlelogout = async () => {
    await Logout();
    router.push("/");
  };

  const userPlan = user?.effectivePlanId || user?.subscription?.plan || "free";

  return (
    <div className="top-0 z-50 w-full min-h-[53px] bg-white border-t-[3px] border-[#ef8236] shadow-[0_1px_5px_#00000033] flex items-center justify-center">
      <div className="w-[90%] max-w-[1440px] flex items-center justify-between mx-auto py-1 gap-2">
        <button
          aria-label={t("nav.toggleSidebar")}
          className="sm:block md:hidden p-2 rounded hover:bg-gray-100 transition"
          onClick={handleslidein}
        >
          <Menu className="w-5 h-5 text-gray-800" />
        </button>
        <div className="flex items-center gap-2 flex-grow min-w-0">
          <Link href="/" className="px-3 py-1 shrink-0">
            <img src="/logo.png" alt="Logo" className="h-6 w-auto" />
          </Link>

          <div className="hidden sm:flex gap-1 shrink-0">
            <Link
              href="/"
              className="text-sm text-[#454545] font-medium px-3 py-2 rounded hover:bg-gray-200 transition"
            >
              {t("nav.questions")}
            </Link>
            <Link
              href="/feed"
              className="text-sm text-[#454545] font-medium px-3 py-2 rounded hover:bg-gray-200 transition"
            >
              {t("nav.feed")}
            </Link>
            <Link
              href="/pricing"
              className="text-sm text-[#454545] font-medium px-3 py-2 rounded hover:bg-gray-200 transition flex items-center gap-1"
            >
              <Crown className="w-3.5 h-3.5 text-orange-500" />
              {t("nav.pricing")}
            </Link>
          </div>
          <form
            onSubmit={handleSearch}
            className="hidden lg:block flex-grow relative px-3"
          >
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder={t("nav.searchPlaceholder")}
              className="w-full max-w-[600px] pl-9 pr-3 py-2 text-sm border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-orange-300"
            />
            <Search className="absolute left-5 top-2.5 h-4 w-4 text-gray-600" />
          </form>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <LanguageSwitcher />
          {!hasMounted ? null : !user ? (
            <Link
              href="/auth"
              className="text-sm font-medium text-[#454545] bg-[#e7f8fe] hover:bg-[#d3e4eb] border border-blue-500 px-4 py-1.5 rounded transition"
            >
              {t("nav.login")}
            </Link>
          ) : (
            <>
              <NotificationBell />
              <PlanBadge plan={userPlan} size="sm" />
              <Link
                href={`/users/${user._id}`}
                title={t("nav.reputationTitle")}
                className="hidden sm:flex items-center gap-1 text-xs font-semibold text-gray-700"
              >
                <Trophy className="w-3.5 h-3.5 text-amber-600" />
                {user.reputation ?? 0}
              </Link>
              <Link
                href={`/users/${user._id}`}
                title={t("nav.profileTitle")}
                className="flex items-center justify-center bg-orange-600 text-white text-sm font-semibold w-9 h-9 rounded-full"
              >
                {user.name?.charAt(0).toUpperCase()}
              </Link>

              <button
                onClick={handlelogout}
                className="text-sm font-medium text-[#454545] bg-[#e7f8fe] hover:bg-[#d3e4eb] border border-blue-500 px-4 py-1.5 rounded transition"
              >
                {t("nav.logout")}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default Navbar;
