import { getAuthenticatedStaff } from "@/lib/auth";

export async function GET() {
  const user = await getAuthenticatedStaff();
  if (!user) {
    return Response.json({ user: null }, { status: 401 });
  }
  return Response.json({ user });
}
