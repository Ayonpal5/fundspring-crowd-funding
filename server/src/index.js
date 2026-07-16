import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import Stripe from "stripe";
import { connectDb, col, oid } from "./db.js";
import { auth, allowRoles } from "./middleware.js";

const app = express();
const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;
const roles = ["Supporter", "Creator", "Admin"];

app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_ORIGIN || true, credentials: true }));
app.use(express.json({ limit: "2mb" }));
app.use(morgan("dev"));

const tokenFor = (user) => jwt.sign({ email: user.email, role: user.role }, process.env.JWT_SECRET, { expiresIn: "7d" });
const publicUser = (user) => {
  const { passwordHash, ...safe } = user;
  return safe;
};
const notify = (data) => col("notifications").insertOne({ ...data, read: false, time: new Date() });

app.get("/", (_req, res) => res.json({ name: "FundSpring API", ok: true }));

app.post("/api/auth/register", async (req, res) => {
  const { name, email, photoURL, password, role } = req.body;
  if (!name || !email || !password || !roles.includes(role) || role === "Admin") return res.status(400).json({ message: "Valid name, email, password, and role are required" });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ message: "Enter a valid email address" });
  if (!/^(?=.*[A-Z])(?=.*\d).{8,}$/.test(password)) return res.status(400).json({ message: "Password needs 8 characters, one uppercase letter, and one number" });
  const exists = await col("users").findOne({ email: email.toLowerCase() });
  if (exists) return res.status(409).json({ message: "An account already exists with this email" });
  const user = {
    name,
    email: email.toLowerCase(),
    photoURL: photoURL || "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?q=80&w=400&auto=format&fit=crop",
    role,
    credits: role === "Supporter" ? 50 : 20,
    raisedCredits: 0,
    passwordHash: await bcrypt.hash(password, 10),
    createdAt: new Date()
  };
  const result = await col("users").insertOne(user);
  res.status(201).json({ token: tokenFor(user), user: publicUser({ ...user, _id: result.insertedId }) });
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body;
  const user = await col("users").findOne({ email: String(email || "").toLowerCase() });
  if (!user || !(await bcrypt.compare(password || "", user.passwordHash))) return res.status(401).json({ message: "Incorrect email or password" });
  res.json({ token: tokenFor(user), user: publicUser(user) });
});

app.post("/api/auth/google", async (req, res) => {
  const { name, email, photoURL, role = "Supporter" } = req.body;
  if (!email) return res.status(400).json({ message: "Google email is required" });
  let user = await col("users").findOne({ email: email.toLowerCase() });
  if (!user) {
    user = { name: name || "Google User", email: email.toLowerCase(), photoURL, role: role === "Creator" ? "Creator" : "Supporter", credits: role === "Creator" ? 20 : 50, raisedCredits: 0, passwordHash: await bcrypt.hash(crypto.randomUUID(), 10), createdAt: new Date() };
    const result = await col("users").insertOne(user);
    user._id = result.insertedId;
  }
  res.json({ token: tokenFor(user), user: publicUser(user) });
});

app.get("/api/me", auth, (req, res) => res.json(publicUser(req.user)));

app.get("/api/home", async (_req, res) => {
  const topCampaigns = await col("campaigns").find({ status: "approved" }).sort({ amount_raised: -1 }).limit(6).toArray();
  res.json({ topCampaigns });
});

app.get("/api/notifications", auth, async (req, res) => {
  const rows = await col("notifications").find({ toEmail: req.user.email }).sort({ time: -1 }).limit(30).toArray();
  res.json(rows);
});

app.get("/api/campaigns", auth, async (req, res) => {
  const now = new Date();
  const query = req.user.role === "Supporter" ? { status: "approved", deadline: { $gte: now } } : {};
  if (req.query.mine === "true") query.creator_email = req.user.email;
  const campaigns = await col("campaigns").find(query).sort({ deadline: -1 }).toArray();
  res.json(campaigns);
});

