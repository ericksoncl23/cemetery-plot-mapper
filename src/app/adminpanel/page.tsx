import { Suspense } from "react";
import { redirect } from "next/navigation";
import StaffWorkspace from "@/components/StaffWorkspace";
import { ensureDefaultAdmin, getAuthenticatedStaff } from "@/lib/auth";

async function ProtectedAdminGate() {
  await ensureDefaultAdmin();
  const staff = await getAuthenticatedStaff();

  if (!staff) {
    redirect("/login");
  }

  return <StaffWorkspace currentUser={staff} />;
}

export default function AdminPanelPage() {
  return (
    <Suspense
      fallback={
        <div className="h-dvh w-full bg-slate-950 flex items-center justify-center text-slate-400 text-sm">
          Verifying staff session...
        </div>
      }
    >
      <ProtectedAdminGate />
    </Suspense>
  );
}
