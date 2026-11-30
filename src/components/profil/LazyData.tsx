"use client";

import { lazy } from "react";
import LazyOnView from "@/components/charts/LazyOnView";

// Ekspor dan zona berbahaya ada di bawah layar Profil: kodenya dimuat saat bagian ini masuk area tampil.
const DataCard = lazy(() => import("./DataCard"));

export default function LazyData() {
  return (
    <LazyOnView slot="data" size="section">
      <DataCard />
    </LazyOnView>
  );
}
