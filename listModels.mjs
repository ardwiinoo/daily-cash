import pg from "pg";
import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

async function checkModels() {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  
  try {
    const res = await pool.query('SELECT "geminiApiKey" FROM "User" WHERE "geminiApiKey" IS NOT NULL LIMIT 1');
    if (res.rows.length === 0) {
      console.log("No API Key found");
      process.exit(1);
    }
    const key = res.rows[0].geminiApiKey;
    
    console.log("Fetching models...");
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${key}`);
    const data = await response.json();
    console.log("Models available:", data.models.map(m => m.name));
  } catch (err) {
    console.error("Error:", err);
  } finally {
    pool.end();
  }
}

checkModels();
