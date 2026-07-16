import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Navigate, Route, Routes, useNavigate, useParams } from "react-router-dom";
import "./styles.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
const repoUrl = import.meta.env.VITE_CLIENT_REPOSITORY_URL || "https://github.com/";
const imgbbKey = import.meta.env.VITE_IMGBB_API_KEY;
const AuthContext = createContext(null);

async function request(path, options = {}) {
  const token = localStorage.getItem("fundspring-token");
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {})
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Something went wrong");
  return data;
}

async function uploadToImgBB(file) {
  if (!file || !file.size) return "";
  if (!imgbbKey) throw new Error("Add VITE_IMGBB_API_KEY to upload images, or paste an image URL instead");
  const body = new FormData();
  body.append("image", file);
  const response = await fetch(`https://api.imgbb.com/1/upload?key=${imgbbKey}`, { method: "POST", body });
  const data = await response.json();
  if (!response.ok || !data?.data?.url) throw new Error(data?.error?.message || "Image upload failed");
  return data.data.url;
}

async function formPayload(form, imagePairs = []) {
  const data = new FormData(form);
  const payload = Object.fromEntries(data);
  for (const [fileField, urlField] of imagePairs) {
    const uploaded = await uploadToImgBB(data.get(fileField));
    delete payload[fileField];
    if (uploaded) payload[urlField] = uploaded;
  }
  return payload;
}

function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(localStorage.getItem("fundspring-token")));

  useEffect(() => {
    if (!localStorage.getItem("fundspring-token")) return;
    request("/me")
      .then(setUser)
      .catch(() => localStorage.removeItem("fundspring-token"))
      .finally(() => setLoading(false));
  }, []);

  const value = useMemo(() => ({
    user,
    loading,
    async login(payload) {
      const data = await request("/auth/login", { method: "POST", body: JSON.stringify(payload) });
      localStorage.setItem("fundspring-token", data.token);
      setUser(data.user);
    },
    async register(payload) {
      const data = await request("/auth/register", { method: "POST", body: JSON.stringify(payload) });
      localStorage.setItem("fundspring-token", data.token);
      setUser(data.user);
    },
    async googleLogin(role) {
      const email = prompt("Enter the Google email you want to use for this demo sign-in:");
      if (!email) return;
      const data = await request("/auth/google", { method: "POST", body: JSON.stringify({ email, name: email.split("@")[0], role }) });
      localStorage.setItem("fundspring-token", data.token);
      setUser(data.user);
    },
    async refresh() {
      const latest = await request("/me");
      setUser(latest);
    },
    logout() {
      localStorage.removeItem("fundspring-token");
      setUser(null);
    }
  }), [user, loading]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

const useAuth = () => useContext(AuthContext);

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<Shell><Home /></Shell>} />
          <Route path="/explore" element={<Shell><RequireAuth><Explore /></RequireAuth></Shell>} />
          <Route path="/campaign/:id" element={<Shell><RequireAuth><CampaignDetails /></RequireAuth></Shell>} />
          <Route path="/login" element={<Shell><Login /></Shell>} />
          <Route path="/register" element={<Shell><Register /></Shell>} />
          <Route path="/dashboard/*" element={<RequireAuth><Dashboard /></RequireAuth>} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

function Shell({ children }) {
  return (
    <>
      <Navbar />
      <main>{children}</main>
      <Footer />
    </>
  );
}

function Navbar() {
  const { user, logout } = useAuth();
  return (
    <header className="navbar">
      <Link className="brand" to="/">FundSpring</Link>
      <nav>
        <Link to={user ? "/explore" : "/login"}>Explore Campaigns</Link>
        {user ? <Link to="/dashboard">Dashboard</Link> : <Link to="/login">Login</Link>}
        {!user && <Link to="/register">Register</Link>}
        <a href={repoUrl}>Join as Developer</a>
      </nav>
      {user && (
        <div className="nav-profile">
          <strong>{user.credits} credits</strong>
          <img src={user.photoURL} alt={user.name} />
          <button onClick={logout}>Logout</button>
        </div>
      )}
    </header>
  );
}

function Footer() {
  return (
    <footer className="footer">
      <strong>FundSpring</strong>
      <span>Transparent credit-powered crowdfunding for builders and supporters.</span>
      <div>
        <a href="https://github.com/">GitHub</a>
        <a href="https://linkedin.com/">LinkedIn</a>
        <a href="https://facebook.com/">Facebook</a>
      </div>
    </footer>
  );
}

