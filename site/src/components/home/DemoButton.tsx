import { startDemo } from "@/server/auth/actions";
import { Arrow, Button } from "../ui/Button";

export function DemoButton({ next = "/app", label = "Try the demo", variant = "primary" as const }: { next?: string; label?: string; variant?: "primary" | "secondary" }) {
  return (
    <form action={startDemo}>
      <input type="hidden" name="next" value={next} />
      <Button type="submit" variant={variant} icon={<Arrow />}>{label}</Button>
    </form>
  );
}
