/**
 * The icons a category can have. `key` is stored in people's vaults: never rename or remove one after a release.
 * `words` are what a person may type; the first name that fits a category's name also becomes its default icon.
 * After changing this list run `npm run icons:shapes`.
 */
export type IconInfo = { key: string; name: string; words: string };

const g = (group: string, rows: [string, string, string][]) => ({ group, icons: rows.map(([key, name, words]): IconInfo => ({ key, name, words })) });

export const ICON_GROUPS = [
  g("Makan dan minum", [
    ["utensils", "Alat makan", "makan restoran warung sarapan siang malam kuliner"],
    ["coffee", "Cangkir kopi", "kopi teh ngopi kafe minum"],
    ["cup-soda", "Minuman dingin", "minuman es boba jus soda"],
    ["pizza", "Pizza", "jajan cepat saji"],
    ["sandwich", "Roti lapis", "roti bekal burger"],
    ["soup", "Mangkuk sup", "bakso mie soto sup"],
    ["cake-slice", "Kue", "kue ulang tahun dessert"],
    ["ice-cream-cone", "Es krim", "es krim camilan snack"],
    ["cooking-pot", "Panci", "masak dapur"],
    ["apple", "Buah", "buah apel sayur"],
    ["fish", "Ikan", "ikan lauk seafood"],
    ["wheat", "Beras", "beras sembako gandum"],
    ["milk", "Susu", "susu bayi"],
  ]),
  g("Belanja", [
    ["shopping-basket", "Keranjang belanja", "belanja pasar bulanan"],
    ["shopping-cart", "Troli", "supermarket swalayan troli"],
    ["shopping-bag", "Tas belanja", "mal online olshop paket"],
    ["store", "Toko", "toko warung kios usaha"],
    ["shirt", "Baju", "baju pakaian kaos fashion laundry"],
    ["gem", "Permata", "perhiasan emas aksesori"],
    ["scissors", "Gunting", "cukur potong rambut salon jahit"],
    ["sparkles", "Kilau", "kecantikan skincare kosmetik perawatan"],
    ["package", "Paket", "ongkir kirim barang paket"],
  ]),
  g("Perjalanan", [
    ["bus", "Bus", "transport transportasi angkot ongkos bus"],
    ["car", "Mobil", "mobil taksi grab gocar"],
    ["bike", "Sepeda", "sepeda ojek motor gojek"],
    ["train-front", "Kereta", "kereta krl mrt lrt"],
    ["plane", "Pesawat", "pesawat liburan jalan-jalan mudik"],
    ["ship", "Kapal", "kapal feri"],
    ["fuel", "Pompa bensin", "bensin bbm pertalite solar spbu"],
    ["square-parking", "Parkir", "parkir tol"],
    ["map-pin", "Lokasi", "wisata lokasi tempat"],
    ["wrench", "Kunci pas", "bengkel servis perbaikan reparasi"],
  ]),
  g("Rumah", [
    ["house", "Rumah", "rumah kos kontrakan sewa kpr"],
    ["bed-double", "Tempat tidur", "hotel menginap kasur"],
    ["sofa", "Sofa", "perabot furnitur mebel"],
    ["lamp", "Lampu", "lampu elektronik"],
    ["hammer", "Palu", "renovasi tukang bangunan"],
    ["washing-machine", "Mesin cuci", "cuci laundry"],
    ["key-round", "Kunci", "kunci deposit"],
  ]),
  g("Tagihan", [
    ["receipt", "Struk", "tagihan bon struk iuran pajak"],
    ["zap", "Petir", "listrik pln token"],
    ["droplets", "Tetes air", "air pdam galon"],
    ["flame", "Api", "gas elpiji"],
    ["wifi", "Wifi", "internet wifi indihome"],
    ["smartphone", "Ponsel", "pulsa paket data hp ponsel"],
    ["phone", "Telepon", "telepon"],
    ["tv", "Televisi", "tv langganan streaming netflix"],
    ["credit-card", "Kartu", "kartu kredit cicilan paylater"],
    ["file-text", "Berkas", "dokumen surat administrasi"],
    ["shield-check", "Perisai", "asuransi bpjs"],
  ]),
  g("Uang", [
    ["wallet", "Dompet", "gaji dompet upah"],
    ["banknote", "Uang kertas", "uang tunai bonus thr masuk"],
    ["piggy-bank", "Celengan", "tabungan nabung celengan"],
    ["coins", "Koin", "koin receh kembalian"],
    ["landmark", "Bank", "bank pajak transfer"],
    ["trending-up", "Naik", "investasi saham reksadana untung"],
    ["briefcase", "Tas kerja", "kerja proyek freelance bisnis"],
    ["hand-coins", "Tangan dan koin", "utang piutang pinjaman bayar"],
    ["percent", "Persen", "diskon bunga komisi"],
  ]),
  g("Kesehatan dan keluarga", [
    ["heart-pulse", "Detak jantung", "kesehatan sehat"],
    ["pill", "Obat", "obat apotek vitamin"],
    ["stethoscope", "Stetoskop", "dokter periksa klinik"],
    ["hospital", "Rumah sakit", "rumah sakit"],
    ["dumbbell", "Barbel", "olahraga gym fitness"],
    ["baby", "Bayi", "bayi anak popok"],
    ["users", "Keluarga", "keluarga orang tua teman"],
    ["heart", "Hati", "pasangan pacar cinta"],
    ["paw-print", "Jejak hewan", "hewan kucing anjing peliharaan"],
    ["glasses", "Kacamata", "kacamata mata"],
  ]),
  g("Belajar dan hiburan", [
    ["graduation-cap", "Topi wisuda", "sekolah kuliah pendidikan spp les"],
    ["book-open", "Buku", "buku kursus baca"],
    ["pencil", "Pensil", "alat tulis"],
    ["laptop", "Laptop", "laptop komputer aplikasi software"],
    ["gamepad-2", "Gim", "hiburan game gim main"],
    ["film", "Film", "film bioskop nonton"],
    ["music", "Musik", "musik lagu konser spotify"],
    ["ticket", "Tiket", "tiket acara"],
    ["camera", "Kamera", "kamera foto"],
    ["palette", "Palet", "hobi seni lukis"],
    ["trophy", "Piala", "lomba hadiah juara"],
    ["tent", "Tenda", "kemah gunung alam"],
  ]),
  g("AI dan digital", [
    ["bot", "Robot", "ai robot asisten chatbot chatgpt openai claude gemini copilot"],
    ["brain-circuit", "Otak digital", "ai otak pintar model"],
    ["wand-sparkles", "Tongkat ajaib", "ai ajaib otomatis gambar midjourney"],
    ["cpu", "Chip", "chip prosesor server hosting vps"],
    ["message-square-text", "Gelembung obrolan", "obrolan chat pesan"],
    ["code", "Kode", "kode program ngoding domain cursor"],
  ]),
  g("Lainnya", [
    ["gift", "Kado", "kado hadiah kondangan pernikahan"],
    ["hand-heart", "Berbagi", "sedekah zakat infak donasi amal sosial"],
    ["moon-star", "Bulan bintang", "ramadan lebaran masjid ibadah"],
    ["church", "Gereja", "gereja persembahan"],
    ["leaf", "Daun", "tanaman kebun"],
    ["flower-2", "Bunga", "bunga"],
    ["sun", "Matahari", "harian liburan pantai"],
    ["star", "Bintang", "favorit istimewa"],
    ["circle-ellipsis", "Titik tiga", "lainnya lain-lain macam"],
    ["tag", "Label", "label umum"],
  ]),
];

