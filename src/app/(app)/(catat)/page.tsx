import { CatatScreen } from "@/components/app/CatatScreen";
import { CatatSkeleton } from "@/components/app/Skeletons";
import { scanEnabled } from "@/lib/server/scan/settings";

export const metadata = { title: "Catat · Kas Harian" };

export default function Page() {
  return <CatatScreen skeleton={<CatatSkeleton scan={scanEnabled()} />} />;
}
