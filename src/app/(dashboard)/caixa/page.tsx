import { getActor } from "@/shared/lib/auth";
import { assertRole } from "@/shared/lib/auth";
import { PDV_ROLES } from "@/modules/pdv/pdv.rules";
import { CashView } from "@/modules/pdv/components/cash-view";

export default async function Page() {
  assertRole(await getActor(), PDV_ROLES);
  return <CashView />;
}
