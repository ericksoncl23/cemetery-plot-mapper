"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Compass, Lock, Mail, ShieldCheck } from "lucide-react";

function LoginFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/adminpanel";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [siteMeta, setSiteMeta] = useState<{
    name: string;
    locationLine: string;
  }>({
    name: "PlotMapper Cemetery GIS",
    locationLine: "Cemetery GIS Administration",
  });

  useEffect(() => {
    let active = true;
    fetch("/api/cemetery?mode=public", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data?.name) return;
        const loc = [
          data.address,
          data.city,
          [data.state, data.zip].filter(Boolean).join(" "),
        ]
          .filter(Boolean)
          .join(", ");
        setSiteMeta({
          name: `${data.name} GIS`,
          locationLine: loc || data.name,
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Invalid credentials.");
        return;
      }
      const safeNext =
        nextPath.startsWith("/") &&
        !nextPath.startsWith("//") &&
        !nextPath.includes("\\")
          ? nextPath
          : "/adminpanel";
      router.push(safeNext);
      router.refresh();
    } catch {
      setErrorMsg("Unable to reach authentication server.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-slate-950 flex flex-col items-center justify-center p-4 text-slate-100">
      <div className="w-full max-w-md rounded-2xl bg-slate-900/90 border border-slate-800 p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-emerald-400 to-cyan-500 flex items-center justify-center text-slate-950 shadow-lg shrink-0">
            <Compass className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-white">{siteMeta.name}</h1>
            <p className="text-xs text-slate-400">
              Sexton & Trustee Administration Sign-In
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label className="block text-slate-300 font-medium mb-1.5">
              Staff Email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                required
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-700/90 pl-9 pr-3 py-2.5 text-white placeholder:text-slate-600 focus:border-emerald-400 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-slate-300 font-medium mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                required
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full rounded-xl bg-slate-950 border border-slate-700/90 pl-9 pr-3 py-2.5 text-white placeholder:text-slate-600 focus:border-emerald-400 focus:outline-none"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-rose-200">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-semibold py-2.5 text-xs shadow-lg transition cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>
              {submitting ? "Signing In..." : "Sign In to Admin Panel"}
            </span>
          </button>
        </form>

        <div className="pt-4 border-t border-slate-800 flex items-center justify-between gap-3 text-xs text-slate-400">
          <span className="truncate">{siteMeta.locationLine}</span>
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 font-medium"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Public Grave Search</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen w-full bg-slate-950 flex items-center justify-center text-slate-400 text-sm">
          Loading sign-in...
        </div>
      }
    >
      <LoginFormInner />
    </Suspense>
  );
}
