import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { SettingsContent } from "./SettingsContent";

const ROLE_LABELS: Record<string, string> = {
  CLIENT: "Cliente",
  MUSICIAN: "Músico",
  ADMIN: "Administrador",
};

export default async function SettingsPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");

  return (
    <SettingsContent
      name={session.user.name ?? session.user.email ?? "Conta"}
      email={session.user.email ?? ""}
      roleLabel={ROLE_LABELS[session.user.role] ?? session.user.role}
      isMusician={session.user.role === "MUSICIAN"}
    />
  );
}
