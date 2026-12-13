import { z } from "zod";
import { getActor, assertSameOrigin } from "@/shared/lib/auth";
import { errorResponse } from "@/shared/lib/errors";
import { COMMAND_BODY_LIMIT, readJsonBody } from "@/shared/lib/request-body";
import type { Actor } from "@/shared/types/actor";
import * as inventory from "@/modules/inventory";
import * as purchasing from "@/modules/purchasing";
import * as suppliers from "@/modules/suppliers";
import * as finance from "@/modules/finance";
import * as settings from "@/modules/settings";
import { createOrder,saveMenuItem,transitionOrder } from "@/modules/orders/order.service";
import { previewFiscal,confirmFiscal } from "@/modules/fiscal/fiscal.service";
import { saveTable,updateTableStatus } from "@/modules/pdv/table.service";
import { openCashSession,closeCashSession } from "@/modules/pdv/cash-session.service";
import { payOrder } from "@/modules/pdv/payment.service";
import { createCustomer,updateCustomer,setCustomerActive } from "@/modules/customers/customer.service";
import { createEmployee,updateEmployee,setEmployeeActive,saveJobRole } from "@/modules/employees/employee.service";
import { updatePublicMenuSettings } from "@/modules/menu-public/menu-public.service";
import { saveRecipeIngredient,removeRecipeIngredient } from "@/modules/menu-public/recipe.service";
import { saveFiscalConfig,issueFiscalEmission,cancelFiscalEmission } from "@/modules/fiscal-emission/fiscal-emission.service";
import { saveDeliveryIntegration,rotateDeliveryWebhookSecret,createManualDeliveryOrder,transitionDeliveryStatus } from "@/modules/delivery/delivery.service";
const commands:Record<string,(actor:Actor,input:unknown)=>Promise<unknown>>={
 createEmployee,updateEmployee,setEmployeeActive,saveJobRole,createCustomer,updateCustomer,setCustomerActive,createOrder,saveMenuItem,transitionOrder,previewFiscal,confirmFiscal,
 createProduct:(a,p)=>inventory.createProduct(a,p),updateProduct:(a,p)=>inventory.updateProduct(a,p),recordMovement:(a,p)=>inventory.recordMovement(a,p),createInventoryCount:(a,p)=>inventory.createInventoryCount(a,p),finishInventoryCount:(a,p)=>inventory.finishInventoryCount(a,p),cancelInventoryCount:(a,p)=>inventory.cancelInventoryCount(a,p),
 createSupplier:(a,p)=>suppliers.createSupplier(a,p),updateSupplier:(a,p)=>suppliers.updateSupplier(a,p),setSupplierPrice:(a,p)=>suppliers.setSupplierPrice(a,p),
 generatePurchaseRequest:a=>purchasing.generatePurchaseRequest(a),updatePurchaseRequest:(a,p)=>purchasing.updatePurchaseRequest(a,p),createQuote:(a,p)=>purchasing.createQuote(a,p),createPurchaseOrder:(a,p)=>purchasing.createPurchaseOrder(a,p),transitionPurchaseOrder:(a,p)=>purchasing.transitionPurchaseOrder(a,p),receivePurchaseOrder:(a,p)=>purchasing.receivePurchaseOrder(a,p),
 createFinancialEntry:(a,p)=>finance.createFinancialEntry(a,p),payFinancialEntry:(a,p)=>finance.payFinancialEntry(a,p),cancelFinancialEntry:(a,p)=>finance.cancelFinancialEntry(a,p),
 createUser:(a,p)=>settings.createUser(a,p),createCategory:(a,p)=>settings.createCategory(a,p),createFinancialCategory:(a,p)=>settings.createFinancialCategory(a,p),
 saveTable:(a,p)=>saveTable(a,p),updateTableStatus:(a,p)=>updateTableStatus(a,p),
 openCashSession:(a,p)=>openCashSession(a,p),closeCashSession:(a,p)=>closeCashSession(a,p),
 payOrder:(a,p)=>payOrder(a,p),
 updatePublicMenuSettings:(a,p)=>updatePublicMenuSettings(a,p),
 saveRecipeIngredient:(a,p)=>saveRecipeIngredient(a,p),
 removeRecipeIngredient:(a,p)=>removeRecipeIngredient(a,p),
 saveFiscalConfig:(a,p)=>saveFiscalConfig(a,p),
 issueFiscalEmission:(a,p)=>issueFiscalEmission(a,p),
 cancelFiscalEmission:(a,p)=>cancelFiscalEmission(a,p),
 saveDeliveryIntegration:(a,p)=>saveDeliveryIntegration(a,p),
 rotateDeliveryWebhookSecret:(a,p)=>rotateDeliveryWebhookSecret(a,p),
 createManualDeliveryOrder:(a,p)=>createManualDeliveryOrder(a,p),
 transitionDeliveryStatus:(a,p)=>transitionDeliveryStatus(a,p),
};
const bodySchema=z.object({command:z.string().refine(c=>Object.hasOwn(commands,c),"Ação desconhecida."),payload:z.unknown()});
export async function POST(request:Request){try{assertSameOrigin(request);const actor=await getActor();const {command,payload}=bodySchema.parse(await readJsonBody(request,COMMAND_BODY_LIMIT));const result=await commands[command](actor,payload);return Response.json({ok:true,result});}catch(e){return errorResponse(e);}}
