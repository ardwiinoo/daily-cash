import Card from "@/components/ui/Card";
import Skeleton from "@/components/ui/Skeleton";

export const metadata = { title: "Ringkasan · Kas Harian" };

export default function Page() {
  return (
    <>
      <header>
        <h1 className="dc-title">Ringkasan</h1>
        <p className="dc-subtitle">Halaman kerangka. Ringkasan dan chart hadir di fase berikutnya.</p>
      </header>
      <Card aria-busy="true">
        <div className="dc-stack">
          <Skeleton width="40%" height="1rem" />
          <Skeleton width="70%" height="2.5rem" />
          <Skeleton height="1rem" />
        </div>
      </Card>
      <Card aria-busy="true">
        <div className="dc-stack">
          <Skeleton height="1rem" />
          <Skeleton width="60%" height="1rem" />
        </div>
      </Card>
    </>
  );
}
