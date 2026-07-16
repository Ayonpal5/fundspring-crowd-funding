import { MongoClient, ObjectId } from "mongodb";

let client;
let database;

export const oid = (id) => new ObjectId(id);

export async function connectDb() {
  if (database) return database;
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required");
  client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  database = client.db();
  await ensureIndexes(database);
  return database;
}

async function ensureIndexes(db) {
  await db.collection("users").createIndex({ email: 1 }, { unique: true });
  await db.collection("campaigns").createIndex({ status: 1, deadline: 1 });
  await db.collection("contributions").createIndex({ supporter_email: 1, status: 1 });
  await db.collection("notifications").createIndex({ toEmail: 1, time: -1 });
}

export function col(name) {
  if (!database) throw new Error("Database is not connected");
  return database.collection(name);
}