function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="loading">Checking your session...</div>;
  return user ? children : <Navigate to="/login" replace />;
}

function Home() {
  const [topCampaigns, setTopCampaigns] = useState([]);
  useEffect(() => { request("/home").then((data) => setTopCampaigns(data.topCampaigns || [])).catch(() => setTopCampaigns([])); }, []);
  const slides = [
    ["Back ideas that move communities", "Discover credible campaigns and contribute with platform credits."],
    ["Launch with confidence", "Creators can publish campaigns, review support, and withdraw approved funds."],
    ["A clearer funding experience", "Admins protect quality with approval, reporting, and withdrawal workflows."]
  ];
  return (
    <div>
      <section className="hero">
        <Carousel items={slides} render={([title, text]) => (
          <div className="hero-slide">
            <div>
              <p className="eyebrow">Credit-powered crowdfunding</p>
              <h1>{title}</h1>
              <p>{text}</p>
              <Link className="primary" to="/register">Start funding today</Link>
            </div>
          </div>
        )} />
      </section>
      <section className="section">
        <h2>Top Funded Campaigns</h2>
        <div className="card-grid">
          {(topCampaigns.length ? topCampaigns : sampleCampaigns).slice(0, 6).map((campaign) => <CampaignCard key={campaign._id || campaign.title} campaign={campaign} />)}
        </div>
      </section>
      <section className="section split">
        <div>
          <h2>How It Works</h2>
          <p>Supporters buy credits, contribute to approved campaigns, and track every pledge. Creators receive pending contributions, approve genuine support, and request withdrawals after reaching the minimum balance.</p>
        </div>
        <div className="steps">
          <span>1. Create or join</span><span>2. Fund campaigns</span><span>3. Review activity</span><span>4. Withdraw safely</span>
        </div>
      </section>
      <section className="section">
        <h2>Explore by Category</h2>
        <div className="pill-row">{["Technology", "Art", "Community", "Health", "Education", "Climate"].map((item) => <span key={item}>{item}</span>)}</div>
      </section>
      <section className="section impact">
        <div><strong>18k+</strong><span>credits moved</span></div>
        <div><strong>240</strong><span>campaign updates</span></div>
        <div><strong>97%</strong><span>reviewed on time</span></div>
      </section>
      <section className="section">
        <h2>Supporter Stories</h2>
        <Carousel items={testimonials} className="testimonial-carousel" render={(item) => (
          <div className="testimonial">
            <img src={item.photo} alt={item.name} />
            <blockquote>{item.quote}</blockquote>
            <strong>{item.name}</strong>
          </div>
        )} />
      </section>
    </div>
  );
}

function Carousel({ items, render, className = "" }) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setIndex((current) => (current + 1) % items.length), 3600);
    return () => clearInterval(timer);
  }, [items.length]);
  return (
    <div className={`carousel ${className}`}>
      <div className="carousel-track" style={{ transform: `translateX(-${index * 100}%)` }}>
        {items.map((item, itemIndex) => <div className="carousel-slide" key={item.name || item[0] || itemIndex}>{render(item)}</div>)}
      </div>
      <div className="carousel-dots">
        {items.map((item, dotIndex) => <button aria-label={`Show slide ${dotIndex + 1}`} className={dotIndex === index ? "active" : ""} key={item.name || item[0] || dotIndex} onClick={() => setIndex(dotIndex)} />)}
      </div>
    </div>
  );
}

function Login() {
  const { login, googleLogin } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    try {
      await login(Object.fromEntries(new FormData(event.currentTarget)));
      navigate("/dashboard");
    } catch (err) {
      setError(err.message);
    }
  }
  return <AuthCard title="Welcome back" onSubmit={submit} error={error} google={() => googleLogin("Supporter")} fields={["email", "password"]} button="Login" />;
}

function Register() {
  const { register, googleLogin } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    try {
      await register(await formPayload(event.currentTarget, [["photoFile", "photoURL"]]));
      navigate("/dashboard");
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <AuthCard title="Create your account" onSubmit={submit} error={error} google={() => googleLogin("Supporter")} button="Register">
      <input name="name" placeholder="Full name" required />
      <input name="email" type="email" placeholder="Email address" required />
      <input name="photoURL" placeholder="Profile picture URL" />
      <input name="photoFile" type="file" accept="image/*" />
      <input name="password" type="password" placeholder="Strong password" required />
      <select name="role" defaultValue="Supporter"><option>Supporter</option><option>Creator</option></select>
    </AuthCard>
  );
}

