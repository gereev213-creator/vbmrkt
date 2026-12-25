import type { ReactNode } from "react";
import iMarket from "./assets/i-market.webp";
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
          <div className="w-[calc(100%-30px)] max-w-[360px] shrink-0 rounded-3xl bg-white py-1 shadow-card">
            {list.map((p) => <Row key={p.id} icon={iMarket} title={p.title} sub={`@${p.author} · ${rub(p.price ?? 0)}`} onClick={() => onOpen(p.id)} />)}
          </div>
        ) : (
          <Empty text="Покупки появятся здесь после подключения оплаты." action="В маркетплейс" onClick={onMarket} />
        )}
      </Body>
    </>
  );
}

export function Balance({ onBack }: { onBack: () => void }) {
  return (
    <>
      <Header title="Баланс" left={<Back onClick={onBack} />} />
      <Body>
        <div className="box-border flex h-[150px] w-[calc(100%-30px)] max-w-[358px] shrink-0 flex-col justify-end rounded-[23px] bg-ink p-5 text-white">
          <b className="text-sm">Доступно к выводу</b>
          <b className="grad-text w-fit text-[40px] font-black leading-[48px]">{rub(0)}</b>
        </div>
        <div className="box-border w-[calc(100%-30px)] max-w-[360px] shrink-0 rounded-3xl bg-white p-4 text-sm leading-5 text-muted shadow-card">
          Баланс и вывод средств появятся после подключения платежей. Здесь не отображаются тестовые деньги.
        </div>
      </Body>
    </>
  );
}

export function Author({ name, cards, onBack, onHome }: { name: string; cards: ReactNode[]; onBack: () => void; onHome: () => void }) {
  return (
    <>
      <Header title="Автор" left={<Back onClick={onBack} />} right={<LogoButton onClick={onHome} />} />
      <Body>
        <div className="box-border flex h-[150px] w-[calc(100%-30px)] max-w-[358px] shrink-0 flex-col justify-end rounded-[23px] bg-ink p-5 text-white">
          <b className="text-[32px] font-black uppercase leading-9">@{name}</b>
          <span className="mt-2 text-sm font-bold">Проектов: {cards.length}</span>
        </div>
        {cards}
      </Body>
    </>
  );
}
