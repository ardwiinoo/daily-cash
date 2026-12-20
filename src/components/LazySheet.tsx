"use client";

import dynamic from "next/dynamic";

/** Sheet is code-split so it stays out of the initial JS of every route. */
export const LazySheet = dynamic(() => import("./Sheet"), { ssr: false });
