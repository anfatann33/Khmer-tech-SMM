import EmbeddedPostgres from "embedded-postgres";
import fs from "node:fs";
import path from "node:path";

const dataDir = path.resolve(process.cwd(), ".pgdata");
const port = Number(process.env.LOCAL_PG_PORT || 5433);
const dbName = process.env.LOCAL_PG_DB || "khmertech_smm";

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: "postgres",
  password: "postgres",
  port,
  persistent: true,
});

async function main() {
  const isInitialized = fs.existsSync(path.join(dataDir, "PG_VERSION"));
  if (!isInitialized) {
    console.log(`[local-postgres] Initializing PostgreSQL cluster in ${dataDir}...`);
    await pg.initialise();
  }

  console.log(`[local-postgres] Starting PostgreSQL on 127.0.0.1:${port}...`);
  await pg.start();

  try {
    const client = pg.getPgClient("postgres");
    await client.connect();
    const res = await client.query(
      "SELECT pg_encoding_to_char(encoding) AS enc FROM pg_database WHERE datname = $1",
      [dbName]
    );
    if (res.rows.length === 0) {
      await client.query(
        `CREATE DATABASE "${dbName}" WITH ENCODING 'UTF8' TEMPLATE template0`
      );
      console.log(`[local-postgres] Created UTF8 database "${dbName}".`);
    } else if (res.rows[0].enc !== "UTF8") {
      await client.query(`DROP DATABASE "${dbName}"`);
      await client.query(
        `CREATE DATABASE "${dbName}" WITH ENCODING 'UTF8' TEMPLATE template0`
      );
      console.log(`[local-postgres] Recreated "${dbName}" with UTF8 encoding.`);
    } else {
      console.log(`[local-postgres] Database "${dbName}" (UTF8) already exists.`);
    }
    await client.end();
  } catch (err) {
    throw err;
  }

  console.log(
    `[local-postgres] Ready: postgresql://postgres:postgres@127.0.0.1:${port}/${dbName}?schema=public`
  );

  const shutdown = async () => {
    console.log("\n[local-postgres] Stopping PostgreSQL...");
    try {
      await pg.stop();
    } catch {
      // ignore shutdown error
    }
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("[local-postgres] Failed to start:", err);
  process.exit(1);
});
