import { midtransAdapter } from "@/lib/vendors/midtrans";
import type { VendorAdapter } from "@/lib/vendors/types";

const adapters: Record<string, VendorAdapter> = {
  midtrans: midtransAdapter,
};

export function getAdapter(vendorCode: string): VendorAdapter | null {
  return adapters[vendorCode] ?? null;
}
