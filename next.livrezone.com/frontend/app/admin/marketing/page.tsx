import AdminForbidden from "@/components/admin/AdminForbidden";
import AdminMarketingClient from "@/components/admin/AdminMarketingClient";
import { requireAdminUser } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export default async function AdminMarketingPage() {
  const user = await requireAdminUser();

  if (!user.is_admin) {
    return <AdminForbidden />;
  }

  return (
    <div className="py-4 lg:py-2">
      <AdminMarketingClient />
    </div>
  );
}
