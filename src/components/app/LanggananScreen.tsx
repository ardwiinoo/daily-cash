"use client";

import type { ReactNode } from "react";
import { Screen } from "@/components/app/Screen";
import { screenSource } from "@/components/app/screen-source";

const source = screenSource(() => import("./LanggananBody").then((m) => m.LanggananBody));

/** The body loads on demand, which keeps this route's initial JavaScript small. */
export function LanggananScreen({ skeleton }: { skeleton: ReactNode }) {
  return <Screen source={source} skeleton={skeleton} />;
}
