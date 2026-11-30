/** Sapaan menurut jam perangkat (PRD 8.2): pagi 04:00-10:59, siang 11:00-14:59, sore 15:00-17:59, malam 18:00-03:59. */
export function partOfDay(hour: number): "pagi" | "siang" | "sore" | "malam" {
  if (hour >= 4 && hour < 11) return "pagi";
  if (hour >= 11 && hour < 15) return "siang";
  if (hour >= 15 && hour < 18) return "sore";
  return "malam";
}

export function greeting(hour: number, name: string): string {
  const n = name.trim();
  return `Selamat ${partOfDay(hour)}${n ? `, ${n}` : ""}`;
}
