import dotenv from 'dotenv';
// Keep deployment/test environment variables authoritative over local .env.
dotenv.config();
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

// Chỉ sử dụng duy nhất CSDL Local PostgreSQL
const databaseUrl = process.env.DATABASE_URL;
console.log("🔌 Prisma Config: Database Local URL =", databaseUrl ? databaseUrl.replace(/:[^:]+@/, ":***@") : "Chưa định cấu hình!");

const pool = new Pool({
    connectionString: databaseUrl,
    // Pooler Supabase (session mode) chỉ cho 15 kết nối chung: script chạy tay nên đặt PG_POOL_MAX nhỏ.
    max: Number(process.env.PG_POOL_MAX) || 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
});

pool.on('error', (err) => {
    console.warn('⚠️ [pg.Pool] Client idle connection warning:', err.message);
});

const adapter = new PrismaPg(pool);

export const prisma = new PrismaClient({
    adapter,
    transactionOptions: {
        maxWait: 10000,
        timeout: 30000,
    }
});



