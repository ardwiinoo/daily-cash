"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export default function TopBar() {
  const pathname = usePathname();

  if (pathname === "/profile") return null;

  return (
    <div className="top-bar-container">
      <div className="header-section">
        <div className="title-group">
          <span className="subtitle">CATATAN UANG</span>
          <h1 className="title">Kas Harian</h1>
        </div>
        
        <Link href="/profile" className="profile-btn">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M12 12C14.21 12 16 10.21 16 8C16 5.79 14.21 4 12 4C9.79 4 8 5.79 8 8C8 10.21 9.79 12 12 12ZM12 14C9.33 14 4 15.34 4 18V20H20V18C20 15.34 14.67 14 12 14Z" fill="currentColor"/>
          </svg>
        </Link>
      </div>

      <div className="tabs-section">
        <Link href="/" className={`tab-item ${pathname === "/" ? "active" : ""}`}>
          Catat
        </Link>
        <Link href="/ringkasan" className={`tab-item ${pathname === "/ringkasan" ? "active" : ""}`}>
          Ringkasan
        </Link>
        <Link href="/riwayat" className={`tab-item ${pathname === "/riwayat" ? "active" : ""}`}>
          Riwayat
        </Link>
      </div>

      <style jsx>{`
        .top-bar-container {
          background-color: var(--bg-main);
          position: sticky;
          top: 0;
          z-index: 10;
        }
        
        .header-section {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 16px 20px;
        }

        .title-group {
          display: flex;
          flex-direction: column;
        }

        .subtitle {
          font-family: var(--font-space-mono), monospace;
          font-size: 0.7rem;
          letter-spacing: 0.1em;
          color: var(--text-secondary);
          margin-bottom: 4px;
        }

        .title {
          font-size: 1.5rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .profile-btn {
          display: flex;
          align-items: center;
          justify-content: center;
          color: var(--text-primary);
          padding: 8px;
          border-radius: 50%;
          background-color: var(--bg-card);
          border: 1px solid var(--border-color);
          transition: background-color 0.2s;
        }

        .profile-btn:active {
          background-color: var(--bg-button);
        }

      `}</style>
    </div>
  );
}
