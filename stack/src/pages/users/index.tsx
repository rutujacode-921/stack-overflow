import PlanBadge from "@/components/PlanBadge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import Mainlayout from "@/layout/Mainlayout";
import axiosInstance from "@/lib/axiosinstance";
import { useI18n } from "@/lib/i18n";
import { Calendar, Crown, Search, Sparkles, Trophy } from "lucide-react";
import Link from "next/link";
import React, { useEffect, useState } from "react";

const UsersPage = () => {
  const { t } = useI18n();
  const [users, setusers] = useState<any[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setloading] = useState(true);

  useEffect(() => {
    const fetchuser = async () => {
      try {
        const res = await axiosInstance.get("/user/getalluser");
        setusers(res.data.data || []);
      } catch (error) {
        console.log(error);
      } finally {
        setloading(false);
      }
    };
    fetchuser();
  }, []);

  if (loading) {
    return (
      <Mainlayout>
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-blue-500"></div>
      </Mainlayout>
    );
  }

  const filtered = users.filter((u) =>
    u.name?.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <Mainlayout>
      <div className="max-w-6xl">
        <h1 className="text-xl lg:text-2xl font-semibold mb-6">{t("nav.users")}</h1>

        <div className="mb-6">
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
            <Input
              placeholder={t("users.filter")}
              className="pl-10"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="text-center text-gray-500 mt-4">{t("users.none")}</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filtered.map((user: any) => {
              const plan = user.effectivePlanId || user.subscription?.plan || "free";
              const isGold = plan === "gold";
              const isSilver = plan === "silver";
              return (
                <Link key={user._id} href={`/users/${user._id}`}>
                  <div
                    className={`rounded-lg p-4 hover:shadow-md transition-shadow cursor-pointer h-full ${
                      isGold
                        ? "border-2 border-yellow-400 bg-yellow-50/40"
                        : isSilver
                        ? "border-2 border-slate-300 bg-slate-50/50"
                        : "border border-gray-200 bg-white"
                    }`}
                  >
                    {(isGold || isSilver) && (
                      <div className="mb-2">
                        {isGold ? (
                          <Badge className="bg-yellow-400 text-gray-900 text-[10px]">
                            <Crown className="w-3 h-3 mr-1" /> {t("users.featured")}
                          </Badge>
                        ) : (
                          <Badge className="bg-slate-600 text-white text-[10px]">
                            <Sparkles className="w-3 h-3 mr-1" /> {t("profile.enhanced")}
                          </Badge>
                        )}
                      </div>
                    )}

                    <div className="flex items-center mb-3">
                      <Avatar className="w-12 h-12 mr-3">
                        <AvatarFallback className="text-lg">
                          {user.name
                            .split(" ")
                            .map((n: any) => n[0])
                            .join("")}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h3 className="font-semibold text-blue-600 hover:text-blue-800 truncate">
                            {user.name}
                          </h3>
                          <PlanBadge plan={plan} size="sm" />
                        </div>
                        <p className="text-sm text-gray-600 truncate">
                          @{String(user.name).replace(/\s+/g, "")}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-sm text-gray-600">
                      <span className="flex items-center">
                        <Calendar className="w-4 h-4 mr-1" />
                        {t("users.joined", { year: new Date(user.joinDate).getFullYear() })}
                      </span>
                      <span className="flex items-center gap-1 font-semibold text-amber-700">
                        <Trophy className="w-3.5 h-3.5" />
                        {user.reputation ?? 0}
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </Mainlayout>
  );
};

export default UsersPage;
