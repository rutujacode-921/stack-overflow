import { useAuth } from "@/lib/AuthContext";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  Bell,
  Bookmark,
  Crown,
  Home,
  MessageSquareIcon,
  Newspaper,
  ShieldAlert,
  Sparkles,
  Users,
} from "lucide-react";
import Link from "next/link";
import React from "react";
import { Badge } from "./ui/badge";

const itemClass =
  "flex items-center px-2 py-2 text-gray-700 hover:bg-gray-100 rounded text-sm";

const Sidebar = ({ isopen }: any) => {
  const { user } = useAuth();
  const { t } = useI18n();
  return (
    <div>
      <aside
        className={cn(
          "top-[53px] w-48 lg:w-64 min-h-screen bg-white shadow-sm border-r transition-transform duration-200 ease-in-out md:translate-x-0",
          isopen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <nav className="p-2 lg:p-4">
          <ul className="space-y-1">
            <li>
              <Link href="/" className={itemClass}>
                <Home className="w-4 h-4 mr-2 lg:mr-3" />
                {t("nav.home")}
              </Link>
            </li>
            <li>
              <Link href="/questions" className={itemClass}>
                <MessageSquareIcon className="w-4 h-4 mr-2 lg:mr-3" />
                {t("nav.questions")}
              </Link>
            </li>
            <li>
              <Link href="/feed" className={itemClass}>
                <Newspaper className="w-4 h-4 mr-2 lg:mr-3 text-blue-600" />
                {t("nav.feed")}
              </Link>
            </li>
            <li>
              <Link href="/users" className={itemClass}>
                <Users className="w-4 h-4 mr-2 lg:mr-3" />
                {t("nav.users")}
              </Link>
            </li>
            {user?._id && (
              <li>
                <Link href="/notifications" className={itemClass}>
                  <Bell className="w-4 h-4 mr-2 lg:mr-3" />
                  {t("nav.notifications")}
                </Link>
              </li>
            )}
            <li>
              <Link href="/pricing" className={itemClass}>
                <Sparkles className="w-4 h-4 mr-2 lg:mr-3 text-orange-500" />
                {t("nav.plans")}
                <Badge
                  variant="secondary"
                  className="ml-auto text-[10px] bg-orange-100 text-orange-800"
                >
                  PRO
                </Badge>
              </Link>
            </li>
            <li>
              <Link href="/community" className={itemClass}>
                <Crown className="w-4 h-4 mr-2 lg:mr-3 text-yellow-600" />
                {t("nav.goldLounge")}
                <Badge
                  variant="secondary"
                  className="ml-auto text-[10px] bg-yellow-100 text-yellow-800"
                >
                  VIP
                </Badge>
              </Link>
            </li>
            {user?._id && (
              <li>
                <Link href={`/users/${user._id}`} className={itemClass}>
                  <Bookmark className="w-4 h-4 mr-2 lg:mr-3" />
                  {t("nav.dashboard")}
                </Link>
              </li>
            )}
            {user?.isAdmin && (
              <li>
                <Link href="/admin" className={itemClass}>
                  <ShieldAlert className="w-4 h-4 mr-2 lg:mr-3 text-red-600" />
                  {t("nav.admin")}
                </Link>
              </li>
            )}
          </ul>
        </nav>
      </aside>
    </div>
  );
};

export default Sidebar;
