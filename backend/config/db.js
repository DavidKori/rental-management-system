// config/db.js
import mysql from "mysql2/promise";

export const pool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true,
});

// Test database connection
async function connectDB() {
  try {
    const connection = await pool.getConnection();
    console.log("✅ MySQL Database connected successfully!");
    connection.release();
  } catch (error) {
    console.error("❌ MySQL Database connection failed:", error.message);
    process.exit(1);
  }
}
connectDB();

// Reusable query function.
// Returns [result, fields] — the standard mysql2/promise tuple.
//   SELECT            → const [rows] = await query(...)     (rows = array of rows)
//   INSERT/UPDATE/DELETE → const [result] = await query(...) (result = { insertId, affectedRows, ... })
// config/db.js
export async function query(sql, params = []) {
  const [result, fields] = await pool.execute(sql, params);
  return [result, fields];
}
export default pool;
