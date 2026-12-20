"use client";

import { usePathname } from "next/navigation";
import { TabBar } from "./TabBar";

export function AppTabBar() {
  return <TabBar current={usePathname()} />;
}
