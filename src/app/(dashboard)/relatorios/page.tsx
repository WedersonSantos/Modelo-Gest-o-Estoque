import { getActor, assertRole } from "@/shared/lib/auth";
import { PageHeader } from "@/shared/components/design-system";
import { OperationalReports } from "./operational-reports";

export default async function Page() {
  assertRole(await getActor(), ["OWNER", "ADMIN", "OPERATOR", "VIEWER"]);
  return <><PageHeader title="Relatórios operacionais" description="Acompanhe vendas, horários de pico e canais de atendimento." /><OperationalReports /></>;
}
