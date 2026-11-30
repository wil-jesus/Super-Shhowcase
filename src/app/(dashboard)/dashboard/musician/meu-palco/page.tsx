import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { MeuPalco } from "@/components/agenda/MeuPalco";
import { authOptions } from "@/lib/auth";
import { homeForRole } from "@/lib/role-home";

export default async function MeuPalcoPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  if (session.user.role !== "MUSICIAN") redirect(homeForRole(session.user.role));
  return <MeuPalco />;
}
