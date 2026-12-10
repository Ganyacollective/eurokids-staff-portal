// Who may act as HR from a server route: the same answer the database gives
// (is_hr_user() or is_admin()), asked as the signed-in user, so the route and
// the row-level rules can never disagree about it.
import { NextRequest } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!;

export async function hrGate(req: NextRequest): Promise<{ admin: SupabaseClient; userId: string; email: string } | null> {
  const m = (req.headers.get("authorization") || "").match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  const asUser = createClient(URL_, ANON, { global: { headers: { Authorization: `Bearer ${m[1]}` } }, auth: { persistSession: false } });
  const { data: who } = await asUser.auth.getUser();
  if (!who?.user) return null;
  const [hr, ad] = await Promise.all([asUser.rpc("is_hr_user"), asUser.rpc("is_admin")]);
  if (!(hr.data === true || ad.data === true)) return null;
  const admin = createClient(URL_, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
  return { admin, userId: who.user.id, email: who.user.email || "" };
}

// A teacher's address: the account they sign in with first (employees.email
// is empty for almost everyone), the employee record second.
export async function staffAddress(admin: SupabaseClient, employeeId: string) {
  const { data: links } = await admin.from("teacher_links").select("user_id, display_name, created_at")
    .eq("employee_id", employeeId).order("created_at", { ascending: true }).limit(1);
  let to = "", name = (links?.[0]?.display_name || "").trim();
  if (links?.[0]?.user_id) {
    const { data: u } = await admin.auth.admin.getUserById(String(links[0].user_id));
    to = (u?.user?.email || "").trim();
  }
  if (!to || !name) {
    const { data: ps } = await admin.from("portal_state").select("data").eq("id", "main").maybeSingle();
    const emps = ((ps?.data || {}) as { employees?: { id: string; display_name?: string; email?: string }[] }).employees || [];
    const emp = emps.find(e => e.id === employeeId);
    if (!to) to = (emp?.email || "").trim();
    if (!name) name = (emp?.display_name || "").trim();
  }
  return { to, name };
}
