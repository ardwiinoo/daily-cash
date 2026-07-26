"use client";

import React, { useState, useEffect } from "react";
import { getTransactions, deleteAllTransactions } from "@/app/actions";

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
  "Jul", "Agt", "Sep", "Okt", "Nov", "Des"
];

export default function Ringkasan() {
  const [showIncome, setShowIncome] = useState(false);
  const [showBalance, setShowBalance] = useState(false);
  
  const [transactions, setTransactions] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [userCode, setUserCode] = useState("");
  const [currentMonthIndex, setCurrentMonthIndex] = useState(new Date().getMonth());
  const [currentYear, setCurrentYear] = useState(new Date().getFullYear());

  useEffect(() => {
    const code = localStorage.getItem("app_passcode");
    if (code) {
      setUserCode(code);
      loadData(code);
    } else {
      setIsLoading(false);
    }
  }, []);

  const loadData = async (code: string) => {
    setIsLoading(true);
    const res = await getTransactions(code);
    if (res.success && res.transactions) {
      setTransactions(res.transactions);
    }
    setIsLoading(false);
  };

  const handleDeleteAll = async () => {
    if (window.confirm("YAKIN INGIN MENGHAPUS SEMUA DATA TRANSAKSI? Aksi ini tidak dapat dibatalkan!")) {
      if (userCode) {
        const res = await deleteAllTransactions(userCode);
        if (res.success) {
          setTransactions([]);
          alert("Semua data berhasil dihapus!");
        } else {
          alert("Gagal menghapus data.");
        }
      }
    }
  };

  // Aggregations
  let pemasukan = 0;
  let pengeluaran = 0;
  const categoryTotals: Record<string, number> = {};
  const dailyTotals: Record<string, number> = {};

  transactions.forEach((t) => {
    const date = new Date(t.createdAt);
    if (date.getMonth() === currentMonthIndex && date.getFullYear() === currentYear) {
      if (t.type === "income") {
        pemasukan += t.amount;
      } else {
        pengeluaran += t.amount;
        
        // Category Breakdown (Expense only)
        categoryTotals[t.category] = (categoryTotals[t.category] || 0) + t.amount;
        
        // Daily Breakdown (Expense only)
        const dateStr = date.toLocaleDateString("id-ID");
        dailyTotals[dateStr] = (dailyTotals[dateStr] || 0) + t.amount;
      }
    }
  });

  const saldo = pemasukan - pengeluaran;
  
  const categoryDetails = Object.keys(categoryTotals).map((cat) => ({
    name: cat,
    amount: categoryTotals[cat],
    percent: pengeluaran > 0 ? Math.round((categoryTotals[cat] / pengeluaran) * 100) : 0,
  })).sort((a, b) => b.amount - a.amount);

  const dailySummary = Object.keys(dailyTotals).map((date) => ({
    date,
    amount: dailyTotals[date],
  })).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  const grandTotal = pengeluaran;

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  };

  const handlePrevMonth = () => {
    if (currentMonthIndex === 0) {
      setCurrentMonthIndex(11);
      setCurrentYear((prev) => prev - 1);
    } else {
      setCurrentMonthIndex((prev) => prev - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonthIndex === 11) {
      setCurrentMonthIndex(0);
      setCurrentYear((prev) => prev + 1);
    } else {
      setCurrentMonthIndex((prev) => prev + 1);
    }
  };

  return (
    <div className="ringkasan-container">
      {/* Month Navigation */}
      <div className="month-nav">
        <button className="nav-arrow" onClick={handlePrevMonth}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M15.41 16.59L10.83 12L15.41 7.41L14 6L8 12L14 18L15.41 16.59Z" fill="currentColor"/>
          </svg>
        </button>
        <h2 className="month-title">{MONTHS[currentMonthIndex]} {currentYear}</h2>
        <button className="nav-arrow" onClick={handleNextMonth}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M8.59 16.59L13.17 12L8.59 7.41L10 6L16 12L10 18L8.59 16.59Z" fill="currentColor"/>
          </svg>
        </button>
      </div>

      {/* Summary Stats */}
      <div className="stats-grid">
        <div className="stat-card" onClick={() => setShowIncome(!showIncome)}>
          <div className="stat-label-row">
            <span className="stat-label">PEMASUKAN</span>
            {showIncome ? (
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="eye-icon">
                <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>
              </svg>
            ) : (
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="eye-icon">
                <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/>
              </svg>
            )}
          </div>
          <span className="stat-value income">
            {showIncome ? formatCurrency(pemasukan) : "Rp •••••"}
          </span>
        </div>
        <div className="stat-card">
          <div className="stat-label-row">
            <span className="stat-label">PENGELUARAN</span>
          </div>
          <span className="stat-value expense">{formatCurrency(pengeluaran)}</span>
        </div>
        <div className="stat-card" onClick={() => setShowBalance(!showBalance)}>
          <div className="stat-label-row">
            <span className="stat-label">SALDO</span>
            {showBalance ? (
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="eye-icon">
                <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>
              </svg>
            ) : (
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="eye-icon">
                <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/>
              </svg>
            )}
          </div>
          <span className="stat-value balance">
            {showBalance ? formatCurrency(saldo) : "Rp •••••"}
          </span>
        </div>
      </div>

      {/* Highlight Box */}
      <div className="highlight-box">
        Paling boros bulan ini: <strong>MAKAN</strong> — {formatCurrency(50000)} (71% dari total pengeluaran).
      </div>

      {/* Rincian Title */}
      <h3 className="section-title">RINCIAN PENGELUARAN PER KATEGORI</h3>

      {/* Category Breakdown */}
      <div className="category-breakdown">
        {categoryDetails.map((item) => (
          <div key={item.name} className="breakdown-item">
            <div className="breakdown-bar" style={{ width: `${item.percent}%` }}></div>
            <div className="breakdown-content">
              <span className="breakdown-name">{item.name}</span>
              <div className="breakdown-values">
                <span className="breakdown-percent">{item.percent}%</span>
                <span className="breakdown-amount">{formatCurrency(item.amount)}</span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Ringkasan Harian */}
      <h3 className="section-title">RINGKASAN HARIAN</h3>
      <div className="daily-summary">
        {dailySummary.map((item, idx) => (
          <div key={idx} className="daily-item">
            <span className="daily-date">{item.date}</span>
            <span className="daily-amount expense">{formatCurrency(item.amount)}</span>
          </div>
        ))}
        <div className="daily-total">
          <span className="daily-date font-bold">Grand Total</span>
          <span className="daily-amount-total expense">{formatCurrency(grandTotal)}</span>
        </div>
      </div>

      <button className="delete-all-btn" onClick={handleDeleteAll}>Hapus semua data</button>

      <style jsx>{`
        .ringkasan-container {
          padding: 20px;
          display: flex;
          flex-direction: column;
          gap: 20px;
        }

        .month-nav {
          display: flex;
          justify-content: center;
          align-items: center;
          gap: 20px;
        }

        .nav-arrow {
          width: 36px;
          height: 36px;
          border-radius: 50%;
          border: 1px solid var(--border-color);
          display: flex;
          align-items: center;
          justify-content: center;
          color: var(--text-secondary);
          background-color: var(--bg-card);
          transition: background-color 0.2s;
        }

        .nav-arrow:active {
          background-color: var(--bg-button);
        }

        .month-title {
          font-family: var(--font-space-mono), monospace;
          font-size: 1.1rem;
          color: var(--text-primary);
          width: 120px;
          text-align: center;
        }

        .stats-grid {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 10px;
          width: 100%;
        }

        .stat-card {
          background-color: var(--bg-card);
          border: 1px solid var(--border-color);
          border-radius: var(--border-radius);
          padding: 12px 4px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 6px;
          text-align: center;
          cursor: pointer;
          transition: background-color 0.2s;
          min-width: 0; /* Prevents flex/grid blowout */
        }

        .stat-card:active {
          background-color: var(--bg-button);
        }

        .stat-label-row {
          display: flex;
          align-items: center;
          gap: 4px;
        }

        .eye-icon {
          color: var(--text-secondary);
        }

        .stat-label {
          font-family: var(--font-space-mono), monospace;
          font-size: 0.55rem;
          color: var(--text-secondary);
          letter-spacing: 0.05em;
        }

        .stat-value {
          font-family: var(--font-space-mono), monospace;
          font-size: 0.8rem;
          font-weight: 700;
          word-break: break-all;
          line-height: 1.2;
        }

        .income { color: var(--color-income); }
        .expense { color: var(--color-expense); }
        .balance { color: var(--color-income); }

        .highlight-box {
          background-color: #F8EAEA;
          border: 1px solid #A74438;
          border-radius: var(--border-radius);
          padding: 16px;
          font-size: 0.9rem;
          line-height: 1.4;
          color: var(--text-primary);
        }

        .section-title {
          font-family: var(--font-space-mono), monospace;
          font-size: 0.8rem;
          letter-spacing: 0.1em;
          color: var(--text-secondary);
          margin-top: 10px;
        }

        .category-breakdown {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        .breakdown-item {
          position: relative;
          background-color: var(--bg-card);
          border: 1px solid var(--border-color);
          border-radius: var(--border-radius);
          overflow: hidden;
          height: 44px;
        }

        .breakdown-bar {
          position: absolute;
          left: 0;
          top: 0;
          bottom: 0;
          background-color: #EFE4DA;
          z-index: 1;
        }

        .breakdown-content {
          position: relative;
          z-index: 2;
          display: flex;
          justify-content: space-between;
          align-items: center;
          height: 100%;
          padding: 0 16px;
        }

        .breakdown-name {
          font-weight: 700;
          font-size: 0.85rem;
        }

        .breakdown-values {
          display: flex;
          gap: 12px;
          font-size: 0.85rem;
          font-family: var(--font-space-mono), monospace;
          color: var(--text-secondary);
        }

        .daily-summary {
          display: flex;
          flex-direction: column;
          background-color: var(--bg-card);
          border: 1px solid var(--border-color);
          border-radius: var(--border-radius);
          padding: 16px;
          gap: 12px;
        }

        .daily-item {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding-bottom: 8px;
          border-bottom: 1px dashed var(--border-dashed);
        }

        .daily-total {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding-top: 8px;
          font-weight: 700;
        }

        .daily-date {
          font-family: var(--font-space-mono), monospace;
          font-size: 0.85rem;
          color: var(--text-secondary);
        }
        
        .font-bold {
          font-weight: 700;
          color: var(--text-primary);
        }

        .daily-amount {
          font-family: var(--font-space-mono), monospace;
          font-size: 0.85rem;
          font-weight: 600;
        }

        .daily-amount-total {
          font-family: var(--font-space-mono), monospace;
          font-size: 1rem;
          font-weight: 700;
        }

        .delete-all-btn {
          margin-top: 20px;
          padding: 16px;
          border: 1px dashed var(--border-color);
          border-radius: var(--border-radius);
          color: var(--text-secondary);
          font-size: 0.9rem;
          background-color: transparent;
        }
      `}</style>
    </div>
  );
}
