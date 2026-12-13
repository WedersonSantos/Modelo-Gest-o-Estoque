import { getActor, assertRole } from "@/shared/lib/auth";
import { PageHeader } from "@/shared/components/design-system";
import { QrSettings } from "./qr-settings";

export default async function Page() {
  assertRole(await getActor(), ["OWNER", "ADMIN"]);
  return <><PageHeader title="Cardápio QR" description="Configure o endereço público e compartilhe o cardápio com seus clientes." /><QrSettings /></>;
}
