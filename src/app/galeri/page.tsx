import { notFound } from "next/navigation";
import { Gallery } from "./Gallery";

// Component gallery for axe and e2e. It is only served when KAS_GALLERY=1 is set at
// runtime (dev and tests); the production container does not set it, so it returns 404.
export const dynamic = "force-dynamic";

export default function Page() {
  if (process.env.KAS_GALLERY !== "1") notFound();
  return <Gallery />;
}
