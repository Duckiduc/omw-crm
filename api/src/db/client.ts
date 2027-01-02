import { Pool, type PoolClient, type Transaction } from "@db/postgres";
import { env } from "../config/env.ts";

export const pool = new Pool(
  {
    hostname: env.dbHost,
    port: env.dbPort,
    database: env.dbName,
    user: env.dbUser,
    password: env.dbPassword,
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
