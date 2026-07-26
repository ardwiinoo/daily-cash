"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { getProfile, updateProfile, getTransactions } from "@/app/actions";

export default function Profile() {
  const [passcode, setPasscode] = useState("");
  const [geminiKey, setGeminiKey] = useState("");
  const [isBalanceVisible, setIsBalanceVisible] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [balance, setBalance] = useState(0);

  useEffect(() => {
    // Generate a random passcode if not exists
    let code = localStorage.getItem("app_passcode");
    if (!code) {
      code = Math.random().toString(36).substring(2, 8).toUpperCase();
      localStorage.setItem("app_passcode", code);
    }
    setPasscode(code);

    // Fetch profile from DB
    getProfile(code).then(res => {
      if (res.success && res.user && res.user.geminiApiKey) {
        setGeminiKey(res.user.geminiApiKey);
      }
    });

    // Calculate balance from transactions
    getTransactions(code).then(res => {
      if (res.success && res.transactions) {
        let total = 0;
        const currentMonth = new Date().getMonth();
        const currentYear = new Date().getFullYear();
        res.transactions.forEach((t: any) => {
          const tDate = new Date(t.createdAt);
          if (tDate.getMonth() === currentMonth && tDate.getFullYear() === currentYear) {
            if (t.type === "income") total += t.amount;
            else total -= t.amount;
          }
        });
        setBalance(total);
      }
    });
  }, []);

  const saveSettings = async () => {
    if (!passcode) return;
    setIsSaving(true);
    
    // Save passcode back to localStorage in case it was changed
    localStorage.setItem("app_passcode", passcode);
    
    const res = await updateProfile(passcode, geminiKey);
    setIsSaving(false);
    
    if (res.success) {
      alert("Pengaturan berhasil disimpan!");
    } else {
      alert(res.error || "Gagal menyimpan");
    }
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  };

  return (
    <div className="profile-container">
      <div className="header-nav">
        <Link href="/" className="back-btn" aria-label="Kembali">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M20 11H7.83L13.42 5.41L12 4L4 12L12 20L13.41 18.59L7.83 13H20V11Z" fill="currentColor"/>
          </svg>
        </Link>
        <h2 className="title">Profile & Settings</h2>
      </div>

      <div className="section">
        <h3 className="section-title">SALDO BULAN INI</h3>
        <div className="balance-row">
          <span className="balance-amount">
            {isBalanceVisible ? formatCurrency(balance) : "Rp •••••••"}
          </span>
          <button 
            className="toggle-visibility"
            onClick={() => setIsBalanceVisible(!isBalanceVisible)}
            aria-label="Toggle balance visibility"
          >
            {isBalanceVisible ? (
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/>
                <circle cx="12" cy="12" r="3"/>
              </svg>
            ) : (
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/>
                <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/>
                <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/>
                <line x1="2" x2="22" y1="2" y2="22"/>
              </svg>
            )}
          </button>
        </div>
      </div>

      <div className="section">
        <h3 className="section-title">SECRET PASSCODE</h3>
        <p className="section-desc">Gunakan kode ini jika Anda ingin login di perangkat lain. Anda bisa mengubah kode di bawah ini dengan kode dari perangkat Anda yang lain.</p>
        <div className="passcode-box">
          <input 
            type="text" 
            value={passcode}
            onChange={(e) => setPasscode(e.target.value.toUpperCase())}
            style={{ 
              background: "transparent", 
              border: "none", 
              color: "inherit", 
              fontFamily: "inherit", 
              fontSize: "inherit", 
              fontWeight: "inherit", 
              letterSpacing: "inherit", 
              textAlign: "center",
              width: "100%",
              outline: "none"
            }}
          />
        </div>
      </div>

      <div className="section">
        <h3 className="section-title">PENGATURAN API AI</h3>
        <p className="section-desc">API Key disimpan aman di server.</p>
        
        <div className="input-group">
          <label>Gemini API Key</label>
          <input 
            type="password" 
            value={geminiKey}
            onChange={(e) => setGeminiKey(e.target.value)}
            placeholder="AIzaSy..."
          />
        </div>
        
        <button className="save-btn" onClick={saveSettings} disabled={isSaving}>
          {isSaving ? "MENYIMPAN..." : "SIMPAN PENGATURAN"}
        </button>
      </div>

      <style jsx>{`
        .profile-container {
          padding: 20px;
          display: flex;
          flex-direction: column;
          gap: 30px;
        }

        .header-nav {
          display: flex;
          align-items: center;
          gap: 16px;
        }

        .back-btn {
          display: flex;
          align-items: center;
          justify-content: center;
          color: var(--text-primary);
          padding: 8px;
          margin-left: -8px;
          border-radius: 50%;
          transition: background-color 0.2s;
        }
        
        .back-btn:active {
          background-color: var(--bg-button);
        }

        .title {
          font-size: 1.2rem;
          color: var(--text-primary);
        }

        .section {
          display: flex;
          flex-direction: column;
          gap: 12px;
          background-color: var(--bg-card);
          padding: 20px;
          border: 1px solid var(--border-color);
          border-radius: var(--border-radius);
        }

        .section-title {
          font-family: var(--font-space-mono), monospace;
          font-size: 0.85rem;
          letter-spacing: 0.05em;
          color: var(--text-secondary);
        }

        .section-desc {
          font-size: 0.85rem;
          color: var(--text-secondary);
        }

        .balance-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-top: 4px;
        }

        .balance-amount {
          font-size: 1.5rem;
          font-weight: 700;
          color: var(--color-income);
        }

        .toggle-visibility {
          color: var(--text-secondary);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 8px;
          border-radius: 50%;
        }
        
        .toggle-visibility:active {
          background-color: var(--bg-button);
        }

        .passcode-box {
          font-family: var(--font-space-mono), monospace;
          font-size: 1.5rem;
          font-weight: 700;
          letter-spacing: 0.2em;
          text-align: center;
          padding: 16px;
          background-color: var(--bg-main);
          border: 1px dashed var(--border-dashed);
          border-radius: var(--border-radius);
          color: var(--color-income);
        }

        .input-group {
          display: flex;
          flex-direction: column;
          gap: 8px;
          margin-top: 8px;
        }

        .input-group label {
          font-size: 0.85rem;
          font-weight: 600;
        }

        .input-group input {
          padding: 12px;
          border-radius: var(--border-radius);
          border: 1px solid var(--border-color);
          background-color: var(--bg-main);
          font-size: 0.95rem;
          outline: none;
        }

        .input-group input:focus {
          border-color: var(--text-secondary);
        }

        .save-btn {
          margin-top: 10px;
          padding: 14px;
          border-radius: var(--border-radius);
          background-color: var(--bg-dark);
          color: var(--text-light);
          font-size: 0.95rem;
          font-weight: 700;
          transition: transform 0.1s;
        }

        .save-btn:active {
          transform: scale(0.98);
        }
      `}</style>
    </div>
  );
}
