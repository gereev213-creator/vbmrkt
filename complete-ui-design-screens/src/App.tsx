import { useEffect, useRef, useState } from "react";
import tune from "./assets/i-tune.webp";
import search from "./assets/i-search.webp";
import { applyFilters, defaultFilters, type Comment, type Filters, type Project } from "./data";
import { createComment, createProject, loadComments, loadMarketplace, setCommentLike, setProjectFavorite, setProjectLike, type TelegramProfile } from "./api";
import { Back, Card, Chips, Header, LogoButton, Nav, PlusButton, Primary, type Tab } from "./ui";
import { Add, Boost, Comments, Form, Home, Pay, Profile, ProjectScreen, Thanks, emptyDraft, type Draft, type SavedDraft } from "./screens";
import { Author, Balance, MyProjects, Purchases } from "./extra";
import { initializeTelegramMiniApp, notifyTelegram, type TelegramEvent } from "./telegram";

type Route =
  | { name: Tab | "favorites" | "add" | "boost" | "mine" | "purchases" | "balance" }
  | { name: "thanks"; bought?: boolean }
  | { name: "author"; author: string }
  | { name: "project"; id: number; market: boolean }
  | { name: "comments"; id: number }
  | { name: "form"; market: boolean; draft: SavedDraft }
  | { name: "pay"; price: number; buy?: number; boost?: boolean };

function useFrame() {
  const calc = () => {
    const desktop = window.innerWidth > 500;
    const webApp = window.Telegram?.WebApp;
    const viewportHeight = webApp?.viewportStableHeight || webApp?.viewportHeight || window.innerHeight;
    return { height: desktop ? Math.min(878, viewportHeight - 32) : viewportHeight, desktop, telegram: !!webApp };
  };
  const [frame, setFrame] = useState(calc);
  useEffect(() => {
    const on = () => setFrame(calc());
    window.addEventListener("resize", on);
    window.Telegram?.WebApp?.onEvent("viewportChanged", on);
    return () => {
      window.removeEventListener("resize", on);
      window.Telegram?.WebApp?.offEvent("viewportChanged", on);
    };
  }, []);
  return frame;
}

const DRAFTS = "vibemarket-drafts";
const loadDrafts = (): SavedDraft[] => {
  try {
    const raw = localStorage.getItem(DRAFTS);
    const drafts = raw ? JSON.parse(raw) : [];
    return Array.isArray(drafts) ? drafts.filter((draft) => draft?.title !== "Орбита — трекер привычек") : [];
  } catch {
    return [];
  }
};

