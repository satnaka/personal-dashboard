import { useEffect, useState, type FormEvent } from "react";
import {
  AccessError, addMember, getMembers, normalizeEmail, validLoginEmail, validName, type AccessPage
} from "../lib/userAccess";
import { Dialog } from "./CalendarParts";
import "../styles/admin.css";

function failure(error: unknown) {
  return error instanceof AccessError ? error : new AccessError("Check your connection and try again.");
}

interface ListProps {
  list?: AccessPage;
  page: number;
  changePage(page: number): void;
  error?: AccessError;
  retry(): void;
}

function AccessList({ list, page, changePage, error, retry }: ListProps) {
  return <section aria-labelledby="access-list-title">
    <h3 id="access-list-title">Users with access</h3>
    {error ? <div role="alert">{error.message}
      <button className="secondary-button" onClick={retry}>Retry</button>
    </div> : !list ? <p role="status">Loading users…</p> : <>
      {!list.users.length && <p>No users on this page.</p>}
      <ul>{list.users.map(({name, maskedEmail, owner}, i) => (
        <li key={i}>
          <span className="initials" aria-hidden="true">
            {name.split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join("")}
          </span>
          <div><strong>{name}</strong><small>{maskedEmail}</small></div>
          {owner && <small>Owner</small>}
        </li>
      ))}</ul>
      {(page > 0 || list.hasMore) && <nav aria-label="User pages">
        <button className="secondary-button" disabled={!page} onClick={() => changePage(page - 1)}>Previous</button>
        <small>Page {page + 1}</small>
        <button className="secondary-button" disabled={!list.hasMore} onClick={() => changePage(page + 1)}>Next</button>
      </nav>}
    </>}
  </section>;
}

export function AdminPanel({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState<AccessError>();
  const [listError, setListError] = useState<AccessError>();
  const [list, setList] = useState<AccessPage>();
  const [page, setPage] = useState(0);
  const [revision, refresh] = useState(0);
  const denied = [error, listError].find(e => e?.status === 401 || e?.status === 403);

  useEffect(() => {
    const controller = new AbortController();
    setList(undefined);
    setListError(undefined);
    getMembers(page, controller.signal).then(data => {
      if (!controller.signal.aborted) setList(data);
    }).catch(reason => {
      if (!controller.signal.aborted) setListError(failure(reason));
    });
    return () => controller.abort();
  }, [page, revision]);

  function clearFeedback() {
    setSuccess("");
    setError(undefined);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving || denied) return;
    clearFeedback();
    const member = { name: name.trim(), email: normalizeEmail(email) };
    if (!validName(member.name)) return setError(new AccessError("Enter a name of up to 80 characters.", "name"));
    if (!validLoginEmail(member.email)) return setError(new AccessError("Enter a valid email address.", "email"));
    setSaving(true);
    try {
      await addMember(member);
      setSuccess(member.name + " can now sign in with " + member.email + ".");
      setName("");
      setEmail("");
      setPage(0);
      refresh(n => n + 1);
    } catch (reason) {
      setError(failure(reason));
    } finally {
      setSaving(false);
    }
  }

  return <Dialog title="Admin panel" panel onClose={onClose}>
    <div className="user-admin">
      {denied ? <div role="alert">{denied.message}
        <button className="secondary-button" onClick={() => window.location.reload()}>Reload</button>
      </div> : <>
        <form onSubmit={submit} noValidate autoComplete="off">
          <div>
            <h3>New user</h3>
            <p>They’ll sign in with an email code and get their own dashboard.</p>
          </div>
          <label className="form-field" htmlFor="admin-name">Name
            <input id="admin-name" required maxLength={80} value={name} disabled={saving}
              aria-invalid={error?.field === "name"} aria-describedby={error?.field === "name" ? "admin-error" : undefined}
              onChange={e => { setName(e.target.value); clearFeedback(); }} />
          </label>
          {error?.field === "name" && <p id="admin-error" role="alert">{error.message}</p>}
          <label className="form-field" htmlFor="admin-email">Email
            <input type="email" id="admin-email" required maxLength={254} value={email} disabled={saving}
              autoCapitalize="none" spellCheck={false} aria-invalid={error?.field === "email"}
              aria-describedby={error?.field === "email" ? "admin-error" : undefined}
              onChange={e => { setEmail(e.target.value); clearFeedback(); }} />
          </label>
          {error && error.field !== "name" && <p id="admin-error" role="alert">{error.message}</p>}
          <button type="submit" className="primary-button" disabled={saving}>
            {saving ? "Adding user…" : "Add user"}
          </button>
          {success && <p role="status" aria-live="polite">{success}</p>}
        </form>
        <AccessList list={list} page={page} changePage={setPage} error={listError} retry={() => refresh(n => n + 1)} />
      </>}
    </div>
  </Dialog>;
}
