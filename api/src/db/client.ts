import { Pool, type PoolClient, type Transaction } from "@db/postgres";
import { env } from "../config/env.ts";

// The driver sends every statement in several small packets. Without this, Linux
// holds the later ones back for 40 ms each time. It has no option for it, so
// the connections it opens are changed here.
const connect = Deno.connect;
Deno.connect = (async (options: Deno.ConnectOptions) => {
  const connection = await connect(options);
  connection.setNoDelay();
  return connection;
}) as typeof Deno.connect;

export const pool = new Pool(
  {
    hostname: env.dbHost,
    port: env.dbPort,
    database: env.dbName,
    user: env.dbUser,
    password: env.dbPassword,
    // Compiling a query takes longer than running any of these.
    options: { jit: "off" },
    // The driver gives these as text otherwise. Amounts read as NUMERIC stay text, which is exact.
    controls: { decoders: { float8: Number } },
  },
  env.dbPoolSize,
  true,
);

export async function query<T>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const connection = await pool.connect();
  try {
    const result = await connection.queryObject<T>(sql, params);
    return result.rows;
  } finally {
    connection.release();
  }
}

export interface TxQuery {
  <T>(sql: string, params?: unknown[]): Promise<T[]>;
}

export async function withTransaction<T>(
  fn: (tx: TxQuery) => Promise<T>,
): Promise<T> {
  const connection: PoolClient = await pool.connect();
  const transaction: Transaction = connection.createTransaction(
    `tx_${crypto.randomUUID().replaceAll("-", "")}`,
  );
  try {
    await transaction.begin();
    const txQuery: TxQuery = async <U>(sql: string, params: unknown[] = []) => {
      const result = await transaction.queryObject<U>(sql, params);
      return result.rows;
    };
    const result = await fn(txQuery);
    await transaction.commit();
    return result;
  } catch (error) {
    // After a failed statement the driver has already rolled back, and says so by throwing.
    await transaction.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

export async function closePool(): Promise<void> {
  await pool.end();
}
