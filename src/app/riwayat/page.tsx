"use client";

import React, { useState, useEffect } from "react";
import { getTransactions, deleteTransaction, updateTransaction } from "@/app/actions";

export default function Riwayat() {
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const code = localStorage.getItem("app_passcode");
    if (code) {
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

  const toggleExpand = (id: number) => {
    setExpandedId(expandedId === id ? null : id);
  };

  const handleDelete = async (id: number, category: string) => {
    if (window.confirm(`Yakin ingin menghapus riwayat ${category}?`)) {
      const res = await deleteTransaction(id);
      if (res.success) {
        setTransactions(transactions.filter(t => t.id !== id));
      } else {
        alert(res.error || "Gagal menghapus");
      }
    }
  };

  const handleEdit = async (t: any) => {
    const newAmountStr = window.prompt(`Edit Nominal untuk ${t.category}:`, t.amount.toString());
    if (newAmountStr === null) return;
    
    const newAmount = parseInt(newAmountStr);
    if (!newAmount || newAmount <= 0) {
      alert("Nominal tidak valid!");
      return;
    }

    const code = localStorage.getItem("app_passcode");
    if (!code) return;

    const res = await updateTransaction(t.id, code, {
      amount: newAmount,
      category: t.category,
      type: t.type,
      note: t.note,
    });

    if (res.success) {
      setTransactions(transactions.map(item => item.id === t.id ? { ...item, amount: newAmount } : item));
    } else {
      alert(res.error || "Gagal mengedit transaksi");
    }
  };

  const formatCurrency = (amount: number, type: string) => {
    const formatted = new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
    
    return type === "income" ? `+${formatted}` : `-${formatted}`;
  };

  // Group by Date
  const groupedTransactions = transactions.reduce((acc, t) => {
    const dateStr = new Date(t.createdAt).toLocaleDateString("id-ID", {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    });
    if (!acc[dateStr]) acc[dateStr] = [];
    acc[dateStr].push(t);
    return acc;
  }, {} as Record<string, any[]>);

  return (
    <div className="riwayat-container">
      {/* Month Navigation */}
      <div className="month-nav">
        <button className="nav-arrow">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M15.41 16.59L10.83 12L15.41 7.41L14 6L8 12L14 18L15.41 16.59Z" fill="currentColor"/>
          </svg>
        </button>
        <h2 className="month-title">Jul 2026</h2>
        <button className="nav-arrow">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M8.59 16.59L13.17 12L8.59 7.41L10 6L16 12L10 18L8.59 16.59Z" fill="currentColor"/>
          </svg>
        </button>
      </div>

      {isLoading ? (
        <div style={{ textAlign: "center", padding: "40px", color: "var(--text-secondary)" }}>Memuat riwayat...</div>
      ) : Object.keys(groupedTransactions).length === 0 ? (
        <div style={{ textAlign: "center", padding: "40px", color: "var(--text-secondary)" }}>Belum ada riwayat transaksi.</div>
      ) : (
        (Object.entries(groupedTransactions) as [string, any[]][]).map(([date, items]) => (
          <div key={date} className="date-group">
            <h3 className="date-title">{date}</h3>
            <div className="transactions-card">
              {items.map((t) => (
                <div key={t.id} className="transaction-item-wrapper">
                  <div 
                    className="transaction-item"
                    onClick={() => toggleExpand(t.id)}
                  >
                    <div className="category-group">
                      <span className="category-name">{t.category}</span>
                      {t.note && (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" className={`chevron ${expandedId === t.id ? 'expanded' : ''}`}>
                          <path d="M7.41 8.59L12 13.17L16.59 8.59L18 10L12 16L6 10L7.41 8.59Z" fill="currentColor"/>
                        </svg>
                      )}
                    </div>
                    <div className="transaction-actions" onClick={(e) => e.stopPropagation()}>
                      <span className={`amount ${t.type === "income" ? "income" : "expense"}`}>
                        {formatCurrency(t.amount, t.type)}
                      </span>
                      <div className="action-buttons">
                        <button 
                          className="edit-btn"
                          onClick={() => handleEdit(t)}
                          aria-label="Edit"
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <path d="M3 17.25V21H6.75L17.81 9.94L14.06 6.19L3 17.25ZM20.71 7.04C21.1 6.65 21.1 6.02 20.71 5.63L18.37 3.29C17.98 2.9 17.35 2.9 16.96 3.29L15.13 5.12L18.88 8.87L20.71 7.04Z" fill="currentColor"/>
                          </svg>
                        </button>
                        <button 
                          className="delete-btn"
                          onClick={() => handleDelete(t.id, t.category)}
                          aria-label="Hapus"
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <path d="M19 6.41L17.59 5L12 10.59L6.41 5L5 6.41L10.59 12L5 17.59L6.41 19L12 13.41L17.59 19L19 17.59L13.41 12L19 6.41Z" fill="currentColor"/>
                          </svg>
                        </button>
                      </div>
                    </div>
                  </div>
                  {expandedId === t.id && t.note && (
                    <div className="transaction-note">
                      <span className="note-label">Catatan:</span> {t.note}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))
      )}

      <style jsx>{`
        .riwayat-container {
          padding: 20px;
          display: flex;
          flex-direction: column;
          gap: 24px;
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

        .date-title {
          font-family: var(--font-space-mono), monospace;
          font-size: 0.8rem;
          letter-spacing: 0.1em;
          color: var(--text-secondary);
          font-weight: 400;
          margin-bottom: 12px;
          text-transform: uppercase;
        }

        .transactions-card {
          display: flex;
          flex-direction: column;
          background-color: var(--bg-card);
          border: 1px solid var(--border-color);
          border-radius: var(--border-radius);
          padding: 8px 16px;
        }

        .transaction-item-wrapper {
          display: flex;
          flex-direction: column;
          border-bottom: 1px dashed var(--border-dashed);
        }

        .transaction-item-wrapper:last-child {
          border-bottom: none;
        }

        .transaction-item {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 12px 0;
          cursor: pointer;
        }

        .category-group {
          display: flex;
          align-items: center;
          gap: 6px;
        }

        .chevron {
          color: var(--text-secondary);
          transition: transform 0.2s;
        }

        .chevron.expanded {
          transform: rotate(180deg);
        }

        .transaction-note {
          padding: 0 12px 12px 12px;
          font-size: 0.85rem;
          color: var(--text-secondary);
          background-color: var(--bg-main);
          border-radius: 6px;
          margin-bottom: 12px;
        }

        .note-label {
          font-weight: 600;
          color: var(--text-primary);
        }

        .category-name {
          font-weight: 700;
          font-size: 0.95rem;
        }

        .transaction-actions {
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .amount {
          font-family: var(--font-space-mono), monospace;
          font-weight: 700;
          font-size: 0.95rem;
        }

        .income { color: var(--color-income); }
        .expense { color: var(--color-expense); }

        .action-buttons {
          display: flex;
          gap: 6px;
        }

        .edit-btn, .delete-btn {
          width: 26px;
          height: 26px;
          border-radius: 50%;
          border: 1px solid var(--border-color);
          display: flex;
          align-items: center;
          justify-content: center;
          color: var(--text-secondary);
          background-color: var(--bg-card);
          transition: background-color 0.2s;
        }

        .edit-btn:active, .delete-btn:active {
          background-color: var(--border-dashed);
        }
      `}</style>
    </div>
  );
}