export const ICONS: IconInfo[] = ICON_GROUPS.flatMap((x) => x.icons);
export const FALLBACK_ICON = "tag";

const plain = (s: string) => s.trim().toLocaleLowerCase("id-ID");

/** Groups that still have a match. Every typed word has to match the beginning of a word. An empty search shows all. */
export function searchIcons(query: string): typeof ICON_GROUPS {
  const wanted = plain(query).split(/\s+/).filter(Boolean);
  const fits = (i: IconInfo) => {
    const words = plain(`${i.name} ${i.words}`).split(/\s+/);
    return wanted.every((w) => words.some((x) => x.startsWith(w)));
  };
  return ICON_GROUPS.map((x) => ({ ...x, icons: x.icons.filter(fits) })).filter((x) => x.icons.length > 0);
}

const ROBOT = ICONS.find((i) => i.key === "bot")!;

/**
 * The icon for a category without a chosen one: the first whose words contain a word of the name. AI wins over the
 * words around it, as in "Langganan AI".
 */
export function defaultIcon(name: string): string {
  const words = plain(name).split(/[^\p{L}\p{N}]+/u).filter((x) => x.length > 1);
  if (words.some((w) => ROBOT.words.split(" ").includes(w))) return ROBOT.key;
  for (const w of words) {
    const hit = ICONS.find((i) => plain(i.words).split(/\s+/).includes(w));
    if (hit) return hit.key;
  }
  return FALLBACK_ICON;
}

const KEYS = new Set(ICONS.map((i) => i.key));
/** The icon to draw for a category; an unknown stored name shows the default and is left as it is in the vault. */
export const iconFor = (c: { name: string; icon?: unknown }): string => (typeof c.icon === "string" && KEYS.has(c.icon) ? c.icon : defaultIcon(c.name));
