"use client";

import type { NumpadKey } from "@/lib/domain/money";

const KEYS: NumpadKey[] = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "000", "0", "back"];

export default function Numpad({ onKey }: { onKey: (k: NumpadKey) => void }) {
  return (
    <div className="dc-numpad" role="group" aria-label="Papan angka">
      {KEYS.map((k) => (
        <button key={k} type="button" className="dc-key" data-testid={`key-${k}`} aria-label={k === "back" ? "Hapus satu angka" : k} onClick={() => onKey(k)}>
          {k === "back" ? "⌫" : k}
        </button>
      ))}
    </div>
  );
}
