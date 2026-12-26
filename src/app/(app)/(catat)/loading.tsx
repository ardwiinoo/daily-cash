import { CatatSkeleton } from "@/components/app/Skeletons";
import { scanEnabled } from "@/lib/server/scan/settings";

export default function Loading() {
  return <CatatSkeleton scan={scanEnabled()} />;
}
