import Navbar from "@/components/Navbar";
import RightSideBar from "@/components/RightSideBar";
import Sidebar from "@/components/Sidebar";
import { useAuth } from "@/lib/AuthContext";
import { useI18n } from "@/lib/i18n";
import { Ban } from "lucide-react";
import React, { ReactNode, useEffect, useState } from "react";
interface MainlayoutProps {
  children: ReactNode;
}
const Mainlayout = ({ children }: MainlayoutProps) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { user } = useAuth();
  const { t, formatDateTime } = useI18n();
  const suspended =
    user?.suspendedUntil && new Date(user.suspendedUntil) > new Date();
  useEffect(() => {
    if (window.innerWidth <= 768) {
      setSidebarOpen(false);
    }
  }, []);
  const handleslidein = () => {
    if (window.innerWidth <= 768) {
      setSidebarOpen((state) => !state);
    }
  };

  return (
    <div className="bg-[#f8f9fa] text-[#3a3a3a] min-h-screen">
      <Navbar handleslidein={handleslidein} />
      {suspended && (
        <div
          role="alert"
          className="bg-red-50 border-b border-red-200 text-red-800 text-sm px-4 py-2 flex items-center justify-center gap-2"
        >
          <Ban className="w-4 h-4 shrink-0" />
          {t("layout.suspended", { until: formatDateTime(user.suspendedUntil) })}
          {user.suspensionReason ? ` ${user.suspensionReason}` : ""}
        </div>
      )}
      <div className="flex max-w-full py-1">
        <Sidebar isopen={sidebarOpen} />
        <main className="flex-1 min-w-0 p-4 lg:p-6 bg-white">{children}</main>
        <div className="hidden lg:block border-1 borde-gray-200">
          <RightSideBar />
        </div>
      </div>
    </div>
  );
};

export default Mainlayout;
