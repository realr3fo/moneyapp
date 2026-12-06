import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as schema from './schema';

const url = process.env.DATABASE_URL;
export const sql = url ? postgres(url, { max: 1, prepare: false }) : null;
export const db = sql ? drizzle(sql, { schema }) : null;
