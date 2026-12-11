import { useEffect, useRef, useState } from "react";
import { useApp } from "../context";
import { DAY_MS, dateOf, newId } from "../format";

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function NewShift({ monday }: { monday: number }) {
  const { device, org } = useApp();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(dateOf(monday));
  const [from, setFrom] = useState("09:00");
  const [to, setTo] = useState("15:00");
  const [role, setRole] = useState(org.roles[0]);
  const [capacity, setCapacity] = useState(1);
  const [late, setLate] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);

  const openModal = () => {
    setDate(dateOf(monday));
    setError("");
    setOpen(true);
  };

  const closeModal = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return undefined;
    dateRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeModal();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const nodes = [...dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (nodes.length === 0) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const problem =
    to <= from
      ? "The shift must end after it starts."
      : capacity < 1 || capacity > 10
        ? "Capacity must be between 1 and 10."
        : "";

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (problem) {
      setError(problem);
      return;
    }
    const payload = {
      shiftId: newId("shift"),
      role,
      start: `${date}T${from}:00Z`,
      end: `${date}T${to}:00Z`,
      capacity,
      undesirable: late,
    };
    void device.submit({ type: "create_shift", payload });
    setNotice(`Created ${role} shift on ${date} (${from}–${to}). It merges when you sync.`);
    closeModal();
  };

  return (
    <div className="newshift-bar">
      <button
        ref={triggerRef}
        className="btn primary small"
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={openModal}
      >
        + New shift
      </button>
      {notice && <span className="muted" role="status" aria-live="polite">{notice}</span>}
      {open && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => { if (event.target === event.currentTarget) closeModal(); }}
        >
          <div
            ref={dialogRef}
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-shift-title"
          >
            <div className="modal-head">
              <h2 id="new-shift-title">Create shift</h2>
              <button className="btn small" type="button" onClick={closeModal} aria-label="Close create shift dialog">
                Close
              </button>
            </div>
            <form onSubmit={submit} className="modal-form">
              <div className="modal-grid">
                <label>
                  Date
                  <input
                    ref={dateRef}
                    type="date"
                    value={date}
                    min={dateOf(monday - 7 * DAY_MS)}
                    onChange={(e) => setDate(e.target.value)}
                    required
                  />
                </label>
                <label>
                  Role
                  <select value={role} onChange={(e) => setRole(e.target.value)}>
                    {org.roles.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                </label>
                <label>
                  Start ({org.timezone})
                  <input
                    type="time"
                    value={from}
                    aria-invalid={Boolean(error && to <= from)}
                    aria-describedby={error ? "new-shift-error" : undefined}
                    onChange={(e) => { setFrom(e.target.value); setError(""); }}
                    required
                  />
                </label>
                <label>
                  End ({org.timezone})
                  <input
                    type="time"
                    value={to}
                    aria-invalid={Boolean(error && to <= from)}
                    aria-describedby={error ? "new-shift-error" : undefined}
                    onChange={(e) => { setTo(e.target.value); setError(""); }}
                    required
                  />
                </label>
                <label>
                  People needed
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={capacity}
                    aria-invalid={Boolean(error && (capacity < 1 || capacity > 10))}
                    aria-describedby={error ? "new-shift-error" : undefined}
                    onChange={(e) => { setCapacity(Number(e.target.value)); setError(""); }}
                  />
                </label>
                <label className="check">
                  <input type="checkbox" checked={late} onChange={(e) => setLate(e.target.checked)} />
                  Undesirable / late shift
                </label>
              </div>
              {error && <p id="new-shift-error" className="banner bad" role="alert">{error}</p>}
              <div className="modal-actions">
                <button className="btn" type="button" onClick={closeModal}>Cancel</button>
                <button className="btn primary" type="submit">Create shift</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
