const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const path = require("path");

const authRoutes = require("./routes/auth");
const uploadRoutes = require("./routes/upload");
const dashboardRoutes = require("./routes/dashboard");
const incRoutes = require("./routes/inc");
const projectRoutes = require("./routes/projects");
const userRoutes = require("./routes/users");
const adminRoutes = require("./routes/admin");
const searchRoutes = require("./routes/search");
const documentRoutes = require("./routes/documents");
const notificationRoutes = require("./routes/notifications");
const approvalRoutes = require("./routes/approvals");
const reportRoutes = require("./routes/reports");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(
  helmet({
    contentSecurityPolicy: false,
  }),
);

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));

app.use(
  session({
    secret: process.env.SESSION_SECRET || "bel-portal-secure-session-key-2026",
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: false,
      httpOnly: true,
      maxAge: 8 * 60 * 60 * 1000,
      sameSite: "lax",
    },
  }),
);

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: "Too many login attempts. Please try again later." },
});

app.use(express.static(path.join(__dirname)));

app.use("/api/v1/auth/login", loginLimiter);

app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/inc", incRoutes);
app.use("/api/v1/projects", projectRoutes);
app.use("/api/v1/users", userRoutes);
app.use("/api/v1/admin", adminRoutes);
app.use("/api/v1/search", searchRoutes);
app.use("/api/v1/documents", documentRoutes);
app.use("/api/v1/notifications", notificationRoutes);
app.use("/api/v1/approvals", approvalRoutes);
app.use("/api/v1/reports", reportRoutes);

app.use("/api/upload", uploadRoutes);
app.use("/api/dashboard", dashboardRoutes);

app.get("/dashboard.html", (_req, res) => {
  res.sendFile(path.join(__dirname, "dashboard.html"));
});

app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.use((err, _req, res, _next) => {
  if (err.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({ error: "File exceeds 100 MB limit." });
  }
  if (err.message === "File type not allowed.") {
    return res.status(400).json({ error: err.message });
  }
  res.status(500).json({ error: err.message || "Internal server error." });
});

app.listen(PORT, () => {
  console.log(`BEL Portal running at http://localhost:${PORT}`);
});
