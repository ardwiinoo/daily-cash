import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ProjectionPreview } from "@/components/app/Projection";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import Sheet from "@/components/Sheet";
import { useFormError } from "@/components/useFormError";
import type { Subscription } from "@/lib/domain/subscriptions";

vi.mock("@/components/app/AppProvider", () => ({ useApp: () => ({}) }));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute("open"); this.dispatchEvent(new Event("close")); };
});
afterEach(cleanup);

const open = (dirty: boolean) => {
  const onClose = vi.fn();
  render(<Sheet open onClose={onClose} title="Uji" dirty={dirty} actions={<Button>Simpan</Button>}><Field label="Nama" defaultValue="Kopi" /></Sheet>);
  return { onClose, dialog: screen.getByRole("dialog", { name: "Uji" }) };
};
const ways: [string, (d: HTMLElement) => void][] = [
  ["Esc", (d) => fireEvent.keyDown(d, { key: "Escape" })],
  ["the system's back request", (d) => fireEvent(d, new Event("cancel", { cancelable: true }))],
  ["a tap outside", (d) => fireEvent.click(d, { clientX: -5, clientY: -5 })],
  ["the X", () => fireEvent.click(screen.getByRole("button", { name: "Tutup" }))],
];

describe("Unsaved input is protected", () => {
  for (const [name, close] of ways) {
    it(`Changed form, ${name}: asks, keeps the input, and closes only on Buang`, () => {
      const { onClose, dialog } = open(true);
      close(dialog);
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole("alert").textContent).toContain("Buang perubahan?");
      fireEvent.click(screen.getByRole("button", { name: "Lanjut mengisi" }));
      expect(screen.queryByRole("alert")).toBeNull();
      expect((screen.getByLabelText("Nama") as HTMLInputElement).value).toBe("Kopi");
      close(dialog);
      fireEvent.click(screen.getByRole("button", { name: "Buang" }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    it(`Unchanged form, ${name}: closes without a question`, () => {
      const { onClose, dialog } = open(false);
      close(dialog);
      expect(screen.queryByRole("alert")).toBeNull();
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  }
});

describe("Controls answer at once", () => {
  it("Slow save: three taps run it once, and the button keeps its name and says that it works", () => {
    const save = vi.fn();
    function Form() {
      const [busy, setBusy] = useState(false);
      return <Button busy={busy} onClick={() => { save(); setBusy(true); }}>Simpan</Button>;
    }
    render(<Form />);
    const b = screen.getByRole("button", { name: "Simpan" });
    for (let i = 0; i < 3; i++) fireEvent.click(b);
    expect(save).toHaveBeenCalledTimes(1);
    expect(b.getAttribute("aria-busy")).toBe("true");
    expect(screen.getByText("Sedang diproses")).toBeTruthy();
  });
});

describe("Errors stand next to their field", () => {
  it("Missing amount: message, link, and focus at the field; gone once corrected; other input stays", () => {
    function Form() {
      const { ref, ...err } = useFormError<"amount">();
      return (
        <div ref={ref}>
          <Field label="Nama" defaultValue="Netflix" />
          <Field label="Nominal" error={err.at("amount")} onChange={() => err.clear()} />
          <button onClick={() => err.fail("Isi nominalnya dulu ya.", "amount")}>Simpan</button>
        </div>
      );
    }
    render(<Form />);
    fireEvent.click(screen.getByText("Simpan"));
    const field = screen.getByLabelText("Nominal");
    expect(document.activeElement).toBe(field);
    expect(document.getElementById(field.getAttribute("aria-describedby")!.split(" ").at(-1)!)?.textContent).toContain("Isi nominalnya");
    expect((screen.getByLabelText("Nama") as HTMLInputElement).value).toBe("Netflix");
    fireEvent.change(field, { target: { value: "5" } });
    expect(field.getAttribute("aria-invalid")).not.toBe("true");
  });
});

describe("The effect is visible before saving", () => {
  const sub: Subscription = { id: "aaaaaaaa", name: "Uji", amt: 65_000, cycle: "monthly", day: 5, start: "2026-12-25", cat: "c1" };
  const preview = (balance: number | null) => render(<ProjectionPreview sub={sub} others={[]} skips={{}} paid={new Map()} today="2026-12-25" balance={balance} />);
  it("New monthly subscription: cost per year, and the balance without and with it as text and two different lines", () => {
    const { container } = preview(1_000_000);
    expect(container.textContent).toContain("Setahun jadi Rp 780.000");
    expect(container.textContent).toContain("Rp 1.000.000 tanpa");
    expect(container.textContent).toContain("Rp 220.000 dengan");
    const lines = [...container.querySelectorAll("path")];
    expect(lines).toHaveLength(2);
    expect(lines[0].getAttribute("class")).not.toBe(lines[1].getAttribute("class"));
  });
  it("Balance unknown: only the cost per year", () => {
    const { container } = preview(null);
    expect(container.textContent).toBe("Setahun jadi Rp 780.000.");
  });
});
