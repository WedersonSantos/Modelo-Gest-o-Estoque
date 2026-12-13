import { getActor } from "@/shared/lib/auth";
import { assertRole } from "@/shared/lib/permissions";
import { prisma } from "@/shared/lib/prisma";
import { PageHeader } from "@/shared/components/design-system";
import { DeliveryCenter } from "./delivery-center";
export default async function Page(){
 const actor=await getActor();assertRole(actor,["OWNER","ADMIN","OPERATOR","VIEWER"]);
 const menu=await prisma.menuItem.findMany({where:{organizationId:actor.organizationId,active:true},select:{id:true,name:true,price:true},orderBy:{name:"asc"}});
 return <><PageHeader title="Central de Delivery" description="Acompanhe os pedidos por etapa e gerencie seus canais."/><DeliveryCenter role={actor.role} menu={menu.map(item=>({id:item.id,name:item.name,price:item.price.toFixed(2)}))}/></>;
}
