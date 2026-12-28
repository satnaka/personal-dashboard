import { roll } from "./NumberTicker";
import { useState, type FormEvent } from "react";
import { Check, Send, Trash2 } from "lucide-react";
import { dateLabel } from "../lib/calendar";
import { parseDateKey } from "../lib/duty";
import {
  CATEGORIES, CURRENCIES, METHODS, MONEY_IN_TYPES, convertTransfer, money, parseAmount, validEntry,
  installmentEnd, installmentProgress, supportsInstallments,
  type Category, type Currency, type Destination, type MoneyIn, type Transaction
} from "../lib/expenses";
import type { ExpenseBook } from "../lib/useExpenses";
import { Dialog } from "./CalendarParts";
import { purchaseDebit } from "../lib/investment";
import { inferInvestment, InvestmentFields } from "./InvestmentFields";

export interface EditorState {
  kind: Exclude<Transaction["kind"], "sale">;
  original?: Exclude<Transaction, {kind:"sale"}>;
  purchase?: boolean;
  initialAsset?: string;
}

interface Props extends EditorState {
  book: ExpenseBook;
  currency: Currency;
  date: string;
  onClose: () => void;
  onSaved: (entry: Transaction) => void;
}

const decimal = (value?: number) => value == null ? "" : (value / 100).toFixed(2);
const pause = (ms:number) => new Promise<void>(resolve=>window.setTimeout(resolve,ms));

