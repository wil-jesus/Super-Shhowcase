import { redirect } from "next/navigation";

// A listagem de músicos vive em /search (canônica). Esta rota só existe para
// /musicians não dar 404 — redireciona em vez de duplicar a listagem.
export default function MusiciansPage() {
  redirect("/search");
}
