import { HTMLAttributes, ReactNode } from "react";

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  pulse?: boolean;
  pulseTone?: "request" | "payment" | "confirm" | "review";
  pulseState?: "pulsing" | "seen" | "completed";
}

export function Card({
  children,
  className = "",
  pulse = false,
  pulseTone = "request",
  pulseState,
  ...props
}: CardProps) {
  return (
    <div
      className={`surface-card rounded-xl border border-subtle bg-surface ${pulse ? `action-pulse action-pulse--${pulseTone}` : ""} ${className}`}
      data-pulse-state={pulseState ?? (pulse ? "pulsing" : "completed")}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`border-b border-subtle px-6 py-4 ${className}`}>
      {children}
    </div>
  );
}

export function CardBody({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`px-6 py-4 ${className}`}>{children}</div>;
}

export function CardFooter({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`border-t border-subtle px-6 py-4 ${className}`}>
      {children}
    </div>
  );
}
