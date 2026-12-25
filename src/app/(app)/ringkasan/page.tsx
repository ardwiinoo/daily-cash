import { RingkasanScreen } from "@/components/app/RingkasanScreen";
import { RingkasanSkeleton } from "@/components/app/Skeletons";

export const metadata = { title: "Ringkasan · Kas Harian" };

export default function Page() {
  return <RingkasanScreen skeleton={<RingkasanSkeleton />} />;
}
