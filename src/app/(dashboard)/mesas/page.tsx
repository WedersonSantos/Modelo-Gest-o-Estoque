import { getActor } from "@/shared/lib/auth";
import { getOperationalData } from "@/modules/pdv/operational-query";
import { TablesView } from "@/modules/pdv/components/tables-view";

export default async function Page() {
  return <TablesView data={await getOperationalData(await getActor())} />;
}
