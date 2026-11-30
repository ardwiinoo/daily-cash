// Isi notifikasi: UMUM dan tanpa data pengguna (PRD 10). Tidak ada nama, nominal, atau kategori.
// Konstanta ini satu-satunya muatan yang pernah dikirim ke layanan push.

export const REMINDER_PAYLOAD = JSON.stringify({
  title: "Kas Harian",
  body: "Kas Harian: sudah catat pengeluaran hari ini?",
  url: "/",
});

export const TEST_PAYLOAD = JSON.stringify({
  title: "Kas Harian",
  body: "Ini notifikasi tes dari Kas Harian. Pengingat Anda berfungsi.",
  url: "/profil",
});
