import { Suspense } from "react";
import { redirect } from "next/navigation";
import SiteConfigWorkspace from "@/components/SiteConfigWorkspace";
import { ensureDefaultAdmin, getAuthenticatedStaff } from "@/lib/auth";

async function ProtectedSettingsGate() {
  await ensureDefaultAdmin();
  const staff = await getAuthenticatedStaff();

  if (!staff) {
    redirect("/login?next=/adminpanel/settings");
  }

  return <SiteConfigWorkspace currentUser={staff} />;
}

export default function AdminSiteSettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="h-dvh w-full bg-slate-950 flex items-center justify-center text-slate-400 text-sm">
          Loading site configuration...
        </div>
      }
    >
      <ProtectedSettingsGate />
    </Suspense>
  );
}
