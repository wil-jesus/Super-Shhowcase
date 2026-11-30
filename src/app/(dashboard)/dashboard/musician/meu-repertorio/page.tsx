import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { MeuRepertorio } from "@/components/repertorio/MeuRepertorio";
import { authOptions } from "@/lib/auth";
import { homeForRole } from "@/lib/role-home";

export default async function MeuRepertorioPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  if (session.user.role !== "MUSICIAN") redirect(homeForRole(session.user.role));

  return (
    <main className="meu-palco-theme -mx-4 -my-8 min-h-[calc(100vh-3rem)] px-4 py-6 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
      <div className="mx-auto max-w-6xl">
        <MeuRepertorio />
      </div>
    </main>
  );
}
