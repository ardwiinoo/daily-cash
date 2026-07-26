"use client";

import React, { useState, useEffect } from "react";
import { usePathname } from "next/navigation";

export default function BottomBalance() {
  const [isVisible, setIsVisible] = useState(true);
  const [balance, setBalance] = useState(0);
  const pathname = usePathname();

  useEffect(() => {
    // In Phase 1, we use mock data. 
    // Later this will be fetched from local storage or context based on transactions
    setBalance(6930000); 
  }, []);

  // Format currency
  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  };

  // Do not show on profile page to avoid clutter
  if (pathname === "/profile") return null;

  return (
    <div className="bottom-balance-wrapper">
      <div className="balance-card">
        <div className="balance-info">
          <span className="balance-label">SALDO BULAN INI</span>
          <div className="balance-amount-row">
            <span className="balance-amount">
              {isVisible ? formatCurrency(balance) : "Rp •••••••"}
            </span>
            <button 
              className="toggle-visibility"
              onClick={() => setIsVisible(!isVisible)}
              aria-label={isVisible ? "Sembunyikan saldo" : "Tampilkan saldo"}
            >
              {isVisible ? (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M12 4.5C7 4.5 2.73 7.61 1 12C2.73 16.39 7 19.5 12 19.5C17 19.5 21.27 16.39 23 12C21.27 7.61 17 4.5 12 4.5ZM12 17C9.24 17 7 14.76 7 12C7 9.24 9.24 7 12 7C14.76 7 17 9.24 17 12C17 14.76 14.76 17 12 17ZM12 9C10.34 9 9 10.34 9 12C9 13.66 10.34 15 12 15C13.66 15 15 13.66 15 12C15 10.34 13.66 9 12 9Z" fill="currentColor"/>
                </svg>
              ) : (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M12 7C9.24 7 7 9.24 7 12C7 14.76 9.24 17 12 17C14.76 17 17 14.76 17 12C17 9.24 14.76 7 12 7ZM12 15C10.34 15 9 13.66 9 12C9 10.34 10.34 9 12 9C13.66 9 15 10.34 15 12C15 13.66 13.66 15 12 15ZM11.83 22C6.93 22 2.65 18.9 1 14.5C2.33 11.02 5.37 8.35 9.17 7.2L10.74 8.77C7.62 9.68 5.09 12.01 4 14.5C5.46 17.65 8.52 19.8 12 19.8C13.63 19.8 15.17 19.4 16.53 18.67L18.12 20.26C16.27 21.36 14.13 22 11.83 22ZM21.19 21.19L2.81 2.81L4.22 1.4L22.6 19.78L21.19 21.19ZM14.83 5.33L13.26 6.9C16.38 5.99 18.91 3.66 20 1.17C18.54 -1.98 15.48 -4.13 12 -4.13C10.37 -4.13 8.83 -3.73 7.47 -3L5.88 -4.59C7.73 -5.69 9.87 -6.33 12.17 -6.33C17.07 -6.33 21.35 -3.23 23 1.17C21.67 4.65 18.63 7.32 14.83 8.47V5.33Z" fill="currentColor"/>
                </svg>
              )}
            </button>
          </div>
        </div>
      </div>
      
      <style jsx>{`
        .bottom-balance-wrapper {
          position: fixed;
          bottom: 16px;
          left: 0;
          right: 0;
          display: flex;
          justify-content: center;
          padding: 0 20px;
          z-index: 20;
          pointer-events: none; /* Let clicks pass through empty space */
        }

        .balance-card {
          pointer-events: auto; /* Re-enable clicks on the card itself */
          background-color: var(--bg-card);
          border: 1px solid var(--border-color);
          border-radius: var(--border-radius);
          padding: 12px 16px;
          display: flex;
          align-items: center;
          box-shadow: 0 4px 12px rgba(0,0,0,0.05);
          width: 100%;
          max-width: 440px; /* align with mobile max-width */
        }

        .balance-info {
          display: flex;
          flex-direction: column;
          width: 100%;
        }

        .balance-label {
          font-family: var(--font-space-mono), monospace;
          font-size: 0.7rem;
          letter-spacing: 0.1em;
          color: var(--text-secondary);
          margin-bottom: 4px;
        }

        .balance-amount-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
        }

        .balance-amount {
          font-size: 1.1rem;
          font-weight: 700;
          color: var(--color-income);
        }

        .toggle-visibility {
          color: var(--text-secondary);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 4px;
          border-radius: 4px;
        }

        .toggle-visibility:active {
          background-color: var(--bg-button);
        }
      `}</style>
    </div>
  );
}
