import jwt from "jsonwebtoken";
import { col } from "./db.js";

export async function auth(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    if (!token) return res.status(401).json({ message: "Missing access token" });
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = await col("users").findOne({ email: payload.email });
    if (!user) return res.status(401).json({ message: "User no longer exists" });
    req.user = user;
    next();
  } catch {
    res.status(401).json({ message: "Invalid or expired access token" });
  }
}

export const allowRoles = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user?.role)) {
    return res.status(403).json({ message: "You are not allowed to perform this action" });
  }
  next();
};
