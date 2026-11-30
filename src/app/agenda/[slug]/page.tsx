import { PublicAgenda } from "@/components/agenda/PublicAgenda";

export default function PublicAgendaPage({ params }: { params: { slug: string } }) {
  return <PublicAgenda slug={params.slug} />;
}