app.get("/api/campaigns/:id", auth, async (req, res) => {
  const campaign = await col("campaigns").findOne({ _id: oid(req.params.id) });
  if (!campaign) return res.status(404).json({ message: "Campaign not found" });
  res.json(campaign);
});

app.post("/api/campaigns", auth, allowRoles("Creator"), async (req, res) => {
  const body = req.body;
  const campaign = {
    title: body.title,
    story: body.story,
    category: body.category,
    funding_goal: Number(body.funding_goal),
    minimum_contribution: Number(body.minimum_contribution),
    deadline: new Date(body.deadline),
    reward_info: body.reward_info,
    image_url: body.image_url,
    creator_name: req.user.name,
    creator_email: req.user.email,
    amount_raised: 0,
    status: "pending",
    createdAt: new Date()
  };
  const result = await col("campaigns").insertOne(campaign);
  res.status(201).json({ ...campaign, _id: result.insertedId });
});

app.patch("/api/campaigns/:id", auth, allowRoles("Creator", "Admin"), async (req, res) => {
  const campaign = await col("campaigns").findOne({ _id: oid(req.params.id) });
  if (!campaign) return res.status(404).json({ message: "Campaign not found" });
  if (req.user.role === "Creator" && campaign.creator_email !== req.user.email) return res.status(403).json({ message: "Only the owner can update this campaign" });
  const allowed = req.user.role === "Admin" ? ["status"] : ["title", "story", "reward_info"];
  const update = {};
  for (const key of allowed) if (req.body[key] !== undefined) update[key] = req.body[key];
  await col("campaigns").updateOne({ _id: campaign._id }, { $set: update });
  if (update.status) await notify({ toEmail: campaign.creator_email, message: `Your campaign "${campaign.title}" was ${update.status} by the admin`, actionRoute: "/dashboard/my-campaigns" });
  res.json({ message: "Campaign updated" });
});

app.delete("/api/campaigns/:id", auth, allowRoles("Creator", "Admin"), async (req, res) => {
  const campaign = await col("campaigns").findOne({ _id: oid(req.params.id) });
  if (!campaign) return res.status(404).json({ message: "Campaign not found" });
  if (req.user.role === "Creator" && campaign.creator_email !== req.user.email) return res.status(403).json({ message: "Only the owner can delete this campaign" });
  const approved = await col("contributions").find({ campaign_id: String(campaign._id), status: "approved" }).toArray();
  for (const contribution of approved) {
    await col("users").updateOne({ email: contribution.supporter_email }, { $inc: { credits: contribution.contribution_amount } });
  }
  await col("contributions").deleteMany({ campaign_id: String(campaign._id) });
  await col("campaigns").deleteOne({ _id: campaign._id });
  res.json({ message: "Campaign deleted and approved supporters refunded" });
});

app.post("/api/contributions", auth, allowRoles("Supporter"), async (req, res) => {
  const { campaign_id, contribution_amount, message = "" } = req.body;
  const amount = Number(contribution_amount);
  const campaign = await col("campaigns").findOne({ _id: oid(campaign_id), status: "approved" });
  if (!campaign) return res.status(404).json({ message: "Approved campaign not found" });
  if (amount < campaign.minimum_contribution) return res.status(400).json({ message: `Minimum contribution is ${campaign.minimum_contribution} credits` });
  if (req.user.credits < amount) return res.status(400).json({ message: "Insufficient credit" });
  await col("users").updateOne({ email: req.user.email }, { $inc: { credits: -amount } });
  const contribution = {
    campaign_id: String(campaign._id),
    campaign_title: campaign.title,
    contribution_amount: amount,
    message,
    supporter_email: req.user.email,
    supporter_name: req.user.name,
    creator_name: campaign.creator_name,
    creator_email: campaign.creator_email,
    current_date: new Date(),
    status: "pending"
  };
  const result = await col("contributions").insertOne(contribution);
  await notify({ toEmail: campaign.creator_email, message: `${req.user.name} contributed ${amount} credits to ${campaign.title}`, actionRoute: "/dashboard/creator-home" });
  res.status(201).json({ ...contribution, _id: result.insertedId });
});

