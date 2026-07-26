"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { GoogleGenerativeAI } from "@google/generative-ai";

export async function createTransaction(data: {
  userCode: string;
  amount: number;
  category: string;
  type: string;
  note?: string;
}) {
  try {
    const newTx = await prisma.transaction.create({
      data: {
        userCode: data.userCode,
        amount: data.amount,
        category: data.category,
        type: data.type,
        note: data.note,
      },
    });
    
    revalidatePath("/");
    revalidatePath("/riwayat");
    revalidatePath("/ringkasan");
    
    return { success: true, transaction: newTx };
  } catch (error) {
    console.error("Failed to create transaction:", error);
    return { success: false, error: "Gagal menyimpan transaksi" };
  }
}

export async function updateTransaction(id: number, userCode: string, data: {
  amount: number;
  category: string;
  type: string;
  note?: string;
}) {
  try {
    const updated = await prisma.transaction.updateMany({
      where: { id, userCode },
      data: {
        amount: data.amount,
        category: data.category,
        type: data.type,
        note: data.note,
      },
    });

    if (updated.count === 0) {
      return { success: false, error: "Transaksi tidak ditemukan atau akses ditolak" };
    }
    
    revalidatePath("/");
    revalidatePath("/riwayat");
    revalidatePath("/ringkasan");
    
    return { success: true };
  } catch (error) {
    console.error("Failed to update transaction:", error);
    return { success: false, error: "Gagal mengupdate transaksi" };
  }
}

export async function getTransactions(userCode: string) {
  try {
    const transactions = await prisma.transaction.findMany({
      where: { userCode },
      orderBy: { createdAt: "desc" },
    });
    return { success: true, transactions };
  } catch (error) {
    console.error("Failed to fetch transactions:", error);
    return { success: false, transactions: [] };
  }
}

export async function deleteTransaction(id: number) {
  try {
    await prisma.transaction.delete({
      where: { id },
    });
    
    revalidatePath("/");
    revalidatePath("/riwayat");
    revalidatePath("/ringkasan");
    
    return { success: true };
  } catch (error) {
    console.error("Failed to delete transaction:", error);
    return { success: false, error: "Gagal menghapus transaksi" };
  }
}

export async function deleteAllTransactions(userCode: string) {
  try {
    await prisma.transaction.deleteMany({
      where: { userCode },
    });
    
    revalidatePath("/");
    revalidatePath("/riwayat");
    revalidatePath("/ringkasan");
    
    return { success: true };
  } catch (error) {
    console.error("Failed to delete all transactions:", error);
    return { success: false, error: "Gagal menghapus semua transaksi" };
  }
}

export async function updateProfile(userCode: string, geminiApiKey: string | null) {
  try {
    await prisma.user.upsert({
      where: { code: userCode },
      update: { geminiApiKey },
      create: { code: userCode, geminiApiKey },
    });
    return { success: true };
  } catch (error) {
    console.error("Failed to update profile:", error);
    return { success: false, error: "Gagal menyimpan profile" };
  }
}

export async function getProfile(userCode: string) {
  try {
    const user = await prisma.user.findUnique({
      where: { code: userCode },
    });
    return { success: true, user };
  } catch (error) {
    console.error("Failed to fetch profile:", error);
    return { success: false, user: null };
  }
}

export async function scanReceipt(userCode: string, base64Image: string, mimeType: string) {
  try {
    const user = await prisma.user.findUnique({ where: { code: userCode } });
    if (!user || !user.geminiApiKey) {
      return { success: false, error: "API Key Gemini belum diatur di halaman Profile" };
    }

    const genAI = new GoogleGenerativeAI(user.geminiApiKey);
    const model = genAI.getGenerativeModel({ model: "gemini-flash-latest" });

    const prompt = `Anda adalah asisten keuangan pintar. Tolong analisis gambar struk belanja ini.
Keluarkan respon HANYA dalam format JSON dengan struktur:
{
  "category": "MAKAN" | "TRANSPORT" | "BELANJA" | "TAGIHAN" | "HIBURAN" | "KESEHATAN" | "LAINNYA",
  "amount": angka total nominal (integer, tanpa titik/koma/Rp),
  "note": "nama merchant atau catatan singkat, opsional jika tidak jelas"
}`;

    const result = await model.generateContent([
      prompt,
      { inlineData: { data: base64Image, mimeType } }
    ]);
    
    const responseText = result.response.text();
    const jsonStr = responseText.replace(/```json/g, "").replace(/```/g, "").trim();
    const data = JSON.parse(jsonStr);

    return { success: true, data };
  } catch (error: any) {
    console.error("Failed to scan receipt:", error);
    return { success: false, error: error.message || "Gagal memindai struk" };
  }
}
