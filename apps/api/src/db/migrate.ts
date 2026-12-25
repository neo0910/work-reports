import { migrate } from "drizzle-orm/postgres-js/migrator";
import { db, sql } from "../db.ts";

await migrate(db, { migrationsFolder: new URL("../../drizzle", import.meta.url).pathname });
await sql.end();
console.log("migrations applied");