app.get("/api/contributions", auth, async (req, res) => {
  const query = req.user.role === "Creator" ? { creator_email: req.user.email } : req.user.role === "Supporter" ? { supporter_email: req.user.email } : {};
  if (req.query.status) query.status = req.query.status;
  const page = Math.max(Number(req.query.page || 1), 1);
  const limit = Math.min(Math.max(Number(req.query.limit || 8), 1), 50);
  const total = await col("contributions").countDocuments(query);
  const data = await col("contributions").find(query).sort({ current_date: -1 }).skip((page - 1) * limit).limit(limit).toArray();
  res.json({ data, page, total, totalPages: Math.ceil(total / limit) || 1 });
});

app.patch("/api/contributions/:id/status", auth, allowRoles("Creator"), async (req, res) => {
  const contribution = await col("contributions").findOne({ _id: oid(req.params.id), creator_email: req.user.email });
  if (!contribution || contribution.status !== "pending") return res.status(404).json({ message: "Pending contribution not found" });
  const status = req.body.status;
  if (!["approved", "rejected"].includes(status)) return res.status(400).json({ message: "Status must be approved or rejected" });
  await col("contributions").updateOne({ _id: contribution._id }, { $set: { status } });
  if (status === "approved") {
    await col("campaigns").updateOne({ _id: oid(contribution.campaign_id) }, { $inc: { amount_raised: contribution.contribution_amount } });
    await col("users").updateOne({ email: req.user.email }, { $inc: { raisedCredits: contribution.contribution_amount } });
  } else {
    await col("users").updateOne({ email: contribution.supporter_email }, { $inc: { credits: contribution.contribution_amount } });
  }
  await notify({ toEmail: contribution.supporter_email, message: `Your contribution of ${contribution.contribution_amount} credits to ${contribution.campaign_title} was ${status} by ${req.user.name}`, actionRoute: "/dashboard/supporter-home" });
  res.json({ message: `Contribution ${status}` });
});

app.get("/api/withdrawals", auth, async (req, res) => {
  const query = req.user.role === "Creator" ? { creator_email: req.user.email } : req.query.status ? { status: req.query.status } : {};
  const rows = await col("withdrawals").find(query).sort({ withdraw_date: -1 }).toArray();
  res.json(rows);
});

app.post("/api/withdrawals", auth, allowRoles("Creator"), async (req, res) => {
  const credits = Number(req.body.withdrawal_credit);
  if (credits < 200 || credits > req.user.raisedCredits) return res.status(400).json({ message: "Withdrawal requires at least 200 available raised credits" });
  const withdrawal = { creator_email: req.user.email, creator_name: req.user.name, withdrawal_credit: credits, withdrawal_amount: credits / 20, payment_system: req.body.payment_system, account_number: req.body.account_number, withdraw_date: new Date(), status: "pending" };
  const result = await col("withdrawals").insertOne(withdrawal);
  res.status(201).json({ ...withdrawal, _id: result.insertedId });
});

app.patch("/api/withdrawals/:id/success", auth, allowRoles("Admin"), async (req, res) => {
  const withdrawal = await col("withdrawals").findOne({ _id: oid(req.params.id), status: "pending" });
  if (!withdrawal) return res.status(404).json({ message: "Pending withdrawal not found" });
  await col("withdrawals").updateOne({ _id: withdrawal._id }, { $set: { status: "approved", paidAt: new Date() } });
  await col("users").updateOne({ email: withdrawal.creator_email }, { $inc: { raisedCredits: -withdrawal.withdrawal_credit } });
  await notify({ toEmail: withdrawal.creator_email, message: `Your withdrawal request for $${withdrawal.withdrawal_amount} was approved`, actionRoute: "/dashboard/payment-history" });
  res.json({ message: "Withdrawal marked as paid" });
});

