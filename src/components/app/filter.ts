/** What narrows Riwayat besides the search text and the kind of entry. Empty strings mean "not set". */
export type Filter = { cat: string; from: string; to: string };
export const NO_FILTER: Filter = { cat: "", from: "", to: "" };
