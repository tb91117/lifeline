import { Suspense } from "react";
import { notFound } from "next/navigation";
import { WalletView } from "@/components/WalletView";
import { Skeleton } from "@/components/ui";
import { isSolanaAddress } from "@/lib/http";

export default function WalletPage({ params }: { params: Promise<{ address: string }> }) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-8">
          <Skeleton className="h-64" />
        </div>
      }
    >
      <WalletRoute params={params} />
    </Suspense>
  );
}

async function WalletRoute({ params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  if (!isSolanaAddress(address)) notFound();
  return <WalletView address={address} />;
}