export default function App() {
  const frame = useFrame();
  const [stack, setStack] = useState<Route[]>([{ name: "home" }]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [user, setUser] = useState<TelegramProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [comments, setComments] = useState<Record<number, Comment[]>>({});
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [filters, setFilters] = useState({ market: defaultFilters, showcase: defaultFilters });
  const [query, setQuery] = useState("");
  const [drafts, setDrafts] = useState(loadDrafts);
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
    void loadMarketplace()
      .then(({ user: profile, projects: items }) => {
        setUser(profile);
        setProjects(items);
        setLoadError("");
      })
      .catch((error: unknown) => {
        setLoadError(error instanceof Error ? error.message : "Не удалось загрузить приложение");
      })
      .finally(() => setLoading(false));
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

  useEffect(() => {
    if (route.name !== "comments") return;
    setCommentsLoading(true);
    void loadComments(route.id)
      .then((list) => setComments((current) => ({ ...current, [route.id]: list })))
      .catch((error: unknown) => setToast(error instanceof Error ? error.message : "Комментарии не загрузились"))
      .finally(() => setCommentsLoading(false));
  }, [route.name, route.name === "comments" ? route.id : null]);

  const openAuthor = (author: string) => (projects.some((p) => p.author === author && p.authorId === user?.id) ? reset("profile") : push({ name: "author", author }));
  const newForm = (market: boolean) => push({ name: "form", market, draft: { ...emptyDraft, id: Date.now(), market } });
  const saveDraft = (d: Draft, id: number, market: boolean) => {
    setDrafts((l) => [{ ...d, id, market }, ...l.filter((x) => x.id !== id)]);
    notify("draft_saved", { title: d.title });
    back();
    setToast("Черновик сохранён");
  };

  const commentsFor = (id: number) => comments[id] ?? [];
  const card = (p: Project, market: boolean) => (
    <Card key={p.id} p={p} market={market} saved={!!p.saved} liked={!!p.liked}
      onOpen={() => push({ name: "project", id: p.id, market })}
      onSave={() => {
        const saved = !p.saved;
        void setProjectFavorite(p.id, saved).then(({ saved: isSaved }) => {
          setProjects((items) => items.map((item) => item.id === p.id ? { ...item, saved: isSaved } : item));
          setToast(isSaved ? "Добавлено в избранное" : "Убрано из избранного");
          notify(isSaved ? "favorite_added" : "favorite_removed", { title: p.title });
        }).catch((error: unknown) => setToast(error instanceof Error ? error.message : "Не удалось обновить избранное"));
      }}
      onLike={() => {
        const liked = !p.liked;
        void setProjectLike(p.id, liked).then((state) => {
          setProjects((items) => items.map((item) => item.id === p.id ? { ...item, ...state } : item));
          notify(state.liked ? "like_added" : "like_removed", { title: p.title });
        }).catch((error: unknown) => setToast(error instanceof Error ? error.message : "Не удалось поставить лайк"));
      }}
      onComments={() => push({ name: "comments", id: p.id })}
      onAuthor={() => openAuthor(p.author)} />
  );

  const publish = async (d: Draft, id: number, market: boolean) => {
    const price = market ? Number(d.price) : undefined;
    const category = d.category === "ВСЕ" ? "MINI APP" : d.category;
    try {
      const project = await createProject({
        title: d.title.trim(), desc: d.desc.trim(), image: d.cover, tags: [category, d.stack],
        category, status: d.status === "ТРЕБУЕТ ДОРАБОТКА" ? "ТРЕБУЕТ ДОРАБОТКИ" : d.status,
        stack: d.stack, price, link: d.link || undefined, includes: market ? d.includes : [],
        rights: market ? d.rights : "", market, showcase: !market,
      });
      setProjects((items) => [project, ...items]);
      setDrafts((items) => items.filter((draft) => draft.id !== id));
      notify("project_published", { title: project.title });
      setStack((items) => [items[0], { name: "thanks" }]);
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Не удалось опубликовать проект");
    }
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
            <div className="mt-[clamp(24px,12vh,110px)] w-[calc(100%-30px)] max-w-[250px] text-center">
              <img src={search} alt="" className="size-5" />
              <h2 className="mb-2 mt-4 text-sm font-bold">{projects.length ? "Ничего не найдено" : "Пока нет проектов"}</h2>
              <p className="mb-3 text-sm leading-[18px] text-muted">{projects.length ? "Попробуйте изменить запрос или сбросить фильтры." : "Разместите первый проект в этом разделе."}</p>
              <Primary className="!h-11 !w-[196px] !normal-case" onClick={projects.length ? () => { setQuery(""); setFilters((f) => ({ ...f, [key]: defaultFilters })); } : add}>
                {projects.length ? "Сбросить фильтры" : "Разместить проект"}
              </Primary>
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
          boosted={projects.some((p) => p.boost) ? card(projects.find((p) => p.boost)!, true) : <p className="my-2 text-sm text-muted">Пока нет проектов с бустом.</p>}
          fresh={projects.some((p) => !p.boost) ? projects.filter((p) => !p.boost).map((p) => card(p, false)) : <p className="my-2 text-sm text-muted">Проектов пока нет. Разместите первый.</p>} />;
      case "market": return renderList(true);
      case "showcase": return renderList(false);
      case "favorites":
        return (
          <>
            <Header title="Избранное" left={<Back onClick={back} />} />
            <div className="noscroll flex flex-1 flex-col items-center gap-[10px] overflow-y-auto pb-6">
              {projects.filter((p) => p.saved).map((p) => card({ ...p, boost: false }, p.market))}
              {!projects.some((p) => p.saved) && <p className="mt-40 w-60 text-center text-sm text-muted">Здесь пока пусто. Нажмите на закладку у проекта, и он появится тут.</p>}
            </div>
          </>
        );
      case "profile":
        return user ? <Profile user={user} projects={projects.filter((p) => p.authorId === user.id)}
          onPurchases={() => push({ name: "purchases" })} onFavorites={() => push({ name: "favorites" })} onBalance={() => push({ name: "balance" })} onHome={() => reset("home")} onAdd={add}
          onAll={() => push({ name: "mine" })} onOpen={(id) => push({ name: "project", id, market: false })}
          onShare={() => { navigator.clipboard?.writeText(location.href).catch(() => {}); setToast("Ссылка на профиль скопирована"); }} /> : null;
      case "project": {
        const p = projects.find((x) => x.id === route.id)!;
        return <ProjectScreen p={p} market={route.market} bought={false} onBack={back}
          onBuy={() => push({ name: "pay", price: p.price ?? 0, buy: p.id })}
          onAuthor={() => openAuthor(p.author)}
          onGo={() => (p.link && /^https?:\/\//i.test(p.link) ? window.open(p.link, "_blank", "noopener") : setToast("Автор пока не добавил ссылку на проект"))}
          onComments={() => push({ name: "comments", id: p.id })} />;
      }
      case "comments": {
        const id = route.id;
        const list = commentsFor(id);
        const p = projects.find((x) => x.id === id)!;
        return <Comments p={p} list={list} loading={commentsLoading} onBack={back} onAuthor={() => openAuthor(p.author)}
          onAdd={(text) => {
            void createComment(id, text).then((comment) => {
              setComments((current) => ({ ...current, [id]: [comment, ...(current[id] ?? [])] }));
              setProjects((items) => items.map((item) => item.id === id ? { ...item, comments: item.comments + 1 } : item));
              notify("comment_added", { title: p.title });
            }).catch((error: unknown) => setToast(error instanceof Error ? error.message : "Не удалось отправить комментарий"));
          }}
          onLike={(cid) => {
            const likedBefore = list.find((comment) => comment.id === cid)?.liked ?? false;
            void setCommentLike(cid, !likedBefore).then((state) => {
              setComments((current) => ({
                ...current,
                [id]: (current[id] ?? []).map((comment) => comment.id === cid
                  ? { ...comment, ...state }
                  : comment),
              }));
              notify(state.liked ? "comment_liked" : "comment_unliked", { title: p.title });
            }).catch((error: unknown) => setToast(error instanceof Error ? error.message : "Не удалось поставить лайк"));
          }} />;
      }
      case "add": return <Add drafts={drafts} onBack={back} onPick={newForm} onDraft={(d) => push({ name: "form", market: d.market, draft: d })} onRemove={(id) => setDrafts((l) => l.filter((d) => d.id !== id))} />;
      case "mine": return <MyProjects onBack={back} onAdd={add} cards={projects.filter((p) => p.authorId === user?.id).map((p) => card(p, p.market))} />;
      case "purchases": return <Purchases list={[]} onBack={back} onOpen={() => {}} onMarket={() => reset("market")} />;
      case "balance": return <Balance onBack={back} />;
      case "author": return <Author name={route.author} onBack={back} onHome={() => reset("home")} cards={projects.filter((p) => p.author === route.author).map((p) => card(p, p.market))} />;
      case "pay": return <Pay price={route.price} onBack={back}
        what={route.boost ? "Буст проекта в топ" : `Проект «${projects.find((p) => p.id === route.buy)?.title}»`} />;
      case "boost": return <Boost onBack={back} />;
      case "thanks": return <Thanks onBack={back} onHome={() => reset("home")} onPurchases={route.bought ? () => setStack([{ name: "profile" }, { name: "purchases" }]) : undefined} />;
    }
  };

  const tab = (["home", "showcase", "market", "profile"] as const).find((t) => t === route.name);
  const key = route.name === "market" ? "market" : "showcase";

  if (loading || loadError) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-page p-6">
        <main className="w-full max-w-[390px] rounded-[28px] bg-white p-6 text-center shadow-card">
          <h1 className="m-0 text-xl font-black">ВАЙБМАРКЕТ</h1>
          <p role={loadError ? "alert" : "status"} className="my-4 text-sm text-muted">
            {loading ? "Загружаем приложение…" : loadError}
          </p>
          {loadError && <Primary onClick={() => window.location.reload()}>Попробовать снова</Primary>}
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh items-center justify-center">
      <main style={{ height: frame.height, maxWidth: frame.telegram ? 600 : 390 }} className={`app-frame relative flex w-full flex-col overflow-hidden bg-page ${frame.desktop ? "rounded-[32px] shadow-2xl" : ""}`}>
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
