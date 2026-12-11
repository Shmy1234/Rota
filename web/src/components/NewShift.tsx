import { useState } from "react";
import { useApp } from "../context";
import { DAY_MS, dateOf, newId } from "../format";

export function NewShift({ monday }: { monday: number }) {
  const { device, org } = useApp();
  const [date, setDate] = useState(dateOf(monday));
  const [from, setFrom] = useState("09:00");
  const [to, setTo] = useState("15:00");
  const [role, setRole] = useState(org.roles[0]);
  const [capacity, setCapacity] = useState(1);
  const [late, setLate] = useState(false);
  const [message, setMessage] = useState("");

  const problem = to <= from ? "The shift must end after it starts." : capacity < 1 || capacity > 10 ? "Capacity is 1 to 10." : "";
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (problem) return setMessage(problem);
    const payload = { shiftId: newId("shift"), role, start: `${date}T${from}:00Z`, end: `${date}T${to}:00Z`, capacity, undesirable: late };
    void device.submit({ type: "create_shift", payload });
    setMessage("Shift created on this device. It merges when you sync.");
  };

  return (
    <details className="panel newshift">
      <summary>New shift</summary>
      <form onSubmit={submit} className="formrow">
        <label>Date<input type="date" value={date} min={dateOf(monday - 7 * DAY_MS)} onChange={(e) => setDate(e.target.value)} required /></label>
        <label>Start<input type="time" value={from} onChange={(e) => setFrom(e.target.value)} required /></label>
        <label>End<input type="time" value={to} onChange={(e) => setTo(e.target.value)} required /></label>
        <label>Role
          <select value={role} onChange={(e) => setRole(e.target.value)}>{org.roles.map((r) => <option key={r}>{r}</option>)}</select>
        </label>
        <label>People<input type="number" min={1} max={10} value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} /></label>
        <label className="check"><input type="checkbox" checked={late} onChange={(e) => setLate(e.target.checked)} />Undesirable</label>
        <button className="btn primary" type="submit">Create shift</button>
      </form>
      {message && <p className={problem ? "banner bad" : "muted"} role="status">{message}</p>}
    </details>
  );
}
