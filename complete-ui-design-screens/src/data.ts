export type Project = {
  id: number; author: string; authorId: number; title: string; image: string; desc: string;
  tags: string[]; category: string; status: string; stack: string;
  price?: number; link?: string; includes?: string[]; rights?: string; likes: number; comments: number; boost?: boolean; market: boolean; showcase: boolean;
  liked?: boolean; saved?: boolean;
};

export type Comment = { id: number; name: string; color: string; time: string; text: string; likes: number; liked?: boolean };

export type Filters = { category: string; status: string; sort: string; stack: string; from: string; to: string };
export const defaultFilters: Filters = { category: "ВСЕ", status: "", sort: "НОВЫЕ", stack: "", from: "", to: "" };

export function applyFilters(list: Project[], f: Filters, q: string, market: boolean) {
  const res = list.filter((p) =>
    (market ? p.market : p.showcase) &&
    (f.category === "ВСЕ" || p.category === f.category) &&
    (!f.status || p.status === f.status) &&
    (market || !f.stack || (f.stack === "Другое" ? !["Python", "React", "Java"].includes(p.stack) : p.stack.toLowerCase() === f.stack.toLowerCase())) &&
    (!market || !f.from || (p.price ?? 0) >= Number(f.from)) &&
    (!market || !f.to || (p.price ?? 0) <= Number(f.to)) &&
    `${p.title} ${p.author} ${p.tags.join(" ")}`.toLowerCase().includes(q.trim().toLowerCase()),
  );
  if (f.sort === "ПОПУЛЯРНЫЕ") res.sort((a, b) => b.likes - a.likes);
  if (f.sort === "ДЕШЕВЛЕ") res.sort((a, b) => (a.price ?? 0) - (b.price ?? 0));
  if (f.sort === "ДОРОЖЕ") res.sort((a, b) => (b.price ?? 0) - (a.price ?? 0));
  return res;
}

export const rub = (n: number) => `${n} ₽`;
