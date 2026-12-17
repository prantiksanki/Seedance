"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BRAND } from "@/lib/brand";
import { api } from "@/lib/client";
import { Button, Card, Field, Input, Notice } from "./ui";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const register = mode === "register";

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await api(`/api/auth/${mode}`, { method: "POST", json: Object.fromEntries(f) });
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center gap-6 px-4">
      <div className="text-center">
        <div className="mx-auto mb-3 grid size-12 place-items-center rounded-xl bg-accent text-2xl text-accentfg" aria-hidden>{BRAND.mark}</div>
        <h1 className="font-[family-name:var(--font-display)] text-3xl">{BRAND.name}</h1>
        <p className="text-sm text-muted">{BRAND.tagline}</p>
      </div>
      <Card>
        <form onSubmit={submit} className="space-y-4">
          <h2 className="text-lg font-medium">{register ? "Create your account" : "Sign in"}</h2>
          {register && <Field label="Name"><Input name="name" autoComplete="name" /></Field>}
          <Field label="Email"><Input name="email" type="email" required autoComplete="email" /></Field>
          <Field label="Password" hint={register ? "At least 10 characters." : undefined}>
            <Input name="password" type="password" required minLength={register ? 10 : 1} autoComplete={register ? "new-password" : "current-password"} />
          </Field>
          {error && <Notice tone="error">{error}</Notice>}
          <Button type="submit" disabled={busy} className="w-full">{busy ? "Please wait…" : register ? "Create account" : "Sign in"}</Button>
        </form>
      </Card>
      <p className="text-center text-sm text-muted">
        {register ? <>Already have an account? <Link className="text-accent underline" href="/login">Sign in</Link></> : <>New here? <Link className="text-accent underline" href="/register">Create an account</Link></>}
      </p>
    </div>
  );
}
