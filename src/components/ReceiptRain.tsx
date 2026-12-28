import { roll } from "./NumberTicker";
import { type CSSProperties } from "react";
import { ArrowDownLeft, ArrowUpRight, ArrowRightLeft, CalendarClock } from "lucide-react";
import { money, type Category, type Currency, type LedgerEntry } from "../lib/expenses";

const motifs: Record<Category,string[]> = {
  "Food & dining":["🍜","🍕","🍱","🥤"], Groceries:["🛒","🥦","🥕","🍎","🥑"],
  Transport:["🚕","🚆","🚗"], Housing:["🏠","🔑"], Utilities:["💡","💧","⚡"],
  "Gas/Fuel":["⛽","🚗"], Card:["💳","🧾"], Loan:["🏦","💸"], "Tabby/Tamara":["📅","🛍️","🧾"],
  Shopping:["🛍️","🛒","🎁"], Health:["🩺","💊","🩹"], Family:["💗","🏡"],
  Subscriptions:["🎟️","🗓️"], Travel:["✈️","🧳","🏝️"], Leisure:["🎬","🍿","🎮"],
  Education:["📚","✏️","🎓"], Investment:["🌱","🪙","📈"], Other:["🧾","💸"]
};

// A paper burst with separate launch, gravity and tumble tracks. No frame loop.
function TransferConfetti() {
  const paper = ["#ffcf23","#ef4761","#19bf89","#508aff","#ff9c43","#ad7aff"];
  return <div className="transfer-confetti" aria-hidden="true">
    {Array.from({length:80},(_,i)=><i key={i} style={{
      "--x": ((i*73)%131-65)+"vw",
      "--rise": -(44+(i*23)%53)+"dvh",
      "--spin": ((i%2?1:-1)*(350+(i*37)%580))+"deg",
      "--life": (1850+(i*57)%810)+"ms",
      "--delay": ((i*67)%165)+"ms",
      backgroundColor:paper[i%paper.length]
    } as CSSProperties}/>)}
  </div>;
}

export function ReceiptRain({entry,hidden,today}: {entry:LedgerEntry;hidden:boolean;today:string}) {
  if (!("date" in entry)) return null;
  const amount = (n:number,c:Currency) => hidden ? c+" ••••" : money(n,c);
  const transfer = entry.kind === "transfer";
  const incoming = entry.kind === "sale" || entry.kind === "credit" || entry.kind === "salary" || (entry.kind === "adjustment" && entry.amount>0);
  const future = entry.date > today;
  const Icon = future ? CalendarClock : transfer ? ArrowRightLeft : incoming ? ArrowDownLeft : ArrowUpRight;
  const text = transfer ? "−"+amount(entry.amount+entry.fee,"SAR")+"  →  +"+amount(entry.received,entry.destination)
    : (incoming ? "+" : "−")+amount(Math.abs(entry.amount),entry.currency);
  const asset = entry.kind === "expense" || entry.kind === "sale" ? entry.investment?.asset : "";
  const coins:Record<string,string> = {BTC:"₿",BITCOIN:"₿",ETH:"♦",ETHEREUM:"♦",XRP:"X"};
  const coin = asset && Object.hasOwnProperty.call(coins,asset) ? coins[asset] : null;
  const icons = entry.kind === "expense" ? motifs[entry.category] :
    entry.kind === "credit" && entry.source === "Gift" ? ["🎁","💵","🎉"] :
    incoming ? ["💰","💵","🪙","✨"] : ["🧾","💸"];
  const label = future ? "Scheduled" : transfer ? "Transfer recorded" : incoming ? "Money in" : "Money out";
  return <div className="receipt-rain" data-flow={future ? "later" : transfer ? "transfer" : incoming ? "in" : "out"}>
    {transfer ? <TransferConfetti/> : <div aria-hidden="true" className="receipt-shower">
      {Array.from({length:36},(_,i)=>{
        const style = {
          left: ((i*41+3)%100)+"%",
          fontSize: (19+(i*13)%19)+"px",
          animationDelay: ((i*133)%810)+"ms",
          animationDuration: (1280+(i*313)%740)+"ms",
          "--drift": ((i*47)%134-67)+"px",
          "--turn": ((i*31)%160-80)+"deg"
        } as CSSProperties;
        return <span key={i} style={style}>{coin && i%4!==3 ?
          <i data-coin={coin}>{coin}</i> : icons[i%icons.length]}</span>;
      })}
    </div>}
    <div className="receipt-flash" role="status" aria-atomic="true">
      <Icon size={21}/><div><small>{label}</small><b>{roll(text)}</b></div>
    </div>
  </div>;
}
