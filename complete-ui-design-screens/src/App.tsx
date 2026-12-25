import { useEffect, useRef, useState } from "react";
import tune from "./assets/i-tune.webp";
import search from "./assets/i-search.webp";
import { applyFilters, defaultFilters, initialComments, initialProjects, type Comment, type Filters, type Project } from "./data";
import { Back, Card, Chips, Header, LogoButton, Nav, PlusButton, Primary, type Tab } from "./ui";
import { Add, Boost, Comments, Form, Home, Pay, Profile, ProjectScreen, Thanks, emptyDraft, type Draft, type SavedDraft } from "./screens";
import { Author, Balance, MyProjects, Purchases, type Withdrawal } from "./extra";
import { initializeTelegramMiniApp, notifyTelegram, type TelegramEvent } from "./telegram";

type Route =
  | { name: Tab | "favorites" | "add" | "boost" | "mine" | "purchases" | "balance" }
  | { name: "thanks"; bought?: boolean }
  | { name: "author"; author: string }
  | { name: "project"; id: number; market: boolean }
  | { name: "comments"; id: number }
  | { name: "form"; market: boolean; draft: SavedDraft }
  | { name: "pay"; price: number; buy?: number; boost?: boolean; publish?: Project };

function useFrame() {
  const calc = () => {
    const zoom = Math.min(1, window.innerWidth / 390);
    const desktop = window.innerWidth > 500;
    return { zoom, height: desktop ? Math.min(878, window.innerHeight - 32) : window.innerHeight / zoom, desktop };
  };
  const [frame, setFrame] = useState(calc);
  useEffect(() => {
    const on = () => setFrame(calc());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return frame;
}

const DRAFTS = "vibemarket-drafts";
const demoDraft: SavedDraft = { ...emptyDraft, id: 1, market: false, title: "Орбита — трекер привычек" };
const loadDrafts = (): SavedDraft[] => {
  try {
    const raw = localStorage.getItem(DRAFTS);
    return raw ? JSON.parse(raw) : [demoDraft];
  } catch {
    return [demoDraft];
  }
};
const isMine = (p: Project) => p.author === "cuesoul" || p.id === 2;

const toggle = (list: number[], id: number) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

export default function App() {
  const frame = useFrame();
  const [stack, setStack] = useState<Route[]>([{ name: "home" }]);
  const [projects, setProjects] = useState(initialProjects);
  const [saved, setSaved] = useState<number[]>([]);
  const [liked, setLiked] = useState<number[]>([]);
  const [bought, setBought] = useState<number[]>([]);
  const [comments, setComments] = useState<Record<number, Comment[]>>({});
  const [activity, setActivity] = useState<string[]>([]);
  const [filters, setFilters] = useState({ market: defaultFilters, showcase: defaultFilters });
  const [query, setQuery] = useState("");
  const [drafts, setDrafts] = useState(loadDrafts);
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([]);
  const [sheet, setSheet] = useState(false);
  const [toast, setToast] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  const route = stack[stack.length - 1];
  const push = (r: Route) => setStack((s) => [...s, r]);
  const back = () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
  const reset = (name: Tab) => { setStack([{ name }]); setSheet(false); setQuery(""); };
  const add = () => push({ name: "add" });

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    initializeTelegramMiniApp();
  }, []);

  const notify = (event: TelegramEvent, data: { title?: string; amount?: number } = {}) => {
    void notifyTelegram(event, data).catch((error: unknown) => {
      console.error("Telegram notification failed:", error);
      setToast("Действие сохранено, но уведомление в Telegram не отправлено");
    });
  };

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSheet(false);
      if (e.key === "/" && !(e.target as HTMLElement).matches("input,textarea") && searchRef.current) {
        e.preventDefault();
        searchRef.current.focus();
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  useEffect(() => {
    try { localStorage.setItem(DRAFTS, JSON.stringify(drafts)); } catch { setToast("Не хватает места для черновика"); }
  }, [drafts]);

  const openAuthor = (author: string) => (author === "cuesoul" ? reset("profile") : push({ name: "author", author }));
  const newForm = (market: boolean) => push({ name: "form", market, draft: { ...emptyDraft, id: Date.now(), market } });
  const saveDraft = (d: Draft, id: number, market: boolean) => {
    setDrafts((l) => [{ ...d, id, market }, ...l.filter((x) => x.id !== id)]);
    notify("draft_saved", { title: d.title });
    back();
    setToast("Черновик сохранён");
  };

  const commentsFor = (id: number) => comments[id] ?? (projects.find((p) => p.id === id)!.comments ? initialComments : []);
  const card = (p: Project, market: boolean) => (
    <Card key={p.id} p={{ ...p, comments: commentsFor(p.id).length }} market={market} saved={saved.includes(p.id)} liked={liked.includes(p.id)}
      onOpen={() => push({ name: "project", id: p.id, market })}
      onSave={() => {
        const savedBefore = saved.includes(p.id);
        setSaved((s) => toggle(s, p.id));
        setToast(savedBefore ? "Убрано из избранного" : "Добавлено в избранное");
        notify(savedBefore ? "favorite_removed" : "favorite_added", { title: p.title });
      }}
      onLike={() => {
        const likedBefore = liked.includes(p.id);
        setLiked((s) => toggle(s, p.id));
        notify(likedBefore ? "like_removed" : "like_added", { title: p.title });
      }}
      onComments={() => push({ name: "comments", id: p.id })}
      onAuthor={() => openAuthor(p.author)} />
  );

  const pay = (r: Extract<Route, { name: "pay" }>) => {
    if (r.publish) {
      setProjects((l) => [r.publish!, ...l]);
      // id опубликованного проекта совпадает с id черновика
      setDrafts((l) => l.filter((d) => d.id !== r.publish!.id));
      setActivity((a) => [`Проект «${r.publish!.title}» опубликован`, ...a]);
      notify("project_published", { title: r.publish.title });
    }
    if (r.buy) {
      setBought((b) => [...b, r.buy!]);
      const purchased = projects.find((p) => p.id === r.buy)!;
      setActivity((a) => [`Вы купили «${purchased.title}»`, ...a]);
      notify("purchase_completed", { title: purchased.title });
    }
    if (r.boost) {
      const mine = projects.find((p) => p.author === "cuesoul" && !p.boost) ?? projects.find((p) => p.author === "cuesoul")!;
      setProjects((l) => l.map((p) => (p.id === mine.id ? { ...p, boost: true } : p)));
      setActivity((a) => [`«${mine.title}» выведен в топ`, ...a]);
      notify("boost_activated", { title: mine.title });
    }
    setStack((s) => [s[0], { name: "thanks", bought: !!r.buy }]);
  };

  const publish = (d: Draft, id: number, market: boolean) => {
    const price = market ? Number(d.price) : undefined;
    const category = d.category === "ВСЕ" ? "MINI APP" : d.category;
    push({
      name: "pay", price: 90,
      publish: {
        id, author: "cuesoul", title: d.title.trim(), desc: d.desc, image: d.cover || initialProjects[0].image,
        tags: [category, d.stack], category, status: d.status === "ТРЕБУЕТ ДОРАБОТКА" ? "ТРЕБУЕТ ДОРАБОТКИ" : d.status,
        stack: d.stack, price, link: d.link, includes: market ? d.includes : [], rights: market ? d.rights : "", likes: 0, comments: 0, market, showcase: !market,
      },
    });
  };

  const renderList = (market: boolean) => {
    const key = market ? "market" : "showcase";
    const list = applyFilters(projects, filters[key], query, market);
    return (
      <>
        <Header title={market ? "Маркетплейс" : "Витрина"} left={<LogoButton onClick={() => reset("home")} />} right={<PlusButton onClick={add} />} />
        <div className="flex shrink-0 gap-[10px] px-[15px] pb-[10px]">
          <label className="flex h-10 flex-1 items-center gap-[10px] rounded-full bg-white pl-3 pr-3">
            <img src={search} alt="" className="size-4" />
            <input ref={searchRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Проекты и операции" aria-label="Поиск" className="min-w-0 flex-1 rounded border-0 bg-transparent text-sm placeholder:!text-muted" />
            <kbd className="rounded border border-solid border-muted px-[6px] font-sans text-[10px] text-muted">/</kbd>
          </label>
          <button aria-label="Фильтры" onClick={() => setSheet(true)} className="grid size-10 place-items-center rounded-full bg-white">
            <img src={tune} alt="" className="size-[18px]" />
          </button>
        </div>
        <div className="noscroll flex min-h-0 flex-1 flex-col items-center gap-[10px] overflow-y-auto pb-28">
          {list.map((p) => card(p, market))}
          {!list.length && (
            <div className="mt-[110px] w-[250px] text-center">
              <img src={search} alt="" className="size-5" />
              <h2 className="mb-2 mt-4 text-sm font-bold">Ничего не найдено</h2>
              <p className="mb-3 text-sm leading-[18px] text-muted">Попробуйте изменить запрос или сбросить фильтры.</p>
              <Primary className="!h-11 !w-[196px] !normal-case" onClick={() => { setQuery(""); setFilters((f) => ({ ...f, [key]: defaultFilters })); }}>Сбросить фильтры</Primary>
            </div>
          )}
        </div>
      </>
    );
  };

  const screen = () => {
    switch (route.name) {
      case "home":
        return <Home onAdd={add} onHome={() => reset("home")} onTop={() => reset("showcase")} onBoost={() => push({ name: "boost" })} onNew={() => reset("market")}
          boosted={projects.filter((p) => p.boost).slice(0, 1).map((p) => card(p, p.market))}
          fresh={projects.filter((p) => !p.boost).map((p) => card(p, false))} />;
      case "market": return renderList(true);
      case "showcase": return renderList(false);
      case "favorites":
        return (
          <>
            <Header title="Избранное" left={<Back onClick={back} />} />
            <div className="noscroll flex flex-1 flex-col items-center gap-[10px] overflow-y-auto pb-6">
              {projects.filter((p) => saved.includes(p.id)).map((p) => card({ ...p, boost: false }, p.market))}
              {!saved.length && <p className="mt-40 w-60 text-center text-sm text-muted">Здесь пока пусто. Нажмите на закладку у проекта, и он появится тут.</p>}
            </div>
          </>
        );
      case "profile":
        return <Profile projects={projects.filter(isMine)}
          onPurchases={() => push({ name: "purchases" })} onFavorites={() => push({ name: "favorites" })} onBalance={() => push({ name: "balance" })} activity={activity} onHome={() => reset("home")} onAdd={add}
          onAll={() => push({ name: "mine" })} onOpen={(id) => push({ name: "project", id, market: false })}
          onShare={() => { navigator.clipboard?.writeText(location.href).catch(() => {}); setToast("Ссылка на профиль скопирована"); }} />;
      case "project": {
        const p = projects.find((x) => x.id === route.id)!;
        return <ProjectScreen p={p} market={route.market} bought={bought.includes(p.id)} onBack={back}
          onBuy={() => push({ name: "pay", price: p.price ?? 0, buy: p.id })}
          onAuthor={() => openAuthor(p.author)}
          onGo={() => (p.link && /^https?:\/\//i.test(p.link) ? window.open(p.link, "_blank", "noopener") : setToast("Это демо: ссылка на проект не подключена"))}
          onComments={() => push({ name: "comments", id: p.id })} />;
      }
      case "comments": {
        const id = route.id;
        const list = commentsFor(id);
        const p = projects.find((x) => x.id === id)!;
        return <Comments p={p} list={list} onBack={back} onAuthor={() => openAuthor(p.author)}
          onAdd={(text) => {
            setComments((c) => ({ ...c, [id]: [{ id: Date.now(), name: "CUESOUL", color: "#b69cff", time: "СЕЙЧАС", text, likes: 0 }, ...list] }));
            notify("comment_added", { title: p.title });
          }}
          onLike={(cid) => {
            const likedBefore = list.find((comment) => comment.id === cid)?.liked ?? false;
            setComments((c) => ({ ...c, [id]: list.map((x) => (x.id === cid ? { ...x, liked: !x.liked } : x)) }));
            notify(likedBefore ? "comment_unliked" : "comment_liked", { title: p.title });
          }} />;
      }
      case "add": return <Add drafts={drafts} onBack={back} onPick={newForm} onDraft={(d) => push({ name: "form", market: d.market, draft: d })} onRemove={(id) => setDrafts((l) => l.filter((d) => d.id !== id))} />;
      case "mine": return <MyProjects onBack={back} onAdd={add} cards={projects.filter(isMine).map((p) => card(p, p.market))} />;
      case "purchases": return <Purchases list={projects.filter((p) => bought.includes(p.id))} onBack={back} onOpen={(id) => push({ name: "project", id, market: true })} onMarket={() => reset("market")} />;
      case "balance": return <Balance withdrawals={withdrawals} onBack={back} onWithdraw={(sum) => {
        setWithdrawals((l) => [{ id: Date.now(), sum }, ...l]);
        setToast("Заявка на вывод создана");
        notify("withdrawal_requested", { amount: sum });
      }} />;
      case "author": return <Author name={route.author} onBack={back} onHome={() => reset("home")} cards={projects.filter((p) => p.author === route.author).map((p) => card(p, p.market))} />;
      case "pay": return <Pay price={route.price} onBack={back}
        what={route.boost ? "Буст проекта в топ" : route.publish ? `Размещение проекта «${route.publish.title}»` : `Проект «${projects.find((p) => p.id === route.buy)?.title}»`} onPay={() => pay(route)} />;
      case "boost": return <Boost onBack={back} onBuy={() => push({ name: "pay", price: 990, boost: true })} />;
      case "thanks": return <Thanks onBack={back} onHome={() => reset("home")} onPurchases={route.bought ? () => setStack([{ name: "profile" }, { name: "purchases" }]) : undefined} />;
    }
  };

  const tab = (["home", "showcase", "market", "profile"] as const).find((t) => t === route.name);
  const key = route.name === "market" ? "market" : "showcase";

  return (
    <div className="flex min-h-dvh items-center justify-center">
      <main style={{ zoom: frame.zoom, height: frame.height }} className={`relative flex w-[390px] flex-col overflow-hidden bg-page ${frame.desktop ? "rounded-[32px] shadow-2xl" : ""}`}>
        {/* key сбрасывает прокрутку при смене экрана */}
        <div key={stack.length + route.name} className="anim-fade flex min-h-0 flex-1 flex-col">
          {route.name !== "form" && screen()}
        </div>
        {/* формы остаются смонтированными, чтобы «Назад» из оплаты не стирал введённое */}
        {stack.map((r, i) => r.name === "form" && (
          <div key={i} className={i === stack.length - 1 ? "absolute inset-0 flex flex-col bg-page" : "hidden"}>
            <Form market={r.market} initial={r.draft} onBack={back} onSubmit={(d) => publish(d, r.draft.id, r.market)} onSave={(d) => saveDraft(d, r.draft.id, r.market)} />
          </div>
        ))}
        {tab && !sheet && <Nav tab={tab} onTab={(t) => (t === "showcase" && tab === "showcase" ? push({ name: "favorites" }) : reset(t))} />}
        {sheet && (
          <FilterSheet market={key === "market"} value={filters[key]} onChange={(v) => setFilters((f) => ({ ...f, [key]: v }))}
            count={applyFilters(projects, filters[key], query, key === "market").length} onClose={() => setSheet(false)} />
        )}
        {toast && <div role="status" className="anim-fade absolute inset-x-8 bottom-24 rounded-full bg-ink/90 px-4 py-3 text-center text-xs font-bold text-white">{toast}</div>}
      </main>
    </div>
  );
}

function FilterSheet({ market, value, count, onChange, onClose }: { market: boolean; value: Filters; count: number; onChange: (v: Filters) => void; onClose: () => void }) {
  const set = (k: keyof Filters) => (v: string) => onChange({ ...value, [k]: (k === "status" || k === "stack") && value[k] === v ? "" : v });
  const label = "mb-[6px] mt-4 text-[10px] font-bold text-muted";
  return (
    <div className="anim-fade absolute inset-0 flex items-end bg-black/10 backdrop-blur-[3px]" onClick={onClose}>
      <div role="dialog" aria-label="Фильтры" onClick={(e) => e.stopPropagation()} className="anim-sheet noscroll max-h-[92%] w-full overflow-y-auto rounded-t-[28px] bg-white px-[27px] pb-[26px] pt-[19px] [&_button[aria-pressed=false]]:bg-soft">
        <div className="mx-auto h-1 w-11 rounded bg-soft" />
        <div className="mt-2 flex items-center justify-between">
          <h2 className="m-0 text-base font-bold">ФИЛЬТРЫ</h2>
          <button aria-label="Закрыть" onClick={onClose} className="grid size-10 place-items-center rounded-full bg-soft text-xl">✕</button>
        </div>
        <p className={label}>КАТЕГОРИЯ</p><Chips items={["ВСЕ", "MINI APP", "САЙТ", "БОТ"]} value={value.category} onChange={set("category")} />
        <p className={label}>СТАТУС</p><Chips items={["ГОТОВЫЙ", "ТРЕБУЕТ ДОРАБОТКИ", "В РАЗРАБОТКЕ"]} value={value.status} onChange={set("status")} />
        <p className={label}>СОРТИРОВКА</p><Chips items={market ? ["НОВЫЕ", "ПОПУЛЯРНЫЕ", "ДЕШЕВЛЕ", "ДОРОЖЕ"] : ["НОВЫЕ", "ПОПУЛЯРНЫЕ"]} value={value.sort} onChange={set("sort")} />
        {market ? (
          <>
            <p className={label}>ЦЕНА, ₽</p>
            <div className="flex gap-2">
              {([["from", "ОТ", "1 000"], ["to", "ДО", "10 000"]] as const).map(([k, l, ph]) => (
                <label key={k} className="flex h-10 min-w-0 flex-1 items-center rounded-full border border-solid border-soft px-4 text-[10px] text-muted">
                  {l}<input inputMode="numeric" value={value[k]} onChange={(e) => set(k)(e.target.value.replace(/\D/g, ""))} placeholder={ph} className="min-w-0 flex-1 rounded border-0 bg-transparent text-right text-xs font-bold text-ink" />
                </label>
              ))}
            </div>
          </>
        ) : (
          <><p className={label}>СТЭК</p><Chips items={["PYTHON", "REACT", "JAVA", "Другое"]} value={value.stack} onChange={set("stack")} /></>
        )}
        <Primary className="mt-6" onClick={onClose}>Показать: {count}</Primary>
      </div>
    </div>
  );
}
