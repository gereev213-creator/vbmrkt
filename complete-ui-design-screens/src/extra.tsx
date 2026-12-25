import { useState, type ReactNode } from "react";
import iMarket from "./assets/i-market.webp";
import act2 from "./assets/act2.webp";
import { rub, type Project } from "./data";
import { Back, Header, LogoButton, PlusButton, Primary, Row } from "./ui";

const Body = ({ children }: { children: ReactNode }) => (
  <div className="noscroll flex min-h-0 flex-1 flex-col items-center gap-[10px] overflow-y-auto pb-6">{children}</div>
);

const Empty = ({ text, action, onClick }: { text: string; action: string; onClick: () => void }) => (
  <div className="mt-[110px] w-[250px] text-center">
    <p className="mb-3 mt-0 text-sm leading-[18px] text-muted">{text}</p>
    <Primary className="!h-11 !w-[196px] !normal-case" onClick={onClick}>{action}</Primary>
  </div>
);

export function MyProjects({ cards, onBack, onAdd }: { cards: ReactNode[]; onBack: () => void; onAdd: () => void }) {
  return (
    <>
      <Header title="Мои проекты" left={<Back onClick={onBack} />} right={<PlusButton onClick={onAdd} />} />
      <Body>{cards.length ? cards : <Empty text="У вас пока нет проектов." action="Разместить" onClick={onAdd} />}</Body>
    </>
  );
}

export function Purchases({ list, onBack, onOpen, onMarket }: { list: Project[]; onBack: () => void; onOpen: (id: number) => void; onMarket: () => void }) {
  return (
    <>
      <Header title="Покупки" left={<Back onClick={onBack} />} />
      <Body>
        {list.length ? (
          <div className="w-[360px] shrink-0 rounded-3xl bg-white py-1 shadow-card">
            {list.map((p) => <Row key={p.id} icon={iMarket} title={p.title} sub={`@${p.author} · ${rub(p.price ?? 0)}`} onClick={() => onOpen(p.id)} />)}
          </div>
        ) : (
          <Empty text="Купленные проекты появятся здесь." action="В маркетплейс" onClick={onMarket} />
        )}
      </Body>
    </>
  );
}

export const BALANCE = 56000;
export type Withdrawal = { id: number; sum: number };

export function Balance({ withdrawals, onBack, onWithdraw }: { withdrawals: Withdrawal[]; onBack: () => void; onWithdraw: (sum: number) => void }) {
  const [sum, setSum] = useState("");
  const available = BALANCE - withdrawals.reduce((s, w) => s + w.sum, 0);
  const value = Number(sum);
  const error = sum && value > available ? "Сумма больше доступной" : sum && value < 100 ? "Минимальная сумма — 100 ₽" : "";
  return (
    <>
      <Header title="Баланс" left={<Back onClick={onBack} />} />
      <Body>
        <div className="box-border flex h-[150px] w-[358px] shrink-0 flex-col justify-end rounded-[23px] bg-ink p-5 text-white">
          <b className="text-sm">Доступно к выводу</b>
          <b className="grad-text w-fit text-[40px] font-black leading-[48px]">{rub(available)}</b>
        </div>
        <form className="box-border w-[360px] shrink-0 rounded-3xl bg-white p-4 shadow-card" onSubmit={(e) => { e.preventDefault(); if (sum && !error) { onWithdraw(value); setSum(""); } }}>
          <label className="block text-[10px] font-bold text-muted">СУММА ВЫВОДА, ₽
            <input required inputMode="numeric" value={sum} onChange={(e) => setSum(e.target.value.replace(/\D/g, "").replace(/^0+/, ""))} placeholder="Например, 5000" className="mt-[5px] box-border h-[45px] w-full rounded-2xl border-0 bg-soft px-[14px] text-sm font-bold text-ink" />
          </label>
          <p role="alert" className="m-0 min-h-[22px] pt-1 text-[10px] font-bold text-[#ff78a8]">{error}</p>
          <Primary type="submit">Вывести</Primary>
        </form>
        {withdrawals.length > 0 && (
          <ul className="m-0 box-border w-[360px] shrink-0 list-none rounded-3xl bg-white p-4 shadow-card">
            {withdrawals.map((w) => (
              <li key={w.id} className="flex items-center gap-3 py-[5px]">
                <img src={act2} alt="" className="size-9 rounded-full" />
                <div className="flex-1"><b className="block text-sm leading-[18px]">Вывод средств</b><span className="text-[10px] font-bold text-muted">В обработке</span></div>
                <b className="text-sm">{rub(w.sum)}</b>
              </li>
            ))}
          </ul>
        )}
      </Body>
    </>
  );
}

export function Author({ name, cards, onBack, onHome }: { name: string; cards: ReactNode[]; onBack: () => void; onHome: () => void }) {
  return (
    <>
      <Header title="Автор" left={<Back onClick={onBack} />} right={<LogoButton onClick={onHome} />} />
      <Body>
        <div className="box-border flex h-[150px] w-[358px] shrink-0 flex-col justify-end rounded-[23px] bg-ink p-5 text-white">
          <b className="text-[32px] font-black uppercase leading-9">@{name}</b>
          <span className="mt-2 text-sm font-bold">Проектов: {cards.length}</span>
        </div>
        {cards}
      </Body>
    </>
  );
}
