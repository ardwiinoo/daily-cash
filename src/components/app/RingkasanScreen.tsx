"use client";

import type { ReactNode } from "react";
import { Screen } from "@/components/app/Screen";
import { screenSource } from "@/components/app/screen-source";

const source = screenSource(() => import("./RingkasanBody").then((m) => m.RingkasanBody));

/** The body loads on demand, which keeps this route's initial JavaScript small. */
export function RingkasanScreen({ skeleton }: { skeleton: ReactNode }) {
  return <Screen source={source} skeleton={skeleton} />;
}
