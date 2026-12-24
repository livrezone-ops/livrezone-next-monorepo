import AdminBooksClient from "@/components/admin/AdminBooksClient";
import AdminForbidden from "@/components/admin/AdminForbidden";
import { requireAdminUser } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

interface AdminBooksPageProps {
  searchParams: Promise<{ id?: string; isbn?: string }>;
}

export default async function AdminBooksPage({ searchParams }: AdminBooksPageProps) {
  const user = await requireAdminUser();

  if (!user.is_admin) {
    return <AdminForbidden />;
  }

  const sp = await searchParams;
  const parsedId = sp.id && /^\d+$/.test(sp.id) ? Number(sp.id) : null;
  const initialIsbn = sp.isbn ? sp.isbn.trim() : null;

  return (
    <div className="py-4 lg:py-2">
      <AdminBooksClient initialBookId={parsedId} initialIsbn={initialIsbn} />
    </div>
  );
}
