import { useAuth } from "@/lib/AuthContext";
import { cn } from "@/lib/utils";
import {
  Bookmark,
  Crown,
  Home,
  MessageSquareIcon,
  Sparkles,
  Users,
} from "lucide-react";
import Link from "next/link";
import React from "react";
import { Badge } from "./ui/badge";

const Sidebar = ({ isopen }: any) => {
  const { user } = useAuth();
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
              <Link
                href="/"
                className="flex items-center px-2 py-2 text-gray-700 hover:bg-gray-100 rounded text-sm"
              >
                <Home className="w-4 h-4 mr-2 lg:mr-3" />
                Home
              </Link>
            </li>
            <li>
              <Link
                href="/questions"
                className="flex items-center px-2 py-2 text-gray-700 hover:bg-gray-100 rounded text-sm"
              >
                <MessageSquareIcon className="w-4 h-4 mr-2 lg:mr-3" />
                Questions
              </Link>
            </li>
            <li>
              <Link
                href="/users"
                className="flex items-center px-2 py-2 text-gray-700 hover:bg-gray-100 rounded text-sm"
              >
                <Users className="w-4 h-4 mr-2 lg:mr-3" />
                Users
              </Link>
            </li>
            <li>
              <Link
                href="/pricing"
                className="flex items-center px-2 py-2 text-gray-700 hover:bg-gray-100 rounded text-sm"
              >
                <Sparkles className="w-4 h-4 mr-2 lg:mr-3 text-orange-500" />
                Plans & Pricing
                <Badge
                  variant="secondary"
                  className="ml-auto text-[10px] bg-orange-100 text-orange-800"
                >
                  PRO
                </Badge>
              </Link>
            </li>
            <li>
              <Link
                href="/community"
                className="flex items-center px-2 py-2 text-gray-700 hover:bg-gray-100 rounded text-sm"
              >
                <Crown className="w-4 h-4 mr-2 lg:mr-3 text-yellow-600" />
                Gold Lounge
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
                <Link
                  href={`/users/${user._id}`}
                  className="flex items-center px-2 py-2 text-gray-700 hover:bg-gray-100 rounded text-sm"
                >
                  <Bookmark className="w-4 h-4 mr-2 lg:mr-3" />
                  Dashboard & Saves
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
