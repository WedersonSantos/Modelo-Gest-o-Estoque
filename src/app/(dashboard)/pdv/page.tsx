import { getActor } from "@/shared/lib/auth";
import { getOperationalData } from "@/modules/pdv/operational-query";
import { PdvView } from "@/modules/pdv/components/pdv-view";

export default async function Page({ searchParams }: { searchParams: Promise<{ tableId?: string; orderId?: string }> }) {
  const [data, params] = await Promise.all([getOperationalData(await getActor()), searchParams]);
  return <PdvView data={data} initialTableId={params.tableId ?? ""} initialOrderId={params.orderId ?? ""} />;
}
