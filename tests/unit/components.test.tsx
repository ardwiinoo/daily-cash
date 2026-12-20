import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { Field } from "@/components/Field";
import { TabBar, TABS } from "@/components/TabBar";

afterEach(cleanup);

describe("Accessible base components", () => {
  it("Button defaults to type=button and can be disabled", () => {
    render(<Button disabled>Simpan</Button>);
    const b = screen.getByRole("button", { name: "Simpan" });
    expect(b).toHaveProperty("type", "button");
    expect(b).toHaveProperty("disabled", true);
  });

  it("Chip is a static label without onClick and a toggle button with it", () => {
    const { rerender } = render(<Chip tone="mint">Gaji</Chip>);
    expect(screen.queryByRole("button")).toBeNull();
    rerender(
      <Chip tone="mint" onClick={() => undefined} pressed>
        Gaji
      </Chip>,
    );
    expect(screen.getByRole("button", { name: "Gaji" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("Field links label, hint, and error to the input", () => {
    render(<Field label="Nominal" hint="Dalam rupiah" error="Isi dulu, ya." />);
    const input = screen.getByLabelText("Nominal");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const described = (input.getAttribute("aria-describedby") ?? "").split(" ");
    expect(described).toHaveLength(2);
    for (const id of described) expect(document.getElementById(id)?.textContent).toBeTruthy();
  });

  it("Field without error has no aria-invalid", () => {
    render(<Field label="Catatan" />);
    expect(screen.getByLabelText("Catatan").getAttribute("aria-invalid")).toBeNull();
  });
});

describe("Five tabs", () => {
  it("renders the five tabs in order with a label and an icon each", () => {
    render(<TabBar current="/" />);
    const links = screen.getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual(["Catat", "Ringkasan", "Riwayat", "Langganan", "Profil"]);
    expect(TABS).toHaveLength(5);
    for (const l of links) expect(l.querySelector("svg[aria-hidden='true']")).not.toBeNull();
  });

  it("marks only the active tab with aria-current=page", () => {
    render(<TabBar current="/langganan" />);
    const current = screen.getAllByRole("link").filter((l) => l.getAttribute("aria-current") === "page");
    expect(current.map((l) => l.textContent)).toEqual(["Langganan"]);
  });

  it("marks Catat only on the root path", () => {
    render(<TabBar current="/" />);
    const current = screen.getAllByRole("link").filter((l) => l.getAttribute("aria-current") === "page");
    expect(current.map((l) => l.textContent)).toEqual(["Catat"]);
  });

  it("has a labelled navigation landmark", () => {
    render(<TabBar current="/" />);
    expect(screen.getByRole("navigation", { name: "Navigasi utama" })).toBeTruthy();
  });
});
