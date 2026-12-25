"use client";

import type { ReactNode } from "react";
import { Screen } from "@/components/app/Screen";
import { screenSource } from "@/components/app/screen-source";

const source = screenSource(() => import("./ProfileBody").then((m) => m.ProfileBody));

/** The body loads on demand, which keeps this route's initial JavaScript small. */
export function ProfileScreen({ skeleton }: { skeleton: ReactNode }) {
  return <Screen source={source} skeleton={skeleton} />;
}