export function TransactionEditor({ kind, original, currency, date, book, onClose, onSaved, purchase, initialAsset }: Props) {
  const transfer = kind === "transfer";
  const [flight,setFlight] = useState<"idle" | "saving" | "saved">("idle");
  const incoming = kind === "credit";
  const [source,setSource] = useState<MoneyIn["source"]>(original?.kind === "credit" ? original.source : "Other");
  const sent = original?.kind === "transfer" ? original : undefined;
  const expense = original?.kind === "expense" ? original : undefined;
  const [id] = useState(() => original?.id ?? crypto.randomUUID());
  const [unit, setUnit] = useState(original?.currency ?? currency);
  const [to, setTo] = useState<Destination>(sent?.destination ?? (currency === "PHP" ? "PHP" : "MYR"));
  const [start, setStart] = useState(original?.date ?? date);
  const [amount, setAmount] = useState(decimal(original?.amount));
  const [fee, setFee] = useState(decimal(sent?.fee));
  // Only the last edited field is authoritative. Never turn an inferred rate
  // back into a quote when opening a receipt that only has a received amount.
  const [quote, setQuote] = useState({
    byRate: !!sent?.exchangeRate,
    input: sent?.exchangeRate ?? decimal(sent?.received)
  });
  const [months, setMonths] = useState(() =>
    expense ? String(installmentProgress(expense, book.today)?.total ?? "") : "");
  const [repeat, setRepeat] = useState(!!expense?.monthly && !months);
  const [category, setCategory] = useState<Category>(expense?.category ?? (purchase ? "Investment" : CATEGORIES[0]));
  const canUseInstallments = kind === "expense" && supportsInstallments(category);
  const hasTerm = canUseInstallments && months !== "";
  const monthly = repeat || hasTerm;
  const end = hasTerm ? installmentEnd(start, months) : null;
  const plan = end ? installmentProgress({category, date:start, monthly, until:end}, book.today) : null;
  const [manualCategory, setManualCategory] = useState(!!original || !!purchase);
  const [asset, setAsset] = useState(expense?.investment?.asset ?? initialAsset ?? "");
  const [details, setDetails] = useState(!!expense?.investment?.fill || !!purchase);
  const defaultFx = (c: Currency) => c === "MYR" && book.settings?.myrRate ? String(book.settings.myrRate) : "";
  const [fill, setFill] = useState(expense?.investment?.fill ?? {price:"", units:"", fee:"", fx:defaultFx(unit)});
  const investing = kind === "expense" && category === "Investment" && book.investmentsEnabled;
  const purchaseFill = investing && details ? {...fill, fee:fill.fee || "0"} : undefined;
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const minor = purchaseFill ? purchaseDebit(purchaseFill) : parseAmount(amount);
  const cost = parseAmount(fee.trim() || "0");
  const rate = quote.byRate ? quote.input.trim().replace(",", ".").replace(/^\./, "0.") : "";
  const credit = quote.byRate ? convertTransfer(minor ?? 0, rate) : parseAmount(quote.input);
  const impliedRate = !quote.byRate && minor && credit
    ? (credit / minor).toFixed(8).replace(/\.?0+$/, "") : "";

  async function remove() {
    if (!original) return;
    try {
      await book.commit({ action: "remove", id, revision: original.revision });
      onClose();
    } catch (e) { setError((e as Error).message); }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (confirm || book.busy) return;
    const form = new FormData(event.currentTarget);
    const read = (key: string) => String(form.get(key) ?? "").trim();
    if (hasTerm && !end) return;
    if (purchaseFill && !minor) return setError("Check price, quantity, fee and rate. Use up to 12 decimal places and a debit of at least 0.01.");
    if (transfer && minor && quote.byRate && !credit) {
      setError("Enter a positive rate with up to 8 decimals. The amount received must be between 0.01 and 99,999,999.99 " + to + ".");
      return;
    }
    if (!minor || (transfer && (!credit || cost === null))) {
      setError("Use positive amounts with up to 8 digits and 2 decimals." + (transfer ? " A fee can be zero." : ""));
      return;
    }
    const common = {
      id, revision: original?.revision ?? 0, date: start, title: read("title") || (investing ? asset.trim() : ""), amount: minor,
      method: read("method") as Transaction["method"], reference: read("reference"), notes: read("notes")
    };
    const entry: Transaction = transfer
      ? { ...common, kind: "transfer", currency: "SAR", destination: to, received: credit!, fee: cost!,
          ...(quote.byRate && { exchangeRate: rate }) }
      : incoming ? { ...common, kind:"credit", currency:unit, source, title:common.title || (source === "Other" ? "Money in" : source) }
      : { ...common, kind: "expense", currency: unit, category,
          ...(investing && {investment:{asset:asset.trim(), fill:purchaseFill}}),
          monthly, until: end ?? (repeat ? read("until") : "") };
    if (!validEntry(entry)) {
      setError(investing ? "Check the date and asset. Use letters, digits, spaces, dots, dashes or underscores." :
        "Check the name and dates, including the last month of a recurring bill.");
      return;
    }
    try {
      setError("");
      if (transfer && !original) {
        setFlight("saving");
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const takeoff = performance.now();
        await book.commit({action:"save",entry}, async () => {
          if (!reduced) await pause(Math.max(0,540-(performance.now()-takeoff)));
          setFlight("saved");
          await pause(420);
        });
      } else await book.commit({ action: "save", entry });
      onSaved(entry);
    } catch (e) { setFlight("idle"); setError((e as Error).message); }
  }

  const label = (original ? "Edit " : transfer ? "Record " : "Add ") +
    (incoming ? "money in" : expense?.monthly ? "monthly series" : kind);

  return (
    <Dialog title={purchase ? (original ? "Edit investment" : "Record investment") : label} onClose={() => { if (!book.busy) onClose(); }}>
      <form className="transaction-form" onSubmit={save}>
        <div className="form-grid">
          <label className="form-field"><span>{transfer ? roll("Sent (SAR)") : hasTerm ? "Monthly amount" : "Amount"}</span>
            <input required inputMode="decimal" placeholder="0.00" readOnly={!!purchaseFill}
              value={purchaseFill ? decimal(minor ?? undefined) : amount}
              onChange={e => setAmount(e.target.value)} />
          </label>
          {transfer ? (
            <label className="form-field"><span>Fee ({roll("SAR")})</span>
              <input inputMode="decimal" placeholder="0.00" value={fee} onChange={e => setFee(e.target.value)} />
            </label>
          ) : (
            <label className="form-field">Currency
              <select value={unit} onChange={e => {
                const next = e.target.value as Currency;
                setUnit(next);
                setFill({...fill,fx:defaultFx(next)});
              }}>
                {CURRENCIES.map(c => <option key={c} value={c}>{c==="SAR" ? "Saudi Riyal" : c==="PHP" ? "₱ Philippine Peso" : c}</option>)}
              </select>
            </label>
          )}
          {transfer && <>
            <label className="form-field transfer-rate" data-currency={to}>
              Exchange rate
              <span className="rate-quote">
                <span aria-hidden="true">1 {roll("SAR")} {impliedRate ? "≈" : "="}</span>
                <input aria-label="Exchange rate" aria-describedby="rate-help" inputMode="decimal"
                  placeholder="Enter rate" value={quote.byRate ? quote.input : impliedRate}
                  onChange={e => setQuote({ byRate: true, input: e.target.value })} />
                <b aria-hidden="true">{roll(to)}</b>
              </span>
              <small id="rate-help">Enter the rate in {roll(to)} per {roll("SAR")} or the amount received.</small>
            </label>
            <label className="form-field">Amount received
              <input required={!quote.byRate} inputMode="decimal" placeholder="0.00"
                value={quote.byRate ? decimal(credit ?? undefined) : quote.input}
                onChange={e => setQuote({ byRate: false, input: e.target.value })} />
            </label>
            <label className="form-field">Received in
              <select value={to} onChange={e => {
                setTo(e.target.value as Destination);
                setQuote({ byRate: false, input: "" });
                setError("");
              }}>
                <option>MYR</option><option value="PHP">₱ Philippine Peso</option>
              </select>
            </label>
          </>}
        </div>
        {transfer && <div className="remit-note" aria-live="polite">
          <strong>{minor && cost !== null ? <>{roll(money(minor + cost))} deducted from pay</> : "Transfer record only"}</strong>
          <small>Fees are not converted. No money will be sent.</small>
        </div>}
        {incoming && <label className="form-field">Type of money in
          <select value={source} onChange={e=>setSource(e.target.value as MoneyIn["source"])}>
            {MONEY_IN_TYPES.map(type=><option key={type}>{type}</option>)}
          </select>
        </label>}
        <label className="form-field">{transfer ? "Recipient" : incoming ? "Received from" : "Name or merchant"}
          <input name="title" required={!investing && !incoming} maxLength={100} defaultValue={original?.title}
            onChange={e => {
              if (!book.investmentsEnabled || kind !== "expense" || manualCategory || monthly) return;
              const inferred = inferInvestment(e.target.value);
              setCategory(inferred !== null ? "Investment" : CATEGORIES[0]);
              if (inferred) setAsset(inferred);
            }}
            placeholder={transfer ? "Family, savings account…" : incoming ? "Name or description (optional)" :
              investing ? "Optional label or broker" : "Lunch, rent, groceries…"} />
        </label>
        <div className="form-grid">
          <label className="form-field">{monthly ? "First date" : "Date"}
            <input type="date" min="1000-01-01" max="9999-12-31" required value={start} onChange={e => setStart(e.target.value)} />
          </label>
          {kind === "expense" && <label className="form-field">Category
            <select name="category" value={category} disabled={purchase} onChange={e => {
              setManualCategory(true);
              const next = e.target.value as Category;
              if (!supportsInstallments(next)) setMonths("");
              setCategory(next);
            }}>
              {CATEGORIES.map(c => <option key={c} disabled={c === "Investment" && (!book.investmentsEnabled || monthly)}>{c}</option>)}
            </select>
          </label>}
          <label className="form-field">Payment method
            <select name="method" defaultValue={original?.method ?? (transfer || incoming ? "Bank" : "Card")}>
              {METHODS.map(m => <option key={m}>{m}</option>)}
            </select>
          </label>
          <label className="form-field">Reference
            <input name="reference" maxLength={80} placeholder="Optional" defaultValue={original?.reference} />
          </label>
        </div>
        {investing && <InvestmentFields unit={unit} asset={asset} setAsset={a => { setAsset(a); setManualCategory(true); }}
          details={details} toggle={setDetails} fill={fill} setFill={setFill} />}
        {incoming && <div className="remit-note" aria-live="polite">
          <strong>{minor ? roll("+" + money(minor,unit)) : "Money in"} · {start > book.today ? "Scheduled" : "Received"}</strong>
          <small>{source === "Money borrowed" ? "Adds cash only. Record your repayment separately when you pay it back." :
            "Adds to your cash balance, not salary. Use Record transfer for money moved between your accounts."}</small>
        </div>}
        {kind === "expense" && !investing && <>
          {canUseInstallments && <>
            <label className="form-field">Installment months (optional)
              <input name="months" inputMode="numeric" placeholder="e.g. 4" value={months}
                aria-invalid={hasTerm && !plan} aria-describedby="installment-help"
                onChange={e => { setMonths(e.target.value); setRepeat(false); }} />
            </label>
            <div id="installment-help" aria-live="polite">
              {plan ? <div className="remit-note">
                <strong>{minor ? book.hidden ? "Monthly installments" :
                  <>{roll(money(minor,unit))} × {plan.total} = {roll(money(minor * plan.total,unit))}</> :
                  "Enter the amount per month"}</strong>
                <small>Final payment: {dateLabel(parseDateKey(plan.finalDate), {day:"numeric", month:"short", year:"numeric"})}</small>
                {expense && <small>{plan.remaining ? <>{plan.remaining} of {plan.total} left today
                  {!!minor && !book.hidden && <> · {roll(money(minor * plan.remaining,unit))}</>}</> : "Paid in full"}</small>}
              </div> : hasTerm ? <small role="alert" className="ledger-error">
                Enter a positive whole number of months and a valid first date.
              </small> : <small>For installments, enter the monthly amount above. Payments start on the selected date.</small>}
            </div>
          </>}
          {!hasTerm && <label className="night-check">
            <input type="checkbox" checked={repeat} onChange={e => setRepeat(e.target.checked)} />
            <strong>Repeat monthly</strong>
          </label>}
          {repeat && <label className="form-field">Last month (optional)
            <input type="month" name="until" min={start.slice(0,7)} defaultValue={expense?.until} />
            <small>Leave blank to continue indefinitely. Shorter months use their last day.</small>
          </label>}
          {expense?.monthly && <small>Changes apply to the whole series, including past payments.</small>}
        </>}
        <label className="form-field">Notes
          <textarea name="notes" maxLength={600} defaultValue={original?.notes} placeholder="Optional details" />
        </label>
        {error && <p className="ledger-error" role="alert">{error}</p>}
        {confirm && <p role="alert">{expense?.monthly ? "Delete this entire series, including past months?" :
          transfer ? "Remove both sides of this transfer and restore the pay balance?" :
          incoming ? "Delete this money in record and recalculate your balance?" : "Delete this expense?"}</p>}
        <div className="duty-modal-actions">
          {original && <button className="delete-button" type="button" disabled={book.busy}
            onClick={() => confirm ? remove() : setConfirm(true)}>
            <Trash2 size={15} />{confirm ? "Confirm delete" : expense?.monthly ? "Delete series" : "Delete"}
          </button>}
          <span />
          <button className="secondary-button" type="button" disabled={book.busy}
            onClick={() => confirm ? setConfirm(false) : onClose()}>Cancel</button>
          {transfer && !original ? <button className="primary-button transfer-save" disabled={book.busy}
            data-flight={flight} aria-live="polite" aria-busy={flight==="saving"}>
            {flight==="saved" ? "Saved" : flight==="saving" ? "Saving" : "Save transfer"}
            <span aria-hidden="true">
              {flight==="saved" ? <Check size={17}/> : <Send size={16}/>}
              {flight==="saving" && <>
                <svg width="50" height="44" viewBox="0 0 50 44" className="flight-path">
                  <path d="M2 39 Q10 41 22 28 L48 2" pathLength="1" fill="none" stroke="currentColor" strokeWidth="1.6"/>
                </svg>
                <i/><i/><i/>
              </>}
            </span>
          </button> : !confirm && <button className="primary-button" disabled={book.busy}>
            {book.busy ? "Saving…" : original ? "Save changes" : purchase ? "Save investment" : incoming ? "Save money in" : "Save " + kind}
          </button>}
        </div>
      </form>
    </Dialog>
  );
}
