export type DiaryStatus = "Em construção" | "Lançado" | "Planejado";

export interface DiaryEntry {
  id: string;
  date: string;
  title: string;
  text: string;
  status: DiaryStatus;
}

export const diaryEntries: DiaryEntry[] = [
  {
    id: "agenda",
    date: "2026-11-16",
    title: "Agenda de shows",
    text: "Organize datas, locais, horários e o status de cada apresentação.",
    status: "Lançado",
  },
  {
    id: "caixa",
    date: "2026-11-16",
    title: "Caixa por período",
    text: "Acompanhe cachês, despesas e resultado por mês, trimestre ou ano.",
    status: "Lançado",
  },
  {
    id: "divulgacao",
    date: "2026-11-16",
    title: "Divulgação",
    text: "Compartilhe uma agenda pública e seu cartão digital.",
    status: "Lançado",
  },
];

export const monthlyNoticeContent = {
  id: "meu-palco-organize-o-mes",
  title: "Seu mês no Meu Palco",
  body: "Organize seus próximos shows e acompanhe cachês e despesas em um só lugar.",
};
