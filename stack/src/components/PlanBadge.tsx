import { Award, Crown, Shield } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import React from "react";

interface PlanBadgeProps {
  plan?: string | null;
  size?: "sm" | "md";
}

const STYLES: Record<
  string,
  { label: string; className: string; Icon: React.ComponentType<any> }
> = {
  bronze: {
    label: "Bronze",
    className:
      "bg-amber-100 text-amber-800 border border-amber-300",
    Icon: Shield,
  },
  silver: {
    label: "Silver",
    className:
      "bg-slate-200 text-slate-800 border border-slate-400",
    Icon: Award,
  },
  gold: {
    label: "Gold",
    className:
      "bg-yellow-100 text-yellow-800 border border-yellow-400",
    Icon: Crown,
  },
};

export default function PlanBadge({ plan, size = "sm" }: PlanBadgeProps) {
  const { t } = useI18n();
  if (!plan || plan === "free" || !STYLES[plan]) return null;
  const { label, className, Icon } = STYLES[plan];
  const sizeClass =
    size === "md" ? "text-xs px-2.5 py-1 gap-1.5" : "text-[11px] px-2 py-0.5 gap-1";

  return (
    <span
      className={`inline-flex items-center rounded-full font-semibold ${className} ${sizeClass}`}
    >
      <Icon className={size === "md" ? "w-3.5 h-3.5" : "w-3 h-3"} />
      {t(`plan.${plan}.name`) === `plan.${plan}.name` ? label : t(`plan.${plan}.name`)}
    </span>
  );
}
