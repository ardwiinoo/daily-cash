import type { MetadataRoute } from "next";

/** Colors equal the tokens --color-bg and --color-primary; a unit test keeps them in step. */
export const BRAND = { background: "#fbf8f3", theme: "#4c417f" }; // token-ok

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Kas Harian",
    short_name: "Kas Harian",
    description: "Pencatat uang harian",
    lang: "id",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: BRAND.background,
    theme_color: BRAND.theme,
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
