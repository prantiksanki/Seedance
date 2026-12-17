"use client";
import clsx from "clsx";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

export const cx = clsx;

export function Button({ variant = "primary", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger" | "outline" }) {
  return (
    <button
      {...p}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50",
        variant === "primary" && "bg-accent text-accentfg hover:brightness-110",
        variant === "outline" && "border border-border bg-surface hover:bg-surface2",
        variant === "ghost" && "hover:bg-surface2",
        variant === "danger" && "bg-danger/15 text-danger hover:bg-danger/25",
        className,
      )}
    />
  );
}

export const Card = ({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) => (
  <div {...p} className={cx("rounded-xl border border-border bg-surface p-5", className)} />
);

const field = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm placeholder:text-muted disabled:opacity-60";
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(field, p.className)} />;
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={cx(field, "min-h-24", p.className)} />;
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(field, p.className)} />;

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && !error && <span className="block text-xs text-muted">{hint}</span>}
      {error && <span role="alert" className="block text-xs text-danger">{error}</span>}
    </label>
  );
}

const STATE_TONE: Record<string, string> = {
  completed: "bg-ok/15 text-ok",
  failed: "bg-danger/15 text-danger",
  cancelled: "bg-muted/20 text-muted",
  draft: "bg-muted/20 text-muted",
  pending: "bg-muted/20 text-muted",
};
export function Badge({ state, children }: { state?: string; children?: ReactNode }) {
  return <span className={cx("inline-block rounded-full px-2.5 py-0.5 text-xs font-medium", STATE_TONE[state ?? ""] ?? "bg-accent/15 text-accent")}>{children ?? state?.replace(/_/g, " ")}</span>;
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "error" | "demo"; children: ReactNode }) {
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cx("rounded-lg border px-4 py-3 text-sm", tone === "error" && "border-danger/40 bg-danger/10 text-danger", tone === "warn" && "border-gold/40 bg-gold/10", tone === "info" && "border-border bg-surface2", tone === "demo" && "border-accent/40 bg-accent/10")}>
      {children}
    </div>
  );
}

export const Spinner = () => <span aria-label="Loading" className="inline-block size-4 animate-spin rounded-full border-2 border-muted border-t-accent" />;
