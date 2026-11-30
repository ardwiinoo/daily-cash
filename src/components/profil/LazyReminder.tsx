"use client";

import { lazy } from "react";
import LazyOnView from "@/components/charts/LazyOnView";

// Pengaturan pengingat ada di bawah layar Profil: kodenya dimuat saat mendekati area tampil (JS awal kecil).
const ReminderSettings = lazy(() => import("./ReminderSettings"));

export default function LazyReminder() {
  return (
    <LazyOnView slot="reminder" size="reminder">
      <ReminderSettings />
    </LazyOnView>
  );
}
