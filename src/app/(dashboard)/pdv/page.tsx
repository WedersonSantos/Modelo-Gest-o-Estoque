import { getActor } from "@/shared/lib/auth";
import { getOperationalData } from "@/modules/pdv/operational-query";
import { PdvView } from "@/modules/pdv/components/pdv-view";
import { prisma } from "@/shared/lib/prisma";

export default async function Page({ searchParams }: { searchParams: Promise<{ tableId?: string; orderId?: string }> }) {
  const actor=await getActor();
  const [data, params, menu] = await Promise.all([getOperationalData(actor), searchParams, prisma.menuItem.findMany({where:{organizationId:actor.organizationId},select:{id:true,name:true,price:true,category:true,active:true}})]);
  const snapshot={menu:menu.map(item=>({id:item.id,name:item.name,price:item.price.toFixed(2),category:item.category,active:item.active})),tables:data.tables.map(table=>({id:table.id,number:table.number,label:table.label,status:table.status}))};
  return <PdvView data={data} organizationId={actor.organizationId} snapshot={snapshot} initialTableId={params.tableId ?? ""} initialOrderId={params.orderId ?? ""} />;
}
