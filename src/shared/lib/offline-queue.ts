"use client";

export type OfflineMenuItem = { id: string; name: string; price: string; category: string | null; active: boolean };
export type OfflineTable = { id: string; number: number; label: string | null; status: string };
export type OfflineSnapshot = { menu: OfflineMenuItem[]; tables: OfflineTable[] };
export type OfflineOrderPayload = { type: "TABLE" | "TAKEAWAY" | "DELIVERY"; tableId?: string; items: { menuItemId: string; quantity: number }[]; clientRequestId: string; offlineCreatedAt: string };
export type QueuedOrder = { payload: OfflineOrderPayload; conflict?: { tableId: string; currentStatus: string | null }; lastError?: string };

const databaseName = (orgId: string) => {
  if (!orgId || !/^[\w-]+$/.test(orgId)) throw new Error("Organização inválida para armazenamento offline.");
  return `passa-prato-offline-${orgId}`;
};
function open(orgId: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName(orgId), 1);
    request.onupgradeneeded = () => { const db = request.result; db.createObjectStore("snapshot"); db.createObjectStore("orders", { keyPath: "payload.clientRequestId" }); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function operation<T>(orgId: string, storeName: "snapshot" | "orders", mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open(orgId);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const request = run(tx.objectStore(storeName));
    let result: T;
    request.onsuccess = () => { result = request.result; };
    tx.oncomplete = () => { db.close(); resolve(result); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error); };
  });
}
export async function saveOfflineSnapshot(orgId: string, snapshot: OfflineSnapshot) {
  const safe: OfflineSnapshot = {
    menu: snapshot.menu.map(({ id, name, price, category, active }) => ({ id, name, price, category, active })),
    tables: snapshot.tables.map(({ id, number, label, status }) => ({ id, number, label, status })),
  };
  await operation(orgId, "snapshot", "readwrite", store => store.put(safe, "current"));
}
export async function getOfflineSnapshot(orgId: string): Promise<OfflineSnapshot | null> {
  return (await operation<OfflineSnapshot | undefined>(orgId, "snapshot", "readonly", store => store.get("current"))) ?? null;
}
export async function enqueueOfflineOrder(orgId: string, payload: OfflineOrderPayload): Promise<QueuedOrder> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payload.clientRequestId) || !Number.isFinite(Date.parse(payload.offlineCreatedAt))) throw new Error("Identificador ou data do pedido offline inválidos.");
  const safe: QueuedOrder = { payload: { type: payload.type, tableId: payload.tableId, items: payload.items.map(({ menuItemId, quantity }) => ({ menuItemId, quantity })), clientRequestId: payload.clientRequestId, offlineCreatedAt: payload.offlineCreatedAt } };
  await operation(orgId, "orders", "readwrite", store => store.put(safe));
  return safe;
}
export async function listOfflineOrders(orgId: string): Promise<QueuedOrder[]> { return operation(orgId, "orders", "readonly", store => store.getAll()); }
export async function discardOfflineOrder(orgId: string, id: string) { await operation(orgId, "orders", "readwrite", store => store.delete(id)); }
export async function reassignOfflineOrder(orgId: string, id: string, tableId: string) {
  const order = (await listOfflineOrders(orgId)).find(row => row.payload.clientRequestId === id);
  if (!order) throw new Error("Pedido offline não encontrado.");
  await operation(orgId, "orders", "readwrite", store => store.put({ payload: { ...order.payload, tableId }, conflict: undefined }));
}
const syncing = new Set<string>();
export async function syncOfflineOrders(orgId: string): Promise<QueuedOrder[]> {
  if (syncing.has(orgId) || !navigator.onLine) return listOfflineOrders(orgId);
  syncing.add(orgId);
  try {
    for (const order of await listOfflineOrders(orgId)) {
      if (order.conflict) continue;
      try {
        const response = await fetch("/api/commands", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ command: "createOrder", payload: order.payload }) });
        const data = await response.json();
        if (response.ok) { await discardOfflineOrder(orgId, order.payload.clientRequestId); continue; }
        let conflict: QueuedOrder["conflict"];
        if (response.status === 409) {
          try { const detail = JSON.parse(data.error); if (detail.code === "MESA_INDISPONIVEL") conflict = { tableId: detail.tableId, currentStatus: detail.currentStatus }; } catch { /* Other 409 response. */ }
        }
        await operation(orgId, "orders", "readwrite", store => store.put({ ...order, conflict, lastError: conflict ? undefined : data.error ?? "Falha ao sincronizar." }));
      } catch { break; }
    }
    return listOfflineOrders(orgId);
  } finally { syncing.delete(orgId); }
}
export async function clearOfflineTenant(orgId: string) {
  // Clearing both stores avoids deleting a database while another tab still has it open.
  await operation(orgId, "snapshot", "readwrite", store => store.clear());
  await operation(orgId, "orders", "readwrite", store => store.clear());
}