app.post("/api/payments", auth, allowRoles("Supporter"), async (req, res) => {
  const { credits, price } = req.body;
  const payment = { user_email: req.user.email, user_name: req.user.name, credits: Number(credits), price: Number(price), provider: stripe ? "stripe" : "dummy", status: "paid", paidAt: new Date() };
  if (stripe) payment.stripeNote = "Stripe key configured; connect PaymentIntents on deployment checkout page";
  const result = await col("payments").insertOne(payment);
  await col("users").updateOne({ email: req.user.email }, { $inc: { credits: Number(credits) } });
  res.status(201).json({ ...payment, _id: result.insertedId });
});

app.get("/api/payments", auth, async (req, res) => {
  const query = req.user.role === "Supporter" ? { user_email: req.user.email } : {};
  const rows = await col("payments").find(query).sort({ paidAt: -1 }).toArray();
  res.json(rows);
});

app.post("/api/reports", auth, allowRoles("Supporter"), async (req, res) => {
  const campaign = await col("campaigns").findOne({ _id: oid(req.body.campaign_id) });
  if (!campaign) return res.status(404).json({ message: "Campaign not found" });
  const report = { reporter_name: req.user.name, reporter_email: req.user.email, campaign_id: String(campaign._id), campaign_title: campaign.title, reason: req.body.reason, date: new Date(), status: "open" };
  const result = await col("reports").insertOne(report);
  res.status(201).json({ ...report, _id: result.insertedId });
});

app.get("/api/reports", auth, allowRoles("Admin"), async (_req, res) => {
  res.json(await col("reports").find().sort({ date: -1 }).toArray());
});

app.get("/api/users", auth, allowRoles("Admin"), async (_req, res) => {
  const users = await col("users").find({}, { projection: { passwordHash: 0 } }).sort({ createdAt: -1 }).toArray();
  res.json(users);
});

app.patch("/api/users/:id/role", auth, allowRoles("Admin"), async (req, res) => {
  if (!roles.includes(req.body.role)) return res.status(400).json({ message: "Invalid role" });
  await col("users").updateOne({ _id: oid(req.params.id) }, { $set: { role: req.body.role } });
  res.json({ message: "Role updated" });
});

app.delete("/api/users/:id", auth, allowRoles("Admin"), async (req, res) => {
  await col("users").deleteOne({ _id: oid(req.params.id) });
  res.json({ message: "User removed" });
});

app.get("/api/stats", auth, async (req, res) => {
  if (req.user.role === "Admin") {
    const [supporters, creators, creditAgg, payments] = await Promise.all([
      col("users").countDocuments({ role: "Supporter" }),
      col("users").countDocuments({ role: "Creator" }),
      col("users").aggregate([{ $group: { _id: null, credits: { $sum: "$credits" } } }]).toArray(),
      col("payments").countDocuments({ status: "paid" })
    ]);
    return res.json({ supporters, creators, totalCredits: creditAgg[0]?.credits || 0, payments });
  }
  if (req.user.role === "Creator") {
    const campaigns = await col("campaigns").find({ creator_email: req.user.email }).toArray();
    return res.json({ totalCampaigns: campaigns.length, activeCampaigns: campaigns.filter((c) => new Date(c.deadline) >= new Date()).length, totalRaised: campaigns.reduce((sum, c) => sum + (c.amount_raised || 0), 0), raisedCredits: req.user.raisedCredits || 0 });
  }
  const rows = await col("contributions").find({ supporter_email: req.user.email }).toArray();
  res.json({ totalContributions: rows.length, pendingContributions: rows.filter((r) => r.status === "pending").length, totalApprovedAmount: rows.filter((r) => r.status === "approved").reduce((sum, r) => sum + r.contribution_amount, 0) });
});

const port = process.env.PORT || 5000;
await connectDb();
app.listen(port, () => console.log(`FundSpring API running on ${port}`));
