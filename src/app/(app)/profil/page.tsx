import { ProfileScreen } from "./ProfileScreen";
import { ProfilSkeleton } from "@/components/app/Skeletons";

export const metadata = { title: "Profil · Kas Harian" };

export default function Page() {
  return <ProfileScreen skeleton={<ProfilSkeleton />} />;
}
