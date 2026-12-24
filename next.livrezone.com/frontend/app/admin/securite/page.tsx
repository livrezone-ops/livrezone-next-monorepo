import AdminForbidden from "@/components/admin/AdminForbidden";
import AdminSecurityClient from "@/components/admin/AdminSecurityClient";
import { requireAdminUser } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export default async function AdminSecurityPage() {
  const user = await requireAdminUser();

  if (!user.is_admin) {
    return <AdminForbidden />;
  }

  return (
    <div className="py-4 lg:py-2">
      <AdminSecurityClient />
    </div>
  );
}
