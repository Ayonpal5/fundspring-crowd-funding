import "dotenv/config";
import bcrypt from "bcryptjs";
import { connectDb, col } from "./db.js";

await connectDb();

const adminEmail = "admin@fundspring.dev";
const existing = await col("users").findOne({ email: adminEmail });
if (!existing) {
  await col("users").insertOne({
    name: "FundSpring Admin",
    email: adminEmail,
    photoURL: "https://images.unsplash.com/photo-1560250097-0b93528c311a?q=80&w=400&auto=format&fit=crop",
    role: "Admin",
    credits: 0,
    raisedCredits: 0,
    passwordHash: await bcrypt.hash("Admin@12345", 10),
    createdAt: new Date()
  });
}

console.log("Seed complete. Admin: admin@fundspring.dev / Admin@12345");
process.exit(0);
