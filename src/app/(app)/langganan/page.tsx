import { LanggananScreen } from "@/components/app/LanggananScreen";
import { LanggananSkeleton } from "@/components/app/Skeletons";

export const metadata = { title: "Langganan · Kas Harian" };

export default function Page() {
  return <LanggananScreen skeleton={<LanggananSkeleton />} />;
}