function AuthCard({ title, onSubmit, error, google, fields, button, children }) {
  return (
    <section className="auth-page">
      <form className="auth-card" onSubmit={onSubmit}>
        <h1>{title}</h1>
        {children || fields.map((field) => <input key={field} name={field} type={field} placeholder={field === "email" ? "Email address" : "Password"} required />)}
        {error && <p className="error">{error}</p>}
        <button className="primary">{button}</button>
        <button type="button" className="ghost" onClick={google}>Continue with Google</button>
      </form>
    </section>
  );
}

function Dashboard() {
  const { user } = useAuth();
  const nav = {
    Supporter: [["Home", ""], ["Explore Campaigns", "explore"], ["My Contributions", "my-contributions"], ["Purchase Credit", "purchase-credit"], ["Payment History", "payment-history"]],
    Creator: [["Home", ""], ["Add New Campaign", "add-campaign"], ["My Campaigns", "my-campaigns"], ["Withdrawals", "withdrawals"], ["Payment History", "payment-history"]],
    Admin: [["Home", ""], ["Manage Users", "manage-users"], ["Manage Campaigns", "manage-campaigns"], ["Withdrawal Requests", "withdrawal-requests"], ["Reports", "reports"]]
  }[user.role];
  return (
    <div className="dashboard">
      <aside>
        <Link className="brand" to="/">FundSpring</Link>
        <div className="dash-user"><img src={user.photoURL} alt={user.name} /><strong>{user.name}</strong><span>{user.role}</span><span>{user.credits} credits</span></div>
        {nav.map(([label, path]) => <Link key={label} to={`/dashboard/${path}`}>{label}</Link>)}
      </aside>
      <section className="dash-main">
        <div className="dash-top"><h1>{user.role} Dashboard</h1><Notifications /></div>
        <Routes>
          <Route path="/" element={<RoleHome />} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/add-campaign" element={<AddCampaign />} />
          <Route path="/my-campaigns" element={<MyCampaigns />} />
          <Route path="/my-contributions" element={<MyContributions />} />
          <Route path="/purchase-credit" element={<PurchaseCredit />} />
          <Route path="/withdrawals" element={<Withdrawals />} />
          <Route path="/payment-history" element={<PaymentHistory />} />
          <Route path="/manage-users" element={<ManageUsers />} />
          <Route path="/manage-campaigns" element={<ManageCampaigns />} />
          <Route path="/withdrawal-requests" element={<WithdrawalRequests />} />
          <Route path="/reports" element={<Reports />} />
        </Routes>
      </section>
    </div>
  );
}

function Notifications() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  useEffect(() => {
    const close = () => setOpen(false);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);
  async function toggle(event) {
    event.stopPropagation();
    if (!open) setItems(await request("/notifications"));
    setOpen(!open);
  }
  return <div className="notifications"><button onClick={toggle}>Notifications</button>{open && <div className="popover">{items.length ? items.map((n) => <Link key={n._id} to={n.actionRoute}>{n.message}</Link>) : <span>No notifications yet</span>}</div>}</div>;
}

function RoleHome() {
  const { user } = useAuth();
  const [stats, setStats] = useState({});
  const [pending, setPending] = useState([]);
  const [approved, setApproved] = useState([]);
  useEffect(() => {
    request("/stats").then(setStats);
    if (user.role === "Creator") request("/contributions?status=pending").then((r) => setPending(r.data));
    if (user.role === "Supporter") request("/contributions?status=approved").then((r) => setApproved(r.data));
  }, [user.role]);
  if (user.role === "Admin") return <Stats stats={[["Supporters", stats.supporters], ["Creators", stats.creators], ["Available Credits", stats.totalCredits], ["Payments Processed", stats.payments]]} />;
  if (user.role === "Creator") return <><Stats stats={[["Campaigns", stats.totalCampaigns], ["Active", stats.activeCampaigns], ["Raised", stats.totalRaised], ["Withdrawable", stats.raisedCredits]]} /><ContributionReview rows={pending} setRows={setPending} /></>;
  return <><Stats stats={[["Contributions", stats.totalContributions], ["Pending", stats.pendingContributions], ["Approved Credits", stats.totalApprovedAmount]]} /><DataTable rows={approved} columns={["campaign_title", "contribution_amount", "creator_name", "status"]} /></>;
}

