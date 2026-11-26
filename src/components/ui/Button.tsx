import { ButtonHTMLAttributes, ReactNode } from "react";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  loading?: boolean;
  size?: "sm" | "md" | "lg";
  variant?: "primary" | "secondary" | "danger" | "ghost";
}

const sizeClasses = {
  sm: "px-3 py-2 text-sm",
  md: "px-4 py-2 text-sm",
  lg: "px-5 py-3 text-base",
};

const variantClasses = {
  primary: "bg-accent-gradient text-accent-foreground shadow-lg shadow-accent-start/20 hover:brightness-110 hover:shadow-accent-start/40",
  secondary: "bg-transparent text-muted hover:bg-surface hover:text-primary",
  danger: "border border-rose-400/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25",
  ghost: "bg-transparent text-muted hover:bg-surface hover:text-primary",
};

export function Button({
  children,
  className = "",
  loading = false,
  size = "md",
  variant = "primary",
  type = "button",
  disabled,
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      disabled={disabled || loading}
      className={`inline-flex cursor-pointer items-center justify-center rounded-lg font-semibold transition duration-200 disabled:cursor-not-allowed disabled:opacity-60 ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
    >
      {loading ? "Carregando..." : children}
    </button>
  );
}
