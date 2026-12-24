import { DatabaseNotConfiguredError, isDatabaseConfigured } from "@/lib/db/client";

export type LoadResult<T> = {
  data: T;
  error: string | null;
  configured: boolean;
};

export async function safeLoad<T>(loader: () => Promise<T>, fallback: T): Promise<LoadResult<T>> {
  if (!isDatabaseConfigured()) {
    return {
      data: fallback,
      error: "DATABASE_URL belum dikonfigurasi. Hubungkan Neon lalu jalankan migrasi dan seed.",
      configured: false,
    };
  }
  try {
    const data = await loader();
    return { data, error: null, configured: true };
  } catch (err) {
    if (err instanceof DatabaseNotConfiguredError) {
      return {
        data: fallback,
        error: "DATABASE_URL belum dikonfigurasi.",
        configured: false,
      };
    }
    const message = err instanceof Error ? err.message : "gagal_memuat_data";
    const missingSchema = /relation .* does not exist/i.test(message);
    return {
      data: fallback,
      error: missingSchema
        ? "Skema database belum dimigrasi. Jalankan npm run db:migrate && npm run db:seed."
        : "Gagal memuat data dari database.",
      configured: true,
    };
  }
}