function Stats({ stats }) {
  return <div className="stats">{stats.map(([label, value]) => <div key={label}><strong>{value ?? 0}</strong><span>{label}</span></div>)}</div>;
}

function ContributionReview({ rows, setRows }) {
  async function update(id, status) {
    await request(`/contributions/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
    setRows(rows.filter((row) => row._id !== id));
  }
  return <section className="panel"><h2>Contributions To Review</h2><DataTable rows={rows} columns={["supporter_name", "campaign_title", "contribution_amount", "message"]} actions={(row) => <><button onClick={() => update(row._id, "approved")}>Approve</button><button onClick={() => update(row._id, "rejected")}>Reject</button></>} /></section>;
}

function Explore() {
  const [campaigns, setCampaigns] = useState([]);
  useEffect(() => { request("/campaigns").then(setCampaigns); }, []);
  return <section className="section compact"><h2>Explore Campaigns</h2><div className="card-grid">{campaigns.map((campaign) => <CampaignCard key={campaign._id} campaign={campaign} link />)}</div></section>;
}

function CampaignCard({ campaign, link }) {
  return <article className="campaign-card"><img src={campaign.image_url} alt={campaign.title} /><div><h3>{campaign.title}</h3><p>{campaign.creator_name}</p><span>{campaign.amount_raised || 0} credits raised</span>{link && <Link className="small-link" to={`/campaign/${campaign._id}`}>View Details</Link>}</div></article>;
}

function CampaignDetails() {
  const { id } = useParams();
  const { refresh } = useAuth();
  const [campaign, setCampaign] = useState(null);
  const [message, setMessage] = useState("");
  useEffect(() => { request(`/campaigns/${id}`).then(setCampaign); }, [id]);
  async function contribute(event) {
    event.preventDefault();
    await request("/contributions", { method: "POST", body: JSON.stringify({ campaign_id: id, ...Object.fromEntries(new FormData(event.currentTarget)) }) });
    await refresh();
    setMessage("Contribution submitted for creator review.");
    event.currentTarget.reset();
  }
  async function report() {
    const reason = prompt("Why are you reporting this campaign?");
    if (reason) await request("/reports", { method: "POST", body: JSON.stringify({ campaign_id: id, reason }) });
  }
  if (!campaign) return <div className="loading">Loading campaign...</div>;
  return <section className="details"><img src={campaign.image_url} alt={campaign.title} /><div><h1>{campaign.title}</h1><p>{campaign.story}</p><p><strong>Goal:</strong> {campaign.funding_goal} credits | <strong>Raised:</strong> {campaign.amount_raised} credits</p><p><strong>Reward:</strong> {campaign.reward_info}</p><form onSubmit={contribute}><input name="contribution_amount" type="number" min={campaign.minimum_contribution} placeholder={`Minimum ${campaign.minimum_contribution} credits`} required /><textarea name="message" placeholder="Message to the creator" /><button className="primary">Contribute</button></form><button className="ghost" onClick={report}>Report Campaign</button>{message && <p className="success">{message}</p>}</div></section>;
}

function AddCampaign() {
  const navigate = useNavigate();
  async function submit(event) {
    event.preventDefault();
    await request("/campaigns", { method: "POST", body: JSON.stringify(await formPayload(event.currentTarget, [["imageFile", "image_url"]])) });
    navigate("/dashboard/my-campaigns");
  }
  return <CampaignForm title="Add New Campaign" onSubmit={submit} />;
}

function CampaignForm({ title, onSubmit }) {
  return <form className="form-grid panel" onSubmit={onSubmit}><h2>{title}</h2><input name="title" placeholder="Campaign title" required /><textarea name="story" placeholder="Campaign story" required /><select name="category"><option>Technology</option><option>Art</option><option>Community</option><option>Health</option></select><input name="funding_goal" type="number" placeholder="Funding goal" required /><input name="minimum_contribution" type="number" placeholder="Minimum contribution" required /><input name="deadline" type="date" required /><input name="reward_info" placeholder="Reward info" required /><input name="image_url" placeholder="Campaign image URL" /><input name="imageFile" type="file" accept="image/*" /><button className="primary">Add Campaign</button></form>;
}

function MyCampaigns() {
  const [rows, setRows] = useState([]);
  useEffect(() => { request("/campaigns?mine=true").then(setRows); }, []);
  async function remove(id) {
    if (!confirm("Delete this campaign and refund approved supporters?")) return;
    await request(`/campaigns/${id}`, { method: "DELETE" });
    setRows(rows.filter((row) => row._id !== id));
  }
  async function update(row) {
    const title = prompt("Campaign title", row.title);
    const story = prompt("Campaign story", row.story);
    const reward_info = prompt("Reward info", row.reward_info);
    if (!title || !story || !reward_info) return;
    await request(`/campaigns/${row._id}`, { method: "PATCH", body: JSON.stringify({ title, story, reward_info }) });
    setRows(rows.map((item) => item._id === row._id ? { ...item, title, story, reward_info } : item));
  }
  return <section className="panel"><h2>My Campaigns</h2><DataTable rows={rows} columns={["title", "deadline", "funding_goal", "amount_raised", "status"]} actions={(row) => <><button onClick={() => update(row)}>Update</button><button onClick={() => remove(row._id)}>Delete</button></>} /></section>;
}

function MyContributions() {
  const [state, setState] = useState({ data: [], page: 1, totalPages: 1 });
  useEffect(() => { request(`/contributions?page=${state.page}&limit=6`).then(setState); }, [state.page]);
  return <section className="panel"><h2>My Contributions</h2><DataTable rows={state.data} columns={["campaign_title", "contribution_amount", "creator_name", "status", "current_date"]} /><div className="pager"><button disabled={state.page <= 1} onClick={() => setState({ ...state, page: state.page - 1 })}>Previous</button><span>Page {state.page} of {state.totalPages}</span><button disabled={state.page >= state.totalPages} onClick={() => setState({ ...state, page: state.page + 1 })}>Next</button></div></section>;
}

function PurchaseCredit() {
  const { refresh } = useAuth();
  const [message, setMessage] = useState("");
  const packs = [[100, 10], [300, 25], [800, 60], [1500, 110]];
  async function buy(credits, price) {
    await request("/payments", { method: "POST", body: JSON.stringify({ credits, price }) });
    await refresh();
    setMessage(`${credits} credits added to your account.`);
  }
  return <section className="panel"><h2>Purchase Credit</h2><div className="card-grid">{packs.map(([credits, price]) => <button className="credit-card" key={credits} onClick={() => buy(credits, price)}><strong>{credits} credits</strong><span>${price}</span></button>)}</div>{message && <p className="success">{message}</p>}</section>;
}

function Withdrawals() {
  const { user } = useAuth();
  const [rows, setRows] = useState([]);
  const [credits, setCredits] = useState(200);
  useEffect(() => { request("/withdrawals").then(setRows); }, []);
  async function submit(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const row = await request("/withdrawals", { method: "POST", body: JSON.stringify(data) });
    setRows([row, ...rows]);
  }
  return <section className="panel"><h2>Withdrawals</h2><p>Current raised credits: {user.raisedCredits || 0}. Withdrawal value: ${(credits / 20).toFixed(2)}</p>{(user.raisedCredits || 0) >= 200 ? <form className="inline-form" onSubmit={submit}><input name="withdrawal_credit" type="number" value={credits} onChange={(e) => setCredits(Number(e.target.value))} max={user.raisedCredits} min="200" /><input value={(credits / 20).toFixed(2)} readOnly /><select name="payment_system"><option>Stripe</option><option>Bkash</option><option>Rocket</option><option>Nagad</option></select><input name="account_number" placeholder="Account number" required /><button>Withdraw</button></form> : <strong>Insufficient credit</strong>}<DataTable rows={rows} columns={["withdrawal_credit", "withdrawal_amount", "payment_system", "status"]} /></section>;
}

function PaymentHistory() {
  const { user } = useAuth();
  const [rows, setRows] = useState([]);
  useEffect(() => { request(user.role === "Creator" ? "/withdrawals" : "/payments").then(setRows); }, [user.role]);
  const columns = user.role === "Creator" ? ["withdrawal_credit", "withdrawal_amount", "payment_system", "status"] : ["credits", "price", "provider", "status", "paidAt"];
  return <section className="panel"><h2>Payment History</h2><DataTable rows={rows} columns={columns} /></section>;
}

function ManageUsers() {
  const [rows, setRows] = useState([]);
  useEffect(() => { request("/users").then(setRows); }, []);
  async function role(row, value) {
    await request(`/users/${row._id}/role`, { method: "PATCH", body: JSON.stringify({ role: value }) });
    setRows(rows.map((item) => item._id === row._id ? { ...item, role: value } : item));
  }
  async function remove(id) {
    await request(`/users/${id}`, { method: "DELETE" });
    setRows(rows.filter((row) => row._id !== id));
  }
  return <section className="panel"><h2>Manage Users</h2><DataTable rows={rows} columns={["name", "email", "role", "credits"]} actions={(row) => <><select value={row.role} onChange={(e) => role(row, e.target.value)}><option>Admin</option><option>Creator</option><option>Supporter</option></select><button onClick={() => remove(row._id)}>Remove</button></>} /></section>;
}

function ManageCampaigns() {
  const [rows, setRows] = useState([]);
  useEffect(() => { request("/campaigns").then(setRows); }, []);
  async function approve(row, status) {
    await request(`/campaigns/${row._id}`, { method: "PATCH", body: JSON.stringify({ status }) });
    setRows(rows.map((item) => item._id === row._id ? { ...item, status } : item));
  }
  async function remove(id) {
    await request(`/campaigns/${id}`, { method: "DELETE" });
    setRows(rows.filter((row) => row._id !== id));
  }
  return <section className="panel"><h2>Manage Campaigns</h2><DataTable rows={rows} columns={["title", "creator_name", "deadline", "funding_goal", "amount_raised", "status"]} actions={(row) => <><button onClick={() => approve(row, "approved")}>Approve</button><button onClick={() => approve(row, "rejected")}>Reject</button><button onClick={() => remove(row._id)}>Delete</button></>} /></section>;
}

function WithdrawalRequests() {
  const [rows, setRows] = useState([]);
  useEffect(() => { request("/withdrawals?status=pending").then(setRows); }, []);
  async function pay(id) {
    await request(`/withdrawals/${id}/success`, { method: "PATCH" });
    setRows(rows.filter((row) => row._id !== id));
  }
  return <section className="panel"><h2>Withdrawal Requests</h2><DataTable rows={rows} columns={["creator_name", "withdrawal_credit", "withdrawal_amount", "payment_system", "account_number"]} actions={(row) => <button onClick={() => pay(row._id)}>Payment Success</button>} /></section>;
}

function Reports() {
  const [rows, setRows] = useState([]);
  useEffect(() => { request("/reports").then(setRows); }, []);
  return <section className="panel"><h2>Reports</h2><DataTable rows={rows} columns={["reporter_name", "campaign_title", "reason", "date", "status"]} /></section>;
}

function DataTable({ rows, columns, actions }) {
  if (!rows?.length) return <p className="empty">No records to show yet.</p>;
  return <div className="table-wrap"><table><thead><tr>{columns.map((col) => <th key={col}>{col.replaceAll("_", " ")}</th>)}{actions && <th>Actions</th>}</tr></thead><tbody>{rows.map((row) => <tr key={row._id}>{columns.map((col) => <td key={col}><span className={col === "status" ? `status ${row[col]}` : ""}>{formatCell(row[col])}</span></td>)}{actions && <td className="actions">{actions(row)}</td>}</tr>)}</tbody></table></div>;
}

function formatCell(value) {
  if (!value) return "-";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)) return new Date(value).toLocaleDateString();
  return String(value);
}

const sampleCampaigns = [
  { title: "Solar Water Pump for Riverside Homes", creator_name: "Nadia Karim", amount_raised: 1420, image_url: "https://images.unsplash.com/photo-1509391366360-2e959784a276?q=80&w=900&auto=format&fit=crop" },
  { title: "Community Art Lab for Young Makers", creator_name: "Marco Lee", amount_raised: 1160, image_url: "https://images.unsplash.com/photo-1513364776144-60967b0f800f?q=80&w=900&auto=format&fit=crop" },
  { title: "Mobile Health Camp for Hill Villages", creator_name: "Asha Rahman", amount_raised: 980, image_url: "https://images.unsplash.com/photo-1576091160550-2173dba999ef?q=80&w=900&auto=format&fit=crop" }
];

const testimonials = [
  { name: "Tania Islam", quote: "I could support a clean water project and follow every approval from one dashboard.", photo: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?q=80&w=300&auto=format&fit=crop" },
  { name: "Rehan Ahmed", quote: "The credit model made budgeting campaign support simple for my team.", photo: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?q=80&w=300&auto=format&fit=crop" },
  { name: "Maya Chowdhury", quote: "As a creator, reviewing supporters and requesting withdrawals felt organized.", photo: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=300&auto=format&fit=crop" }
];

createRoot(document.getElementById("root")).render(<App />);
