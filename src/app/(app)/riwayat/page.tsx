import { RiwayatScreen } from "@/components/app/RiwayatScreen";
import { RiwayatSkeleton } from "@/components/app/Skeletons";

export const metadata = { title: "Riwayat · Kas Harian" };

export default function Page() {
  return <RiwayatScreen skeleton={<RiwayatSkeleton />} />;
}
