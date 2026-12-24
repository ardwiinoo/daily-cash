/** Hour is 0..23 local time, passed in. 04-10 pagi, 11-14 siang, 15-17 sore, otherwise malam. */
export function greeting(hour: number, name = ""): string {
  const word = hour >= 4 && hour <= 10 ? "pagi" : hour >= 11 && hour <= 14 ? "siang" : hour >= 15 && hour <= 17 ? "sore" : "malam";
  const who = name.trim();
  return who ? `Selamat ${word}, ${who}` : `Selamat ${word}`;
}
