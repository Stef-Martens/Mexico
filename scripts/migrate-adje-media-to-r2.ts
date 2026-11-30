/**
 * One-time migration: move adje proof media from Supabase Storage
 * (bucket "ad-fundums") to Cloudflare R2, and point media_url at R2.
 *
 *   npx tsx scripts/migrate-adje-media-to-r2.ts --dry-run   # show what would happen
 *   npx tsx scripts/migrate-adje-media-to-r2.ts             # copy + update DB
 *   npx tsx scripts/migrate-adje-media-to-r2.ts --delete-supabase
 *       # afterwards: empty the Supabase "ad-fundums" bucket
 *       # (refuses while any row still points at Supabase)
 *
 * Safe to re-run: rows already pointing at R2 are skipped.
 */
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = resolve(__dirname, "../.env.local");

for (const line of readFileSync(envPath, "utf8").split("\n")) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) continue;
  const eq = trimmed.indexOf("=");
  if (eq === -1) continue;
  const key = trimmed.slice(0, eq);
  const value = trimmed.slice(eq + 1);
  if (!process.env[key]) process.env[key] = value;
}

const BUCKET = "ad-fundums";
const SUPABASE_MARKER = `/storage/v1/object/public/${BUCKET}/`;

const dryRun = process.argv.includes("--dry-run");
const deleteSupabase = process.argv.includes("--delete-supabase");

async function main() {
  const { createClient } = await import("@supabase/supabase-js");
  const { putR2Object, getR2PublicUrl } = await import("../lib/r2");

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );

  const { data: rows, error } = await supabase
    .from("ad_fundums")
    .select("id, media_url, media_type")
    .like("media_url", `%${SUPABASE_MARKER}%`);
  if (error) throw error;

  if (deleteSupabase) {
    if (rows.length > 0) {
      console.error(
        `Refusing to delete: ${rows.length} row(s) still point at Supabase. Run the migration first.`,
      );
      process.exit(1);
    }
    await emptySupabaseBucket(supabase);
    return;
  }

  console.log(
    `${rows.length} adje(s) still on Supabase Storage${dryRun ? " (dry run)" : ""}`,
  );

  let migrated = 0;
  let failed = 0;
  for (const row of rows) {
    const key = decodeURIComponent(
      row.media_url!.split(SUPABASE_MARKER)[1].split("?")[0],
    );
    const newUrl = getR2PublicUrl(key);

    if (dryRun) {
      console.log(`  would move ${key}\n    -> ${newUrl}`);
      continue;
    }

    try {
      const { data: blob, error: dlErr } = await supabase.storage
        .from(BUCKET)
        .download(key);
      if (dlErr || !blob) throw dlErr ?? new Error("empty download");

      const body = new Uint8Array(await blob.arrayBuffer());
      const contentType =
        blob.type ||
        (row.media_type === "video" ? "video/mp4" : "application/octet-stream");
      await putR2Object(key, body, contentType);

      // Confirm the public URL actually serves the file before switching over.
      const head = await fetch(newUrl, { method: "HEAD" });
      if (!head.ok) {
        throw new Error(
          `public URL returned ${head.status}: is public access enabled on the bucket and R2_PUBLIC_URL correct?`,
        );
      }

      const { error: updErr } = await supabase
        .from("ad_fundums")
        .update({ media_url: newUrl })
        .eq("id", row.id);
      if (updErr) throw updErr;

      migrated++;
      console.log(
        `  ok   ${key} (${(body.byteLength / 1e6).toFixed(1)} MB) [${migrated}/${rows.length}]`,
      );
    } catch (e) {
      failed++;
      console.error(`  FAIL ${key}:`, e instanceof Error ? e.message : e);
    }
  }

  if (!dryRun) {
    console.log(`\nDone: ${migrated} migrated, ${failed} failed.`);
    if (failed === 0) {
      console.log(
        "Check a few adjes in the app, then run with --delete-supabase to free the space.",
      );
    } else {
      process.exit(1);
    }
  }
}

async function emptySupabaseBucket(
  supabase: import("@supabase/supabase-js").SupabaseClient,
) {
  const paths: string[] = [];
  async function walk(prefix: string) {
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase.storage
        .from(BUCKET)
        .list(prefix, { limit: 1000, offset });
      if (error) throw error;
      for (const obj of data) {
        const path = prefix ? `${prefix}/${obj.name}` : obj.name;
        if (obj.id === null) await walk(path);
        else paths.push(path);
      }
      if (data.length < 1000) break;
    }
  }
  await walk("");

  console.log(`Deleting ${paths.length} file(s) from Supabase bucket "${BUCKET}"`);
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await supabase.storage
      .from(BUCKET)
      .remove(paths.slice(i, i + 100));
    if (error) throw error;
  }
  console.log("Supabase bucket emptied.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
