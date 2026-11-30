import { HTMLAttributes, ReactNode } from "react";

interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  children: ReactNode;
  color?: "blue" | "purple" | "green" | "gray" | "yellow" | "red";
}

const colorClasses = {
  blue: "border border-sky-300/20 bg-sky-400/10 text-sky-200",
  purple: "border border-purple-300/20 bg-purple-400/10 text-purple-200",
  green: "border border-green-300/20 bg-green-400/10 text-green-200",
  gray: "border border-subtle bg-white/5 text-muted",
  yellow: "border border-amber-300/20 bg-amber-400/10 text-amber-200",
  red: "border border-rose-300/20 bg-rose-400/10 text-rose-200",
};

export function Badge({
  children,
  color = "gray",
  className = "",
  ...props
}: BadgeProps) {
  return (
    <span
      {...props}
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${colorClasses[color]} ${className}`}
    >
      {children}
    </span>
  );
}
