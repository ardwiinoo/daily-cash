import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CatatSkeleton, LanggananSkeleton, ProfilSkeleton, RingkasanSkeleton, RiwayatSkeleton } from "@/components/app/Skeletons";
import type { Http } from "@/lib/client/ctx";
import { fetchRange } from "@/lib/client/entries";

afterEach(cleanup);

describe("Loading is announced, not drawn", () => {
  for (const [name, Skeleton] of Object.entries({ Catat: CatatSkeleton, Riwayat: RiwayatSkeleton, Ringkasan: RingkasanSkeleton, Langganan: LanggananSkeleton, Profil: ProfilSkeleton })) {
    it(`${name}: busy region, one status text, a title, hidden shapes, and nothing to focus but the late rescue link`, () => {
      render(<Skeleton />);
      expect(screen.getByRole("main").getAttribute("aria-busy")).toBe("true");
      expect(screen.getAllByRole("status").map((e) => e.textContent)).toEqual(["Sedang memuat"]);
      expect(screen.getByRole("heading", { level: 1 }).textContent).toContain(name);
      const focusable = [...document.querySelectorAll("a, button, input, select, [tabindex]")];
      expect(focusable.map((e) => e.textContent)).toEqual(["Coba lagi"]);
      for (const el of document.querySelectorAll('[class*="shape"]')) expect(el.closest('[aria-hidden="true"]')).not.toBeNull();
      expect(document.body.textContent).not.toMatch(/menyiapkan|Memuat/);
    });
  }
});

describe("Skeletons always end", () => {
  it("A read for a screen is given up after 10 seconds and reported as no connection", async () => {
    vi.useFakeTimers();
    try {
      const http = (() => new Promise(() => undefined)) as unknown as Http;
      let result: unknown;
      void fetchRange({ http, key: {} as CryptoKey, userId: "u" }).then((r) => (result = r));
      await vi.advanceTimersByTimeAsync(9_900);
      expect(result).toBeUndefined();
      await vi.advanceTimersByTimeAsync(200);
      expect(result).toEqual({ ok: false, reason: "network" });
    } finally {
      vi.useRealTimers();
    }
  });
});
