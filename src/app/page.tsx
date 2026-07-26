"use client";

import React, { useState, useEffect, useRef } from "react";
import { createTransaction, getTransactions, scanReceipt } from "@/app/actions";

type TransactionType = "PENGELUARAN" | "PEMASUKAN";

const EXPENSE_CATEGORIES = ["MAKAN", "TRANSPORT", "BELANJA", "TAGIHAN", "HIBURAN", "KESEHATAN", "LAINNYA"];
const INCOME_CATEGORIES = ["GAJI", "BONUS", "FREELANCE", "HADIAH", "LAINNYA"];

export default function Home() {
  const [type, setType] = useState<TransactionType>("PENGELUARAN");
  const [amount, setAmount] = useState<string>("0");
  const [category, setCategory] = useState<string>("MAKAN");
  const [note, setNote] = useState<string>("");
  const [isScanning, setIsScanning] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const categories = type === "PENGELUARAN" ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;

  // Format the display amount
  const displayAmount = new Intl.NumberFormat("id-ID").format(parseInt(amount) || 0);

  const handleNumpadClick = (val: string) => {
    if (val === "backspace") {
      setAmount((prev) => prev.length > 1 ? prev.slice(0, -1) : "0");
    } else if (val === "000") {
      setAmount((prev) => prev === "0" ? "0" : prev + "000");
    } else {
      setAmount((prev) => prev === "0" ? val : prev + val);
    }
  };

  const [isSaving, setIsSaving] = useState(false);
  const [todayHistory, setTodayHistory] = useState<any[]>([]);
  const [userCode, setUserCode] = useState("");

  useEffect(() => {
    const code = localStorage.getItem("app_passcode");
    if (code) {
      setUserCode(code);
      loadHistory(code);
    }
  }, []);

  const loadHistory = async (code: string) => {
    const res = await getTransactions(code);
    if (res.success && res.transactions) {
      const today = new Date().toDateString();
      const filtered = res.transactions.filter((t: any) => new Date(t.createdAt).toDateString() === today);
      setTodayHistory(filtered);
    }
  };

  const handleSave = async () => {
    if (!userCode) {
      alert("Silakan buka halaman Profile terlebih dahulu untuk membuat Secret Passcode otomatis!");
      return;
    }
    const numAmount = parseInt(amount);
    if (!numAmount || numAmount <= 0) {
      alert("Masukkan nominal yang valid!");
      return;
    }

    setIsSaving(true);
    const res = await createTransaction({
      userCode,
      amount: numAmount,
      category,
      type: type === "PEMASUKAN" ? "income" : "expense",
      note,
    });

    setIsSaving(false);
    if (res.success) {
      setAmount("0");
      setNote("");
      loadHistory(userCode);
    } else {
      alert(res.error || "Terjadi kesalahan saat menyimpan");
    }
  };

  const handleAIUpload = () => {
    if (!userCode) {
      alert("Silakan buka halaman Profile terlebih dahulu!");
      return;
    }
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 4 * 1024 * 1024) {
      alert("Ukuran gambar terlalu besar! Maksimal 4MB.");
      return;
    }

    setIsScanning(true);
    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64Data = (reader.result as string).split(",")[1];
        
        const res = await scanReceipt(userCode, base64Data, file.type);
        if (res.success && res.data) {
          setType("PENGELUARAN");
          setAmount(res.data.amount ? res.data.amount.toString() : "0");
          if (EXPENSE_CATEGORIES.includes(res.data.category)) {
            setCategory(res.data.category);
          } else {
            setCategory("LAINNYA");
          }
          setNote(res.data.note || "");
        } else {
          alert(res.error || "Gagal memindai struk. Pastikan API Key benar dan kuota tersedia.");
        }
        setIsScanning(false);
      };
      reader.readAsDataURL(file);
    } catch (err) {
      alert("Terjadi kesalahan saat memproses gambar.");
      setIsScanning(false);
    }
    
    // Reset file input
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return (
    <div className="catat-container">
      {/* Type Toggle */}
      <div className="type-toggle">
        <button 
          className={`toggle-btn ${type === "PENGELUARAN" ? "active-expense" : ""}`}
          onClick={() => {
            setType("PENGELUARAN");
            setCategory(EXPENSE_CATEGORIES[0]);
          }}
        >
          PENGELUARAN
        </button>
        <button 
          className={`toggle-btn ${type === "PEMASUKAN" ? "active-income" : ""}`}
          onClick={() => {
            setType("PEMASUKAN");
            setCategory(INCOME_CATEGORIES[0]);
          }}
        >
          PEMASUKAN
        </button>
      </div>

      {/* Amount Display */}
      <div className="amount-display">
        <span className="currency">Rp</span>
        <span className="amount">{displayAmount}</span>
      </div>

      {/* Categories */}
      <div className="categories-scroll no-scrollbar">
        {categories.map((cat) => (
          <button 
            key={cat} 
            className={`category-pill ${category === cat ? "active" : ""}`}
            onClick={() => setCategory(cat)}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Note Input */}
      <div className="note-container">
        <input 
          type="text" 
          placeholder="catatan (opsional)" 
          className="note-input"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>

      {/* AI Scan Button */}
      <div className="ai-scan-container">
        <input 
          type="file" 
          accept="image/*" 
          capture="environment" 
          ref={fileInputRef} 
          style={{ display: "none" }} 
          onChange={handleFileChange} 
        />
        <button className="ai-scan-btn" onClick={handleAIUpload} disabled={isScanning}>
          {isScanning ? (
            "MEMINDAI..."
          ) : (
            <>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M19 3H5C3.89543 3 3 3.89543 3 5V19C3 20.1046 3.89543 21 5 21H19C20.1046 21 21 20.1046 21 19V5C21 3.89543 20.1046 3 19 3Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                <path d="M8.5 10C9.32843 10 10 9.32843 10 8.5C10 7.67157 9.32843 7 8.5 7C7.67157 7 7 7.67157 7 8.5C7 9.32843 7.67157 10 8.5 10Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                <path d="M21 15L16 10L5 21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
              Scan Struk (AI)
            </>
          )}
        </button>
      </div>

      {/* Numpad */}
      <div className="numpad-container">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "000", "0", "backspace"].map((val) => (
          <button 
            key={val} 
            className="numpad-btn"
            onClick={() => handleNumpadClick(val)}
          >
            {val === "backspace" ? (
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M22 3H7C6.31 3 5.77 3.35 5.41 3.88L0 12L5.41 20.11C5.77 20.64 6.31 21 7 21H22C23.1 21 24 20.1 24 19V5C24 3.9 23.1 3 22 3ZM19 15.59L17.59 17L14 13.41L10.41 17L9 15.59L12.59 12L9 8.41L10.41 7L14 10.59L17.59 7L19 8.41L15.41 12L19 15.59Z" fill="currentColor"/>
              </svg>
            ) : val}
          </button>
        ))}
      </div>

      <button className="save-btn" onClick={handleSave} disabled={isSaving}>
        {isSaving ? "MENYIMPAN..." : "SIMPAN"}
      </button>

      {/* Today's History */}
      <div className="today-history">
        <div className="history-header">
          <span className="history-title">STRUK HARI INI</span>
          <span className="history-date">Hari ini</span>
        </div>
        
        <div className="history-list">
          {todayHistory.length === 0 ? (
            <div style={{ textAlign: "center", fontSize: "0.85rem", color: "var(--text-secondary)", padding: "10px 0" }}>
              Belum ada transaksi hari ini
            </div>
          ) : (
            todayHistory.map((t) => (
              <div key={t.id} className="history-item">
                <span className="history-cat">{t.category}</span>
                <span className={`history-val ${t.type}`}>
                  {t.type === "income" ? "+" : "-"}Rp {new Intl.NumberFormat("id-ID").format(t.amount)}
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      <style jsx>{`
        .catat-container {
          padding: 20px;
          display: flex;
          flex-direction: column;
          gap: 20px;
        }

        .type-toggle {
          display: flex;
          gap: 12px;
        }

        .toggle-btn {
          flex: 1;
          padding: 12px;
          border-radius: var(--border-radius);
          border: 1px solid var(--border-color);
          background-color: var(--bg-card);
          color: var(--text-secondary);
          font-weight: 600;
          font-size: 0.9rem;
          transition: all 0.2s;
        }

        .toggle-btn.active-expense {
          background-color: #F8EAEA;
          color: var(--color-expense);
          border-color: #F0D4D4;
        }

        .toggle-btn.active-income {
          background-color: #E8F3F1;
          color: var(--color-income);
          border-color: #CBE4E0;
        }

        .amount-display {
          display: flex;
          justify-content: center;
          align-items: baseline;
          gap: 8px;
          padding: 10px 0;
        }

        .currency {
          font-size: 1.25rem;
          font-weight: 700;
          color: var(--text-secondary);
        }

        .amount {
          font-size: 3.5rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .categories-scroll {
          display: flex;
          gap: 10px;
          overflow-x: auto;
          padding-bottom: 4px;
        }

        .category-pill {
          white-space: nowrap;
          padding: 8px 16px;
          border-radius: 20px;
          border: 1px solid var(--border-color);
          background-color: var(--bg-card);
          color: var(--text-secondary);
          font-size: 0.85rem;
          font-weight: 600;
          transition: all 0.2s;
        }

        .category-pill.active {
          background-color: var(--bg-dark);
          color: var(--text-light);
          border-color: var(--bg-dark);
        }

        .note-container {
          width: 100%;
        }

        .note-input {
          width: 100%;
          padding: 16px;
          border-radius: var(--border-radius);
          border: 1px solid var(--border-color);
          background-color: var(--bg-card);
          color: var(--text-primary);
          font-size: 1rem;
          outline: none;
        }

        .note-input::placeholder {
          color: var(--text-secondary);
        }
        
        .note-input:focus {
          border-color: var(--text-secondary);
        }

        .ai-scan-container {
          display: flex;
          justify-content: center;
          margin-top: -10px;
        }

        .ai-scan-btn {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 100%;
          gap: 8px;
          font-size: 0.9rem;
          font-weight: 600;
          color: var(--color-income);
          padding: 12px;
          background-color: #E8F3F1;
          border: 1px dashed var(--color-income);
          border-radius: var(--border-radius);
          cursor: pointer;
          transition: background-color 0.2s;
        }

        .ai-scan-btn:active {
          background-color: #CBE4E0;
        }

        .numpad-container {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 12px;
        }

        .numpad-btn {
          background-color: var(--bg-button);
          border: 1px solid var(--border-color);
          border-radius: var(--border-radius);
          padding: 18px 0;
          font-size: 1.25rem;
          font-weight: 500;
          font-family: var(--font-space-mono), monospace;
          color: var(--text-primary);
          display: flex;
          align-items: center;
          justify-content: center;
          transition: background-color 0.1s;
        }

        .numpad-btn:active {
          background-color: var(--bg-button-active);
        }

        .save-btn {
          width: 100%;
          padding: 18px;
          border-radius: var(--border-radius);
          background-color: var(--bg-dark);
          color: var(--text-light);
          font-size: 1.1rem;
          font-weight: 700;
          letter-spacing: 0.05em;
          margin-top: 10px;
          transition: transform 0.1s, opacity 0.2s;
        }

        .save-btn:active:not(:disabled) {
          transform: scale(0.98);
          opacity: 0.9;
        }

        .save-btn:disabled {
          background-color: var(--text-secondary);
          cursor: not-allowed;
          opacity: 0.7;
        }

        .today-history {
          margin-top: 20px;
          border-top: 1px dashed var(--border-dashed);
          padding-top: 20px;
        }

        .history-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 16px;
        }

        .history-title {
          font-family: var(--font-space-mono), monospace;
          font-size: 0.75rem;
          letter-spacing: 0.1em;
          color: var(--text-secondary);
        }

        .history-date {
          font-family: var(--font-space-mono), monospace;
          font-size: 0.8rem;
          color: var(--text-secondary);
        }

        .history-list {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        .history-item {
          display: flex;
          justify-content: space-between;
          align-items: center;
        }

        .history-cat {
          font-size: 0.95rem;
          font-weight: 600;
        }

        .history-val {
          font-family: var(--font-space-mono), monospace;
          font-size: 0.95rem;
          font-weight: 700;
        }

        .expense {
          color: var(--color-expense);
        }

        .income {
          color: var(--color-income);
        }
      `}</style>
    </div>
  );
}
