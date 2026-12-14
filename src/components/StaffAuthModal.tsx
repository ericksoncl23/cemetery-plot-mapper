"use client";

import React, { useEffect, useState } from "react";
import { KeyRound, ShieldCheck, Trash2, UserPlus, X } from "lucide-react";

interface StaffAccountRow {
  id: string;
  email: string;
  name: string;
  role: string;
  createdAt: string;
}

interface StaffAuthModalProps {
  currentUser: {
    id: string;
    email: string;
    name: string;
    role: string;
  };
  onClose: () => void;
}

export default function StaffAuthModal({
  currentUser,
  onClose,
}: StaffAuthModalProps) {
  const [users, setUsers] = useState<StaffAccountRow[]>([]);
  const [tab, setTab] = useState<"ACCOUNTS" | "PASSWORD">("ACCOUNTS");

  // New staff user form
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newRole, setNewRole] = useState("TRUSTEE");
  const [newPassword, setNewPassword] = useState("");
  const [accountMsg, setAccountMsg] = useState<string | null>(null);
  const [savingAccount, setSavingAccount] = useState(false);

  // Change own password form
  const [currentPassword, setCurrentPassword] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);
  const [savingPwd, setSavingPwd] = useState(false);

  const loadUsers = async () => {
    const res = await fetch("/api/auth/users", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setUsers(data.users || []);
    }
  };

  useEffect(() => {
    let active = true;
    fetch("/api/auth/users", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.users) {
          setUsers(data.users);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAccount(true);
    setAccountMsg(null);
    try {
      const res = await fetch("/api/auth/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName,
          email: newEmail,
          role: newRole,
          password: newPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAccountMsg(data.error || "Failed to add account");
        return;
      }
      setNewName("");
      setNewEmail("");
      setNewPassword("");
      setAccountMsg(`Added staff login for ${data.user.email}`);
      await loadUsers();
    } finally {
      setSavingAccount(false);
    }
  };

  const handleDeleteUser = async (id: string, email: string) => {
    if (!window.confirm(`Remove staff access for ${email}?`)) return;
    const res = await fetch(`/api/auth/users?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      setAccountMsg(data.error || "Could not remove user");
      return;
    }
    await loadUsers();
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPwd(true);
    setPwdMsg(null);
    try {
      const res = await fetch("/api/auth/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword,
          newPassword: nextPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPwdMsg(data.error || "Failed to update password");
        return;
      }
      setCurrentPassword("");
      setNextPassword("");
      setPwdMsg("Your password has been updated.");
    } finally {
      setSavingPwd(false);
    }
  };

  return (
    <div className="fixed inset-0 z-30 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-700 p-5 shadow-2xl space-y-4 text-xs text-slate-200 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="text-sm font-bold text-white">
                Staff Accounts & Security
              </h3>
              <p className="text-[11px] text-slate-400">
                Signed in as{" "}
                <strong className="text-slate-200">{currentUser.email}</strong>{" "}
                ({currentUser.role})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-950 p-1 border border-slate-800">
          <button
            type="button"
            onClick={() => setTab("ACCOUNTS")}
            className={`py-1.5 rounded-lg font-medium transition ${
              tab === "ACCOUNTS"
                ? "bg-slate-800 text-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Staff & Trustees ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("PASSWORD")}
            className={`py-1.5 rounded-lg font-medium transition ${
              tab === "PASSWORD"
                ? "bg-slate-800 text-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Change My Password
          </button>
        </div>

        {tab === "ACCOUNTS" ? (
          <div className="space-y-4">
            <div className="space-y-1.5">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between rounded-xl bg-slate-950/80 border border-slate-800 px-3 py-2"
                >
                  <div>
                    <div className="font-semibold text-white">
                      {u.name}{" "}
                      <span className="text-[10px] font-mono text-emerald-400 ml-1">
                        [{u.role}]
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400">{u.email}</div>
                  </div>
                  {currentUser.role === "ADMIN" && u.id !== currentUser.id && (
                    <button
                      type="button"
                      onClick={() => handleDeleteUser(u.id, u.email)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-900"
                      title="Remove staff access"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {currentUser.role === "ADMIN" ? (
              <form
                onSubmit={handleCreateAccount}
                className="rounded-xl bg-slate-950/60 border border-slate-800 p-3.5 space-y-2.5"
              >
                <div className="font-semibold text-emerald-300 flex items-center gap-1.5">
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Add Sexton or Board Trustee Login</span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Full Name *
                    </label>
                    <input
                      required
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="e.g. Jane Doe"
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Role
                    </label>
                    <select
                      value={newRole}
                      onChange={(e) => setNewRole(e.target.value)}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-white"
                    >
                      <option value="ADMIN">Admin</option>
                      <option value="SEXTON">Sexton</option>
                      <option value="TRUSTEE">Trustee</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Email *
                    </label>
                    <input
                      required
                      type="email"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="trustee@example.org"
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Password (min 8 chars) *
                    </label>
                    <input
                      required
                      minLength={8}
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-white"
                    />
                  </div>
                </div>

                {accountMsg && (
                  <div className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-slate-200">
                    {accountMsg}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={savingAccount}
                  className="w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold py-2 transition cursor-pointer"
                >
                  {savingAccount ? "Creating..." : "Create Staff Account"}
                </button>
              </form>
            ) : (
              <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3 text-[11px] text-slate-400">
                Only an <strong className="text-slate-200">ADMIN</strong> account
                can add or remove staff logins. You can still update your own
                password in the <strong>Change My Password</strong> tab.
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleUpdatePassword} className="space-y-3">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Current Password *
              </label>
              <input
                required
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                New Password (min 8 characters) *
              </label>
              <input
                required
                minLength={8}
                type="password"
                value={nextPassword}
                onChange={(e) => setNextPassword(e.target.value)}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-white"
              />
            </div>

            {pwdMsg && (
              <div className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-emerald-300">
                {pwdMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={savingPwd}
              className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold py-2 transition"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{savingPwd ? "Updating..." : "Update Password"}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
