import Link from "next/link";
import { notFound } from "next/navigation";
import { getActor } from "@/shared/lib/auth";
import { assertRole } from "@/shared/lib/permissions";
import { prisma } from "@/shared/lib/prisma";
import { getRecipeByMenuItem } from "@/modules/menu-public/recipe.service";
import { PageHeader } from "@/shared/components/design-system";
import { Panel, Table, Empty, currency, quantity, label } from "@/shared/components/display";
import { CommandForm, CommandButton } from "@/shared/components/command-form";
export default async function Page({searchParams}:{searchParams:Promise<{item?:string}>}) {
 const actor=await getActor(); assertRole(actor,["OWNER","ADMIN","BUYER"]);
 const items=await prisma.menuItem.findMany({where:{organizationId:actor.organizationId},select:{id:true,name:true},orderBy:{name:"asc"}});
 const products=await prisma.product.findMany({where:{organizationId:actor.organizationId,active:true},select:{id:true,name:true,unit:true},orderBy:{name:"asc"}});
 const chosen=(await searchParams).item ?? items[0]?.id;
 if(chosen&&!items.some(item=>item.id===chosen))notFound();
 const recipe=chosen?await getRecipeByMenuItem(actor,chosen):null;
 return <><PageHeader title="Ficha técnica" description="Vincule ingredientes aos pratos e acompanhe o custo estimado interno."/><Panel title="Selecionar prato"><div className="actions-row" style={{gap:8}}>{items.map(item=><Link key={item.id} href={`/ficha-tecnica?item=${encodeURIComponent(item.id)}`} className={item.id===chosen?"button button-primary":"button button-outline"}>{item.name}</Link>)}{!items.length&&<Empty>Nenhum item cadastrado no cardápio.</Empty>}</div></Panel>{recipe&&<><Panel title={recipe.menuItemName} description="A unidade segue a unidade cadastrada no ingrediente. Não há conversão automática de unidades."><p><strong>Custo estimado do prato: {currency(recipe.estimatedCost)}</strong></p>{recipe.ingredients.length?<Table headers={["Ingrediente","Quantidade","Custo unitário","Ação"]}>{recipe.ingredients.map(ing=><tr key={ing.productId}><td>{ing.productName}</td><td>{quantity(ing.quantity)} {label(ing.unit)}</td><td>{currency(ing.unitCost)}</td><td><CommandButton command="removeRecipeIngredient" payload={{menuItemId:chosen,productId:ing.productId}} variant="destructive">Remover</CommandButton></td></tr>)}</Table>:<Empty>Nenhum ingrediente vinculado.</Empty>}</Panel><Panel title="Adicionar ou atualizar ingrediente" description="Selecionar um ingrediente já vinculado atualiza sua quantidade."><CommandForm command="saveRecipeIngredient" hidden={{menuItemId:chosen}} fields={[{name:"productId",label:"Ingrediente",options:products.map(p=>({value:p.id,label:`${p.name} (${label(p.unit)})`}))},{name:"quantity",label:"Quantidade na unidade cadastrada",type:"number",min:"0.0001",step:"0.0001"}]} submit="Salvar ingrediente"/>{!products.length&&<p>Cadastre um ingrediente ativo no estoque para usá-lo aqui.</p>}</Panel></>}</>;
}
