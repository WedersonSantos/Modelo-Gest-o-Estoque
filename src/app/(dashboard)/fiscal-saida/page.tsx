import { getActor } from "@/shared/lib/auth";
import { assertRole } from "@/shared/lib/permissions";
import { prisma } from "@/shared/lib/prisma";
import { PageHeader } from "@/shared/components/design-system";
import { FiscalSaida } from "./fiscal-saida";
export default async function Page({searchParams}:{searchParams:Promise<{order?:string}>}){
 const actor=await getActor();assertRole(actor,["OWNER","ADMIN","OPERATOR","VIEWER"]);
 const orders=await prisma.order.findMany({where:{organizationId:actor.organizationId,paymentStatus:"PAID"},select:{id:true,number:true,total:true,fiscalEmissions:{where:{status:"AUTHORIZED"},select:{model:true}}},orderBy:{paidAt:"desc"},take:100});
 const requested=(await searchParams).order;
 return <><PageHeader title="Emissão fiscal" description="Configure e emita NFC-e ou NF-e para pedidos pagos."/><FiscalSaida role={actor.role} initialOrderId={orders.some(order=>order.id===requested)?requested??"":""} orders={orders.map(order=>({id:order.id,number:order.number,total:order.total.toFixed(2),activeModels:order.fiscalEmissions.map(emission=>emission.model)}))}/></>;
}
