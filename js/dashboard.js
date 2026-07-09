/**
 * BEL Project Management Dashboard
 * Enterprise-grade frontend — modular architecture
 * Auth: uses existing /api/v1/auth/* endpoints (login page unchanged)
 */

/* ============================================================
   MODULE: Utilities & API
   ============================================================ */
const BELUtils = (() => {
  const CHART_COLORS = [
    "#002255", "#003377", "#0066cc", "#4488cc",
    "#6699dd", "#88aadd", "#004488", "#005599",
  ];

  async function api(url, options = {}) {
    const res = await fetch(url, {
      credentials: "same-origin",
      headers: options.body instanceof FormData ? {} : { "Content-Type": "application/json" },
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Request failed.");
    return data;
  }

  function escapeHtml(str) {
    const d = document.createElement("div");
    d.textContent = String(str ?? "");
    return d.innerHTML;
  }

  function formatCurrency(n) {
    if (n >= 1e7) return "₹" + (n / 1e7).toFixed(2) + " Cr";
    if (n >= 1e5) return "₹" + (n / 1e5).toFixed(2) + " L";
    return "₹" + Number(n).toLocaleString("en-IN");
  }

  function formatDate(d) {
    return new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  }

  function debounce(fn, ms) {
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  }

  /** Animated counter for KPI values */
  function animateCounter(el, target, suffix = "", duration = 1200) {
    const isPct = typeof target === "string" && target.includes("%");
    const num = parseFloat(String(target).replace(/[^0-9.-]/g, "")) || 0;
    const start = performance.now();
    function tick(now) {
      const p = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      const val = Math.round(num * eased);
      el.textContent = isPct ? val + "%" : val.toLocaleString("en-IN") + suffix;
      if (p < 1) requestAnimationFrame(tick);
      else el.textContent = target;
    }
    requestAnimationFrame(tick);
  }

  function statusBadge(status) {
    const cls = {
      Completed: "status-completed", Running: "status-running",
      Delayed: "status-delayed", Pending: "status-pending", "On Hold": "status-pending",
    }[status] || "status-running";
    return `<span class="pm-badge-status ${cls}">${escapeHtml(status)}</span>`;
  }

  function progressBar(pct) {
    return `<div class="pm-progress-cell"><div class="pm-progress-bar"><div class="pm-progress-fill" style="width:${pct}%"></div></div><span class="pm-progress-text">${pct}%</span></div>`;
  }

  function priorityClass(p) {
    return { Critical: "priority-critical", High: "priority-high", Medium: "priority-medium", Low: "priority-low" }[p] || "";
  }

  return {
    api, escapeHtml, formatCurrency, formatDate, debounce,
    animateCounter, statusBadge, progressBar, priorityClass, CHART_COLORS,
  };
})();

/* ============================================================
   MODULE: Sample BEL Project Database
   ============================================================ */
const BELData = (() => {
  const PROJECTS = [
    {
      id: "PRJ-2026-001", incCode: "INC-108-A", name: "Akash Missile Guidance Module",
      department: "Radar Systems", manager: "Col. Rajesh Kumar", priority: "Critical",
      status: "Running", progress: 72, budget: 45000000, actualCost: 32400000,
      startDate: "2025-04-01", endDate: "2026-12-31", drawingNumber: "DRW-RS-108-A",
      nsn: "5840-01-108-4521", revision: "Rev-C", location: "Bangalore Complex",
      description: "Development of advanced guidance electronics for Akash SAM system including seeker interface and fire control integration.",
      engineers: ["Dr. Anand Sharma", "Smt. Priya Nair", "Sh. Vikram Singh"],
      milestones: [
        { name: "Design Review", date: "2025-06-15", done: true },
        { name: "Prototype Testing", date: "2025-11-20", done: true },
        { name: "Field Trials", date: "2026-06-30", done: false },
        { name: "Production Clearance", date: "2026-11-15", done: false },
      ],
      documents: ["Technical Spec v3.2.pdf", "Test Report TR-108.pdf", "Drawing Pack DRW-108.zip"],
      activity: [
        { date: "2026-07-01", text: "Seeker calibration completed — QA sign-off received" },
        { date: "2026-06-28", text: "Budget revision approved by PMO" },
        { date: "2026-06-20", text: "Integration test phase initiated" },
      ],
      dependencies: ["PRJ-2026-003"], risk: "Medium", tasksTotal: 48, tasksDone: 35,
    },
    {
      id: "PRJ-2026-002", incCode: "INC-205-B", name: "Naval Radar Upgrade Phase III",
      department: "Radar Systems", manager: "Capt. Meera Iyer", priority: "High",
      status: "Running", progress: 58, budget: 78000000, actualCost: 41200000,
      startDate: "2025-01-15", endDate: "2027-03-31", drawingNumber: "DRW-RS-205-B",
      nsn: "5840-01-205-8834", revision: "Rev-B", location: "Chennai Shipyard",
      description: "Upgrade of ship-borne surveillance radar with AESA technology for Indian Navy frigate class vessels.",
      engineers: ["Dr. Ravi Menon", "Sh. Arjun Patel", "Smt. Lakshmi Reddy"],
      milestones: [
        { name: "Requirements Freeze", date: "2025-03-01", done: true },
        { name: "Sea Trials", date: "2026-09-15", done: false },
        { name: "Navy Acceptance", date: "2027-01-30", done: false },
      ],
      documents: ["Navy SQR Document.pdf", "Interface Control ICD-205.pdf"],
      activity: [{ date: "2026-07-02", text: "AESA module delivery scheduled for Q3" }],
      dependencies: [], risk: "High", tasksTotal: 62, tasksDone: 36,
    },
    {
      id: "PRJ-2026-003", incCode: "INC-108-C", name: "Seeker Electronics Sub-Assembly",
      department: "Electronics Division", manager: "Dr. Anand Sharma", priority: "Critical",
      status: "Completed", progress: 100, budget: 12000000, actualCost: 11400000,
      startDate: "2024-08-01", endDate: "2026-05-30", drawingNumber: "DRW-ED-108-C",
      nsn: "5840-01-108-9901", revision: "Rev-D", location: "Bangalore Complex",
      description: "Sub-assembly manufacturing for IR seeker electronics used in surface-to-air missile programs.",
      engineers: ["Sh. Deepak Rao", "Smt. Ananya Das"],
      milestones: [{ name: "Final Delivery", date: "2026-05-30", done: true }],
      documents: ["Completion Certificate.pdf", "As-Built Drawings.zip"],
      activity: [{ date: "2026-05-30", text: "Project formally closed — DRDO acceptance received" }],
      dependencies: [], risk: "Low", tasksTotal: 24, tasksDone: 24,
    },
    {
      id: "PRJ-2026-004", incCode: "INC-312-D", name: "Tactical Communication Network",
      department: "Communication Systems", manager: "Sh. Arjun Patel", priority: "High",
      status: "Running", progress: 41, budget: 56000000, actualCost: 19800000,
      startDate: "2025-07-01", endDate: "2027-06-30", drawingNumber: "DRW-CS-312-D",
      nsn: "5820-01-312-1147", revision: "Rev-A", location: "Hyderabad Unit",
      description: "Secure tactical data link network for battlefield communication with encryption and anti-jam capabilities.",
      engineers: ["Dr. Sanjay Gupta", "Sh. Rohit Verma", "Smt. Kavitha S"],
      milestones: [
        { name: "Architecture Sign-off", date: "2025-10-01", done: true },
        { name: "Lab Validation", date: "2026-08-15", done: false },
      ],
      documents: ["Network Architecture NA-312.pdf", "Encryption Spec ES-001.pdf"],
      activity: [{ date: "2026-06-25", text: "Encryption module prototype under test" }],
      dependencies: ["PRJ-2026-007"], risk: "Medium", tasksTotal: 55, tasksDone: 22,
    },
    {
      id: "PRJ-2026-005", incCode: "INC-441-E", name: "EW Suite Modernization",
      department: "Electronics Division", manager: "Dr. Ravi Menon", priority: "Critical",
      status: "Delayed", progress: 33, budget: 92000000, actualCost: 38500000,
      startDate: "2024-11-01", endDate: "2026-08-31", drawingNumber: "DRW-ED-441-E",
      nsn: "5840-01-441-2200", revision: "Rev-B", location: "Bangalore Complex",
      description: "Electronic warfare suite upgrade for fighter aircraft with advanced threat detection and countermeasure systems.",
      engineers: ["Sh. Manish Tiwari", "Dr. Neha Kapoor"],
      milestones: [
        { name: "Critical Design Review", date: "2025-05-15", done: true },
        { name: "Flight Testing", date: "2026-04-01", done: false },
      ],
      documents: ["CDR Minutes.pdf", "Risk Register RR-441.xlsx"],
      activity: [{ date: "2026-07-03", text: "Delay reported — supplier component shortage" }],
      dependencies: [], risk: "High", tasksTotal: 70, tasksDone: 23,
    },
    {
      id: "PRJ-2026-006", incCode: "INC-520-F", name: "Software Defined Radio Platform",
      department: "Software Engineering", manager: "Smt. Priya Nair", priority: "Medium",
      status: "Running", progress: 65, budget: 34000000, actualCost: 21000000,
      startDate: "2025-03-01", endDate: "2026-10-31", drawingNumber: "DRW-SE-520-F",
      nsn: "5820-01-520-3344", revision: "Rev-A", location: "Bangalore Complex",
      description: "Multi-band software defined radio platform for military communication with FPGA-based signal processing.",
      engineers: ["Sh. Karthik B", "Smt. Divya M", "Sh. Ajay Krishnan"],
      milestones: [{ name: "Alpha Release", date: "2026-03-15", done: true }],
      documents: ["SDR Architecture.pdf", "API Reference v2.pdf"],
      activity: [{ date: "2026-06-30", text: "Beta release deployed to test lab" }],
      dependencies: [], risk: "Low", tasksTotal: 40, tasksDone: 26,
    },
    {
      id: "PRJ-2026-007", incCode: "INC-601-G", name: "Encryption Module HSM-601",
      department: "Communication Systems", manager: "Dr. Sanjay Gupta", priority: "High",
      status: "Running", progress: 78, budget: 18000000, actualCost: 13200000,
      startDate: "2025-02-01", endDate: "2026-09-30", drawingNumber: "DRW-CS-601-G",
      nsn: "5810-01-601-7788", revision: "Rev-C", location: "Hyderabad Unit",
      description: "Hardware security module for military-grade encryption supporting AES-256 and Indian cryptographic standards.",
      engineers: ["Sh. Rohit Verma"],
      milestones: [{ name: "Certification", date: "2026-07-15", done: false }],
      documents: ["Crypto Certification Request.pdf"],
      activity: [{ date: "2026-07-01", text: "STQC audit scheduled for July 15" }],
      dependencies: [], risk: "Medium", tasksTotal: 30, tasksDone: 23,
    },
    {
      id: "PRJ-2026-008", incCode: "INC-715-H", name: "Quality Audit Automation",
      department: "Quality Assurance", manager: "Smt. Lakshmi Reddy", priority: "Medium",
      status: "Completed", progress: 100, budget: 8500000, actualCost: 7900000,
      startDate: "2025-01-01", endDate: "2026-04-30", drawingNumber: "DRW-QA-715-H",
      nsn: "6625-01-715-0012", revision: "Rev-A", location: "All Units",
      description: "Automated quality audit tracking system integrated with ERP for defence production compliance.",
      engineers: ["Sh. Suresh Babu"],
      milestones: [{ name: "Go-Live", date: "2026-04-30", done: true }],
      documents: ["UAT Report.pdf"],
      activity: [{ date: "2026-04-30", text: "System deployed across all BEL units" }],
      dependencies: [], risk: "Low", tasksTotal: 18, tasksDone: 18,
    },
    {
      id: "PRJ-2026-009", incCode: "INC-830-I", name: "Codification Phase II",
      department: "Electronics Division", manager: "Rajesh Kumar", priority: "High",
      status: "Running", progress: 75, budget: 22000000, actualCost: 16500000,
      startDate: "2025-05-01", endDate: "2026-12-15", drawingNumber: "DRW-ED-830-I",
      nsn: "6625-01-830-5566", revision: "Rev-B", location: "Bangalore Complex",
      description: "Phase II of defence item codification aligning with NSN standards for inventory management.",
      engineers: ["Sh. Deepak Rao", "Smt. Ananya Das", "Sh. Vikram Singh"],
      milestones: [{ name: "50% Codification", date: "2026-06-01", done: true }],
      documents: ["Codification Manual v2.pdf"],
      activity: [{ date: "2026-06-15", text: "8500 items codified to date" }],
      dependencies: [], risk: "Low", tasksTotal: 35, tasksDone: 26,
    },
    {
      id: "PRJ-2026-010", incCode: "INC-902-J", name: "Annual Report Analytics",
      department: "Software Engineering", manager: "BEL Employee", priority: "Low",
      status: "Pending", progress: 12, budget: 3500000, actualCost: 420000,
      startDate: "2026-06-01", endDate: "2026-09-30", drawingNumber: "DRW-SE-902-J",
      nsn: "6625-01-902-0011", revision: "Rev-A", location: "Corporate HQ",
      description: "Business intelligence dashboard for annual report data visualization and board presentation.",
      engineers: ["Sh. Karthik B"],
      milestones: [{ name: "Data Model", date: "2026-07-15", done: false }],
      documents: ["Requirements Doc.pdf"],
      activity: [{ date: "2026-06-10", text: "Project charter approved" }],
      dependencies: [], risk: "Low", tasksTotal: 15, tasksDone: 2,
    },
    {
      id: "PRJ-2026-011", incCode: "INC-108-K", name: "Launcher Control Electronics",
      department: "Radar Systems", manager: "Capt. Meera Iyer", priority: "Critical",
      status: "Running", progress: 85, budget: 28000000, actualCost: 23800000,
      startDate: "2024-12-01", endDate: "2026-08-15", drawingNumber: "DRW-RS-108-K",
      nsn: "5840-01-108-7733", revision: "Rev-E", location: "Bangalore Complex",
      description: "Launcher control unit electronics for mobile SAM battery with real-time telemetry and safety interlocks.",
      engineers: ["Dr. Anand Sharma", "Sh. Manish Tiwari"],
      milestones: [{ name: "Production Order", date: "2026-08-01", done: false }],
      documents: ["Production Plan PP-108.pdf"],
      activity: [{ date: "2026-07-02", text: "Pre-production batch approved" }],
      dependencies: ["PRJ-2026-001"], risk: "Medium", tasksTotal: 42, tasksDone: 36,
    },
    {
      id: "PRJ-2026-012", incCode: "INC-115-L", name: "Network Security Upgrade",
      department: "Communication Systems", manager: "Sh. Arjun Patel", priority: "High",
      status: "Delayed", progress: 30, budget: 15000000, actualCost: 6800000,
      startDate: "2025-09-01", endDate: "2026-07-31", drawingNumber: "DRW-CS-115-L",
      nsn: "5820-01-115-4422", revision: "Rev-A", location: "All Units",
      description: "Enterprise network security upgrade with zero-trust architecture across BEL manufacturing units.",
      engineers: ["Sh. Rohit Verma", "Dr. Neha Kapoor"],
      milestones: [{ name: "Pilot Deployment", date: "2026-05-01", done: false }],
      documents: ["Security Architecture SA-115.pdf"],
      activity: [{ date: "2026-06-01", text: "Vendor selection delayed by 6 weeks" }],
      dependencies: [], risk: "High", tasksTotal: 28, tasksDone: 8,
    },
  ];

  const DEPARTMENTS = [
    { name: "Electronics Division", code: "ED", projects: 3, employees: 245, budget: 122000000 },
    { name: "Radar Systems", code: "RS", projects: 4, employees: 312, budget: 151000000 },
    { name: "Communication Systems", code: "CS", projects: 3, employees: 198, budget: 89000000 },
    { name: "Software Engineering", code: "SE", projects: 2, employees: 156, budget: 37500000 },
    { name: "Quality Assurance", code: "QA", projects: 1, employees: 89, budget: 8500000 },
  ];

  const NOTIFICATIONS = [
    { text: "INC-108-A: Field trials milestone due in 30 days", time: "2h ago" },
    { text: "Budget approval pending for INC-441-E", time: "5h ago" },
    { text: "New document uploaded: Test Report TR-108.pdf", time: "1d ago" },
  ];

  const CALENDAR_EVENTS = [
    { date: "2026-07-15", title: "STQC Audit — HSM-601", type: "milestone" },
    { date: "2026-07-20", title: "PMO Review Meeting", type: "meeting" },
    { date: "2026-07-25", title: "INC-108-A Field Trial Deadline", type: "deadline" },
    { date: "2026-08-01", title: "Production Order — Launcher Control", type: "milestone" },
    { date: "2026-08-15", title: "Sea Trials — Naval Radar", type: "milestone" },
    { date: "2026-07-08", title: "Dept Heads Sync", type: "meeting" },
  ];

  function getKPIs() {
    const total = PROJECTS.length;
    const completed = PROJECTS.filter((p) => p.status === "Completed").length;
    const running = PROJECTS.filter((p) => p.status === "Running").length;
    const delayed = PROJECTS.filter((p) => p.status === "Delayed").length;
    const pending = PROJECTS.filter((p) => p.status === "Pending").length;
    const totalBudget = PROJECTS.reduce((s, p) => s + p.budget, 0);
    const totalActual = PROJECTS.reduce((s, p) => s + p.actualCost, 0);
    const budgetUtil = Math.round((totalActual / totalBudget) * 100);
    const resourceUtil = Math.round(PROJECTS.reduce((s, p) => s + p.progress, 0) / total);
    const healthScore = Math.round(100 - delayed * 8 - pending * 4 + completed * 3);

    return {
      total, completed, running, delayed, pendingApprovals: pending + 2,
      budgetUtil, resourceUtil, healthScore: Math.min(100, Math.max(0, healthScore)),
    };
  }

  function searchProjects(query) {
    if (!query || query.trim().length < 1) return [];
    const q = query.trim().toLowerCase();
    return PROJECTS.filter((p) =>
      [p.id, p.incCode, p.name, p.drawingNumber, p.nsn, p.department, p.manager,
        p.description, p.revision, p.location, p.status]
        .some((f) => String(f).toLowerCase().includes(q)) ||
      p.engineers.some((e) => e.toLowerCase().includes(q)) ||
      p.documents.some((d) => d.toLowerCase().includes(q)),
    );
  }

  function getById(id) {
    return PROJECTS.find((p) => p.id === id);
  }

  return { PROJECTS, DEPARTMENTS, NOTIFICATIONS, CALENDAR_EVENTS, getKPIs, searchProjects, getById };
})();

/* ============================================================
   MODULE: Charts (Chart.js)
   ============================================================ */
const BELCharts = (() => {
  const instances = {};
  const { CHART_COLORS } = BELUtils;
  const { PROJECTS, DEPARTMENTS } = BELData;

  const defaultOpts = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { labels: { font: { size: 11 }, boxWidth: 12 } } },
  };

  function destroy(id) {
    if (instances[id]) { instances[id].destroy(); delete instances[id]; }
  }

  function create(id, config) {
    destroy(id);
    const el = document.getElementById(id);
    if (!el) return;
    instances[id] = new Chart(el, config);
  }

  function initDashboardCharts() {
    const statusCounts = {};
    PROJECTS.forEach((p) => { statusCounts[p.status] = (statusCounts[p.status] || 0) + 1; });

    create("chart-status-doughnut", {
      type: "doughnut",
      data: {
        labels: Object.keys(statusCounts),
        datasets: [{ data: Object.values(statusCounts), backgroundColor: CHART_COLORS, borderWidth: 2, borderColor: "#fff" }],
      },
      options: { ...defaultOpts, cutout: "62%", animation: { animateRotate: true, duration: 1200 } },
    });

    const topProjects = [...PROJECTS].sort((a, b) => b.progress - a.progress).slice(0, 8);
    create("chart-progress-bar", {
      type: "bar",
      data: {
        labels: topProjects.map((p) => p.incCode),
        datasets: [{ label: "Progress %", data: topProjects.map((p) => p.progress), backgroundColor: CHART_COLORS[2], borderRadius: 6 }],
      },
      options: { ...defaultOpts, indexAxis: "y", scales: { x: { max: 100, grid: { color: "#eef2f8" } }, y: { grid: { display: false } } }, plugins: { legend: { display: false } } },
    });

    create("chart-dept-pie", {
      type: "pie",
      data: {
        labels: DEPARTMENTS.map((d) => d.code),
        datasets: [{ data: DEPARTMENTS.map((d) => d.projects), backgroundColor: CHART_COLORS }],
      },
      options: defaultOpts,
    });

    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul"];
    create("chart-budget-line", {
      type: "line",
      data: {
        labels: months,
        datasets: [
          { label: "Budget (₹ Cr)", data: [3.2, 4.1, 5.8, 6.2, 7.1, 8.4, 9.2], borderColor: CHART_COLORS[0], backgroundColor: "transparent", tension: 0.4 },
          { label: "Actual (₹ Cr)", data: [2.1, 2.8, 3.5, 4.2, 5.1, 5.8, 6.4], borderColor: CHART_COLORS[2], backgroundColor: "transparent", tension: 0.4, borderDash: [5, 5] },
        ],
      },
      options: { ...defaultOpts, scales: { y: { grid: { color: "#eef2f8" } } } },
    });

    create("chart-monthly-area", {
      type: "line",
      data: {
        labels: months,
        datasets: [{ label: "Avg Progress %", data: [42, 48, 52, 55, 58, 62, 65], borderColor: CHART_COLORS[2], backgroundColor: "rgba(0,102,204,0.2)", fill: true, tension: 0.4 }],
      },
      options: { ...defaultOpts, plugins: { legend: { display: false } } },
    });

    create("chart-completion-trend", {
      type: "line",
      data: {
        labels: months,
        datasets: [{ label: "Completed Projects", data: [0, 0, 1, 1, 2, 2, 2], borderColor: CHART_COLORS[4], backgroundColor: CHART_COLORS[4], tension: 0.3 }],
      },
      options: { ...defaultOpts, plugins: { legend: { display: false } } },
    });
  }

  function initAnalyticsCharts() {
    create("chart-analytics-radar", {
      type: "radar",
      data: {
        labels: ["Schedule", "Budget", "Quality", "Resources", "Risk", "Scope"],
        datasets: [
          { label: "Overall", data: [78, 72, 85, 68, 74, 80], backgroundColor: "rgba(0,34,85,0.2)", borderColor: CHART_COLORS[0] },
          { label: "Target", data: [90, 85, 90, 85, 85, 90], backgroundColor: "rgba(0,102,204,0.1)", borderColor: CHART_COLORS[2], borderDash: [4, 4] },
        ],
      },
      options: { ...defaultOpts, scales: { r: { min: 0, max: 100 } } },
    });

    create("chart-resource-bar", {
      type: "bar",
      data: {
        labels: DEPARTMENTS.map((d) => d.code),
        datasets: [
          { label: "Allocated", data: DEPARTMENTS.map((d) => d.employees), backgroundColor: CHART_COLORS[0] },
          { label: "Utilized", data: DEPARTMENTS.map((d) => Math.round(d.employees * 0.78)), backgroundColor: CHART_COLORS[2] },
        ],
      },
      options: { ...defaultOpts, scales: { x: { stacked: false }, y: { stacked: false } } },
    });

    create("chart-dept-performance", {
      type: "bar",
      data: {
        labels: DEPARTMENTS.map((d) => d.name),
        datasets: [{ label: "Avg Progress %", data: DEPARTMENTS.map((d) => {
          const projs = PROJECTS.filter((p) => p.department === d.name);
          return projs.length ? Math.round(projs.reduce((s, p) => s + p.progress, 0) / projs.length) : 0;
        }), backgroundColor: CHART_COLORS }],
      },
      options: { ...defaultOpts, plugins: { legend: { display: false } } },
    });
  }

  function initAdminChart() {
    create("chart-system-usage", {
      type: "line",
      data: {
        labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
        datasets: [{ label: "Active Sessions", data: [45, 62, 58, 71, 68, 22, 15], borderColor: CHART_COLORS[2], backgroundColor: "rgba(0,102,204,0.15)", fill: true, tension: 0.4 }],
      },
      options: { ...defaultOpts, plugins: { legend: { display: false } } },
    });
  }

  function initExcelCharts(rows, columns) {
    if (!rows.length) return;
    const numCol = columns.find((c) => rows.slice(0, 20).every((r) => !isNaN(parseFloat(r[c]))));
    const catCol = columns.find((c) => c !== numCol);
    if (!numCol || !catCol) return;

    const agg = {};
    rows.forEach((r) => {
      const k = String(r[catCol] || "Unknown").slice(0, 20);
      agg[k] = (agg[k] || 0) + (parseFloat(r[numCol]) || 0);
    });
    const sorted = Object.entries(agg).sort((a, b) => b[1] - a[1]).slice(0, 8);

    create("excel-auto-chart-1", {
      type: "bar",
      data: { labels: sorted.map((s) => s[0]), datasets: [{ label: numCol, data: sorted.map((s) => s[1]), backgroundColor: CHART_COLORS[2], borderRadius: 4 }] },
      options: { ...defaultOpts, plugins: { legend: { display: false } } },
    });

    create("excel-auto-chart-2", {
      type: "doughnut",
      data: { labels: sorted.map((s) => s[0]), datasets: [{ data: sorted.map((s) => s[1]), backgroundColor: CHART_COLORS }] },
      options: { ...defaultOpts, cutout: "55%" },
    });
  }

  return { initDashboardCharts, initAnalyticsCharts, initAdminChart, initExcelCharts, destroy };
})();

/* ============================================================
   MODULE: KPI Cards
   ============================================================ */
const BELKPI = (() => {
  const KPI_DEFS = [
    { key: "total", label: "Total Projects", icon: "fa-diagram-project", trend: "+2", up: true },
    { key: "completed", label: "Completed Projects", icon: "fa-circle-check", trend: "+1", up: true },
    { key: "running", label: "Running Projects", icon: "fa-play", trend: "+1", up: true },
    { key: "delayed", label: "Delayed Projects", icon: "fa-clock", trend: "-1", up: false },
    { key: "pendingApprovals", label: "Pending Approvals", icon: "fa-hourglass", trend: "+2", up: false },
    { key: "budgetUtil", label: "Budget Utilization", icon: "fa-indian-rupee-sign", trend: "+4%", up: true, suffix: "%" },
    { key: "resourceUtil", label: "Resource Utilization", icon: "fa-users", trend: "+3%", up: true, suffix: "%" },
    { key: "healthScore", label: "Project Health Score", icon: "fa-heart-pulse", trend: "+5", up: true },
  ];

  function render() {
    const kpis = BELData.getKPIs();
    const grid = document.getElementById("kpi-grid");
    if (!grid) return;

    grid.innerHTML = KPI_DEFS.map((def) => {
      const val = kpis[def.key];
      const display = def.suffix ? val + def.suffix : val;
      return `<div class="pm-kpi-card" data-kpi="${def.key}">
        <div class="pm-kpi-top">
          <div class="pm-kpi-icon"><i class="fa-solid ${def.icon}"></i></div>
          <span class="pm-kpi-trend ${def.up ? "up" : "down"}"><i class="fa-solid fa-arrow-${def.up ? "up" : "down"}"></i> ${def.trend}</span>
        </div>
        <div class="pm-kpi-value" data-target="${display}">0</div>
        <div class="pm-kpi-label">${def.label}</div>
        <div class="pm-kpi-change">vs last quarter</div>
      </div>`;
    }).join("");

    grid.querySelectorAll(".pm-kpi-value").forEach((el) => {
      BELUtils.animateCounter(el, el.dataset.target);
    });
  }

  return { render };
})();

/* ============================================================
   MODULE: DataTables
   ============================================================ */
const BELTables = (() => {
  let mainTable = null;
  let miniTable = null;
  let excelTable = null;
  const { escapeHtml, formatCurrency, formatDate, statusBadge, progressBar, priorityClass } = BELUtils;

  function projectRowActions(id) {
    return `<button class="pm-action-btn view-project" data-id="${escapeHtml(id)}" title="View Details"><i class="fa-solid fa-eye"></i></button>`;
  }

  function buildProjectData(projects) {
    return projects.map((p) => [
      p.id, p.incCode, p.name, p.department, p.manager,
      `<span class="${priorityClass(p.priority)}">${escapeHtml(p.priority)}</span>`,
      statusBadge(p.status),
      progressBar(p.progress),
      formatCurrency(p.budget),
      formatDate(p.startDate), formatDate(p.endDate),
      projectRowActions(p.id),
    ]);
  }

  const dtButtons = [
    { extend: "csv", text: '<i class="fa-solid fa-file-csv"></i> CSV' },
    { extend: "excel", text: '<i class="fa-solid fa-file-excel"></i> Excel' },
    { extend: "pdf", text: '<i class="fa-solid fa-file-pdf"></i> PDF' },
    { extend: "print", text: '<i class="fa-solid fa-print"></i> Print' },
  ];

  function initMainTable() {
    if (mainTable) { mainTable.destroy(); mainTable = null; }
    const data = buildProjectData(BELData.PROJECTS);
    mainTable = $("#projects-table").DataTable({
      data,
      columns: [
        { title: "Project ID" }, { title: "INC Code" }, { title: "Project Name" },
        { title: "Department" }, { title: "Manager" }, { title: "Priority" },
        { title: "Status" }, { title: "Progress" }, { title: "Budget" },
        { title: "Start Date" }, { title: "End Date" }, { title: "Actions", orderable: false },
      ],
      dom: "Bfrtip",
      buttons: dtButtons,
      pageLength: 10,
      order: [[0, "asc"]],
      language: { search: "Search:", searchPlaceholder: "Filter projects..." },
    });

    populateFilters();
  }

  function initMiniTable() {
    if (miniTable) { miniTable.destroy(); miniTable = null; }
    const data = buildProjectData(BELData.PROJECTS.slice(0, 6));
    miniTable = $("#projects-table-mini").DataTable({
      data,
      columns: [
        { title: "ID" }, { title: "INC" }, { title: "Name" }, { title: "Dept" },
        { title: "Mgr" }, { title: "Pri" }, { title: "Status" }, { title: "Prog" },
        { title: "Budget" }, { title: "Start" }, { title: "End" }, { title: "" },
      ],
      paging: false, searching: false, info: false, ordering: false,
      columnDefs: [{ targets: [5, 6, 7, 11], orderable: false }],
    });
  }

  function populateFilters() {
    const statuses = [...new Set(BELData.PROJECTS.map((p) => p.status))];
    const depts = [...new Set(BELData.PROJECTS.map((p) => p.department))];
    const priorities = [...new Set(BELData.PROJECTS.map((p) => p.priority))];

    const fill = (id, items) => {
      const el = document.getElementById(id);
      if (!el) return;
      items.forEach((v) => { const o = document.createElement("option"); o.value = v; o.textContent = v; el.appendChild(o); });
    };
    fill("filter-status", statuses);
    fill("filter-dept", depts);
    fill("filter-priority", priorities);

    ["filter-status", "filter-dept", "filter-priority"].forEach((fid) => {
      document.getElementById(fid)?.addEventListener("change", applyFilters);
    });
  }

  function applyFilters() {
    if (!mainTable) return;
    const status = document.getElementById("filter-status")?.value || "";
    const dept = document.getElementById("filter-dept")?.value || "";
    const priority = document.getElementById("filter-priority")?.value || "";

    mainTable.columns(6).search(status, false, false);
    mainTable.columns(3).search(dept, false, false);
    mainTable.columns(5).search(priority, false, false);
    mainTable.draw();
  }

  function bindViewButtons() {
    $(document).on("click", ".view-project", function () {
      BELPanel.open($(this).data("id"));
    });
    $("#projects-table-mini tbody, #projects-table tbody").on("click", "tr", function (e) {
      if ($(e.target).closest(".view-project").length) return;
      const id = $(this).find("td:first").text();
      if (id.startsWith("PRJ")) BELPanel.open(id);
    });
  }

  return { initMainTable, initMiniTable, bindViewButtons };
})();

/* ============================================================
   MODULE: Project Detail Panel
   ============================================================ */
const BELPanel = (() => {
  const { escapeHtml, formatCurrency, formatDate, statusBadge } = BELUtils;

  function open(projectId) {
    const p = BELData.getById(projectId);
    if (!p) return;

    document.getElementById("panel-body").innerHTML = `
      <div class="pm-panel-hero"><i class="fa-solid fa-shield-halved"></i></div>
      <h2 style="color:var(--bel-primary);margin-bottom:8px">${escapeHtml(p.name)}</h2>
      <p style="font-size:0.85rem;color:var(--bel-muted);margin-bottom:20px">${escapeHtml(p.description)}</p>

      <div class="pm-panel-section">
        <h4><i class="fa-solid fa-info-circle"></i> Project Information</h4>
        <div class="pm-detail-grid">
          <div class="pm-detail-item"><label>INC Code</label><span>${escapeHtml(p.incCode)}</span></div>
          <div class="pm-detail-item"><label>Drawing Number</label><span>${escapeHtml(p.drawingNumber)}</span></div>
          <div class="pm-detail-item"><label>NSN</label><span>${escapeHtml(p.nsn)}</span></div>
          <div class="pm-detail-item"><label>Revision</label><span>${escapeHtml(p.revision)}</span></div>
          <div class="pm-detail-item"><label>Budget</label><span>${formatCurrency(p.budget)}</span></div>
          <div class="pm-detail-item"><label>Department</label><span>${escapeHtml(p.department)}</span></div>
          <div class="pm-detail-item"><label>Status</label><span>${statusBadge(p.status)}</span></div>
          <div class="pm-detail-item"><label>Location</label><span>${escapeHtml(p.location)}</span></div>
        </div>
      </div>

      <div class="pm-panel-section">
        <h4><i class="fa-solid fa-users"></i> Assigned Engineers</h4>
        <div class="pm-engineer-tags">${p.engineers.map((e) => `<span class="pm-engineer-tag">${escapeHtml(e)}</span>`).join("")}</div>
      </div>

      <div class="pm-panel-section">
        <h4><i class="fa-solid fa-flag"></i> Milestones</h4>
        <ul class="pm-milestone-list">${p.milestones.map((m) =>
          `<li><i class="fa-solid fa-${m.done ? "circle-check" : "circle"}"></i> ${escapeHtml(m.name)} — ${formatDate(m.date)}</li>`).join("")}</ul>
      </div>

      <div class="pm-panel-section">
        <h4><i class="fa-solid fa-clock"></i> Timeline</h4>
        <div class="pm-detail-grid">
          <div class="pm-detail-item"><label>Start</label><span>${formatDate(p.startDate)}</span></div>
          <div class="pm-detail-item"><label>End</label><span>${formatDate(p.endDate)}</span></div>
          <div class="pm-detail-item"><label>Progress</label><span>${p.progress}%</span></div>
          <div class="pm-detail-item"><label>Dependencies</label><span>${p.dependencies.length ? p.dependencies.join(", ") : "None"}</span></div>
        </div>
      </div>

      <div class="pm-panel-section">
        <h4><i class="fa-solid fa-paperclip"></i> Attached Documents</h4>
        <ul class="pm-doc-list">${p.documents.map((d) => `<li><i class="fa-solid fa-file-pdf"></i> ${escapeHtml(d)}</li>`).join("")}</ul>
      </div>

      <div class="pm-panel-section">
        <h4><i class="fa-solid fa-clock-rotate-left"></i> Recent Activity</h4>
        <ul class="pm-activity-list">${p.activity.map((a) => `<li><strong>${formatDate(a.date)}</strong> — ${escapeHtml(a.text)}</li>`).join("")}</ul>
      </div>`;

    document.getElementById("panel-overlay").classList.add("open");
    document.getElementById("detail-panel").classList.add("open");
  }

  function close() {
    document.getElementById("panel-overlay").classList.remove("open");
    document.getElementById("detail-panel").classList.remove("open");
  }

  function init() {
    document.getElementById("close-panel")?.addEventListener("click", close);
    document.getElementById("panel-overlay")?.addEventListener("click", close);
  }

  return { open, close, init };
})();

/* ============================================================
   MODULE: BEL Smart Search
   ============================================================ */
const BELSearch = (() => {
  const { escapeHtml, statusBadge } = BELUtils;

  function renderResults(container, results) {
    if (!container) return;
    if (!results.length) {
      container.innerHTML = `<div class="pm-search-result"><p>No matching BEL projects found. Search is limited to project database fields only.</p></div>`;
      return;
    }
    container.innerHTML = results.map((p) => `
      <div class="pm-search-result" data-id="${escapeHtml(p.id)}">
        <h5>${escapeHtml(p.incCode)} — ${escapeHtml(p.name)}</h5>
        <div class="pm-search-result-meta">
          <span>${escapeHtml(p.drawingNumber)}</span>
          <span>${statusBadge(p.status)}</span>
          <span>${escapeHtml(p.department)}</span>
          <span>${escapeHtml(p.manager)}</span>
        </div>
        <p style="font-size:0.78rem;color:var(--bel-muted);margin-top:6px">${escapeHtml(p.description.slice(0, 120))}...</p>
        <div class="pm-search-result-meta" style="margin-top:6px">
          <span>Rev: ${escapeHtml(p.revision)}</span>
          <span>${escapeHtml(p.location)}</span>
          <span>${p.documents.length} docs</span>
        </div>
      </div>`).join("");

    container.querySelectorAll(".pm-search-result[data-id]").forEach((el) => {
      el.addEventListener("click", () => {
        BELPanel.open(el.dataset.id);
        closeFloat();
      });
    });
  }

  function search(query) {
    return BELData.searchProjects(query);
  }

  function handleSearch(inputEl, resultsEl, emptyEl) {
    const q = inputEl.value.trim();
    if (q.length < 1) {
      if (resultsEl) resultsEl.innerHTML = "";
      if (emptyEl) emptyEl.style.display = "";
      return;
    }
    if (emptyEl) emptyEl.style.display = "none";
    renderResults(resultsEl, search(q));
  }

  function closeFloat() {
    document.getElementById("float-search")?.classList.remove("open");
  }

  function init() {
    const aiInput = document.getElementById("ai-search-input");
    const aiResults = document.getElementById("ai-search-results");
    const aiEmpty = document.getElementById("ai-search-empty");
    const floatInput = document.getElementById("float-search-input");
    const floatResults = document.getElementById("float-search-results");
    const headerSearch = document.getElementById("header-search");

    const debouncedAi = BELUtils.debounce(() => handleSearch(aiInput, aiResults, aiEmpty), 250);
    const debouncedFloat = BELUtils.debounce(() => handleSearch(floatInput, floatResults, null), 250);

    aiInput?.addEventListener("input", debouncedAi);
    floatInput?.addEventListener("input", debouncedFloat);

    headerSearch?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        document.getElementById("float-search")?.classList.add("open");
        floatInput.value = headerSearch.value;
        handleSearch(floatInput, floatResults, null);
      }
    });

    document.getElementById("fab-search")?.addEventListener("click", () => {
      document.getElementById("float-search")?.classList.toggle("open");
      floatInput?.focus();
    });
    document.getElementById("close-float-search")?.addEventListener("click", closeFloat);
  }

  return { init, search, renderResults };
})();

/* ============================================================
   MODULE: Dashboard Widgets (Tasks, Deadlines, Risk)
   ============================================================ */
const BELWidgets = (() => {
  function renderTaskCompletion() {
    const el = document.getElementById("task-completion-list");
    if (!el) return;
    el.innerHTML = BELData.PROJECTS.filter((p) => p.status !== "Completed").slice(0, 6).map((p) => {
      const pct = Math.round((p.tasksDone / p.tasksTotal) * 100);
      return `<div class="pm-task-item"><div class="pm-task-bar-wrap"><strong>${BELUtils.escapeHtml(p.incCode)}</strong><div class="pm-task-bar"><div class="pm-task-bar-fill" style="width:${pct}%"></div></div></div><span>${pct}%</span></div>`;
    }).join("");
  }

  function renderDeadlines() {
    const el = document.getElementById("deadline-list");
    if (!el) return;
    const upcoming = BELData.PROJECTS
      .filter((p) => p.status !== "Completed")
      .sort((a, b) => new Date(a.endDate) - new Date(b.endDate))
      .slice(0, 5);
    el.innerHTML = upcoming.map((p) =>
      `<div class="pm-deadline-item"><span class="pm-deadline-date">${BELUtils.formatDate(p.endDate).split(" ")[0]}</span><div><strong>${BELUtils.escapeHtml(p.incCode)}</strong><br><span style="font-size:0.75rem;color:var(--bel-muted)">${BELUtils.escapeHtml(p.name)}</span></div></div>`,
    ).join("");
  }

  function renderRiskMatrix() {
    const el = document.getElementById("risk-matrix");
    if (!el) return;
    const risks = ["Low", "Med", "High"];
    const impacts = ["Low", "Med", "High"];
    let html = "";
    impacts.forEach((imp, i) => {
      risks.forEach((lik, j) => {
        const count = BELData.PROJECTS.filter((p) => {
          const r = p.risk === "Medium" ? "Med" : p.risk;
          return r === lik && (i + j >= 2 ? imp : "Low") === (i + j >= 3 ? "High" : i + j >= 2 ? "Med" : "Low");
        }).length;
        const cls = i + j >= 3 ? "pm-risk-high" : i + j >= 2 ? "pm-risk-med" : "pm-risk-low";
        html += `<div class="pm-risk-cell ${cls}">${count || ""}</div>`;
      });
    });
    el.innerHTML = html;
  }

  function renderNotifications() {
    const list = document.getElementById("notif-list");
    if (!list) return;
    list.innerHTML = BELData.NOTIFICATIONS.map((n) =>
      `<li><strong>${BELUtils.escapeHtml(n.text)}</strong><br><span style="font-size:0.72rem;color:var(--bel-muted)">${n.time}</span></li>`,
    ).join("");
  }

  return { renderTaskCompletion, renderDeadlines, renderRiskMatrix, renderNotifications };
})();

/* ============================================================
   MODULE: Gantt Timeline
   ============================================================ */
const BELGantt = (() => {
  const startRange = new Date("2024-08-01").getTime();
  const endRange = new Date("2027-06-30").getTime();
  const range = endRange - startRange;

  function dateToPct(dateStr) {
    return ((new Date(dateStr).getTime() - startRange) / range) * 100;
  }

  function render() {
    const el = document.getElementById("gantt-container");
    if (!el) return;

    el.innerHTML = BELData.PROJECTS.map((p) => {
      const left = dateToPct(p.startDate);
      const width = dateToPct(p.endDate) - left;
      const barClass = p.status === "Completed" ? "completed" : p.status === "Delayed" ? "delayed" : "running";
      const milestones = p.milestones.filter((m) => !m.done).map((m) => {
        const pos = dateToPct(m.date);
        return `<div class="pm-gantt-milestone" style="left:${pos}%" title="${BELUtils.escapeHtml(m.name)}"></div>`;
      }).join("");

      return `<div class="pm-gantt-row">
        <div class="pm-gantt-label" title="${BELUtils.escapeHtml(p.name)}">${BELUtils.escapeHtml(p.incCode)}</div>
        <div class="pm-gantt-track">
          <div class="pm-gantt-bar ${barClass}" style="left:${left}%;width:${Math.max(width, 2)}%">${p.progress}%</div>
          ${milestones}
        </div>
      </div>`;
    }).join("");
  }

  return { render };
})();

/* ============================================================
   MODULE: Calendar
   ============================================================ */
const BELCalendar = (() => {
  let current = new Date(2026, 6, 1);

  function render() {
    const year = current.getFullYear();
    const month = current.getMonth();
    document.getElementById("cal-month-label").textContent =
      current.toLocaleDateString("en-IN", { month: "long", year: "numeric" });

    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const today = new Date();
    const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

    let html = dayNames.map((d) => `<div class="pm-cal-day-name">${d}</div>`).join("");

    for (let i = 0; i < firstDay; i++) html += `<div class="pm-cal-day other-month"></div>`;

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const isToday = today.getFullYear() === year && today.getMonth() === month && today.getDate() === d;
      const hasEvent = BELData.CALENDAR_EVENTS.some((e) => e.date === dateStr);
      html += `<div class="pm-cal-day${isToday ? " today" : ""}" data-date="${dateStr}">${d}${hasEvent ? '<span class="pm-cal-dot"></span>' : ""}</div>`;
    }

    document.getElementById("calendar-grid").innerHTML = html;

    const eventsEl = document.getElementById("calendar-events");
    eventsEl.innerHTML = BELData.CALENDAR_EVENTS
      .sort((a, b) => new Date(a.date) - new Date(b.date))
      .map((e) => `<div class="pm-cal-event"><strong>${BELUtils.formatDate(e.date)}</strong>${BELUtils.escapeHtml(e.title)}<br><span style="font-size:0.72rem;color:var(--bel-muted)">${e.type}</span></div>`)
      .join("");
  }

  function init() {
    document.getElementById("cal-prev")?.addEventListener("click", () => { current.setMonth(current.getMonth() - 1); render(); });
    document.getElementById("cal-next")?.addEventListener("click", () => { current.setMonth(current.getMonth() + 1); render(); });
    document.getElementById("cal-today")?.addEventListener("click", () => { current = new Date(); render(); });
    render();
  }

  return { init, render };
})();

/* ============================================================
   MODULE: Tasks, Departments, Documents
   ============================================================ */
const BELSections = (() => {
  function renderTasks() {
    const cols = { "To Do": [], "In Progress": [], Review: [], Done: [] };
    BELData.PROJECTS.forEach((p) => {
      const tasks = [
        { title: `Design review — ${p.incCode}`, proj: p.id },
        { title: `Integration test — ${p.incCode}`, proj: p.id },
        { title: `Documentation — ${p.incCode}`, proj: p.id },
      ];
      if (p.progress >= 100) cols.Done.push(...tasks.slice(0, 1));
      else if (p.progress >= 70) { cols.Review.push(tasks[2]); cols["In Progress"].push(tasks[1]); }
      else if (p.progress >= 30) cols["In Progress"].push(tasks[0]);
      else cols["To Do"].push(tasks[0]);
    });

    document.getElementById("tasks-board").innerHTML = Object.entries(cols).map(([name, items]) =>
      `<div class="pm-task-column"><h4>${name} (${items.length})</h4>${items.slice(0, 5).map((t) =>
        `<div class="pm-task-card" data-id="${t.proj}">${BELUtils.escapeHtml(t.title)}</div>`).join("")}</div>`,
    ).join("");

    document.querySelectorAll(".pm-task-card").forEach((c) => {
      c.addEventListener("click", () => BELPanel.open(c.dataset.id));
    });
  }

  function renderDepartments() {
    document.getElementById("dept-cards").innerHTML = BELData.DEPARTMENTS.map((d) => {
      const avg = Math.round(BELData.PROJECTS.filter((p) => p.department === d.name).reduce((s, p) => s + p.progress, 0) / d.projects);
      return `<div class="pm-dept-card"><h4><i class="fa-solid fa-building"></i> ${BELUtils.escapeHtml(d.name)}</h4>
        <div class="pm-dept-stat"><span>Code</span><strong>${d.code}</strong></div>
        <div class="pm-dept-stat"><span>Projects</span><strong>${d.projects}</strong></div>
        <div class="pm-dept-stat"><span>Employees</span><strong>${d.employees}</strong></div>
        <div class="pm-dept-stat"><span>Avg Progress</span><strong>${avg}%</strong></div>
        <div class="pm-dept-stat"><span>Budget</span><strong>${BELUtils.formatCurrency(d.budget)}</strong></div></div>`;
    }).join("");
  }

  function renderDocuments() {
    const docs = [];
    BELData.PROJECTS.forEach((p) => p.documents.forEach((d) => docs.push({ name: d, project: p.incCode, id: p.id })));
    document.getElementById("doc-grid").innerHTML = docs.map((d) =>
      `<div class="pm-doc-item" data-id="${d.id}"><i class="fa-solid fa-file-pdf"></i><div><strong>${BELUtils.escapeHtml(d.name)}</strong><br><span style="font-size:0.72rem;color:var(--bel-muted)">${BELUtils.escapeHtml(d.project)}</span></div></div>`,
    ).join("");
    document.querySelectorAll(".pm-doc-item").forEach((el) => {
      el.addEventListener("click", () => BELPanel.open(el.dataset.id));
    });
  }

  function renderAnalyticsSummary() {
    const kpis = BELData.getKPIs();
    document.getElementById("analytics-summary").innerHTML = [
      ["On-Time Delivery", "78%"], ["Budget Variance", "4.2%"], ["Resource Efficiency", kpis.resourceUtil + "%"],
      ["Defect Rate", "0.8%"], ["Milestone Hit Rate", "82%"], ["Client Satisfaction", "91%"],
    ].map(([k, v]) => `<div class="pm-stat-box"><span style="font-size:0.78rem;color:var(--bel-muted)">${k}</span><strong style="font-size:1.3rem;color:var(--bel-primary)">${v}</strong></div>`).join("");
  }

  return { renderTasks, renderDepartments, renderDocuments, renderAnalyticsSummary };
})();

/* ============================================================
   MODULE: Reports
   ============================================================ */
const BELReports = (() => {
  const REPORTS = [
    { id: "project", title: "Project Report", icon: "fa-diagram-project", desc: "Comprehensive status of all active projects" },
    { id: "department", title: "Department Report", icon: "fa-building", desc: "Department-wise project and resource summary" },
    { id: "monthly", title: "Monthly Report", icon: "fa-calendar", desc: "Monthly progress and milestone tracking" },
    { id: "budget", title: "Budget Report", icon: "fa-indian-rupee-sign", desc: "Budget vs actual cost analysis" },
    { id: "delay", title: "Delay Report", icon: "fa-clock", desc: "Delayed projects and root cause summary" },
    { id: "performance", title: "Performance Report", icon: "fa-chart-line", desc: "KPI and performance index report" },
  ];

  let currentReport = null;

  function renderGrid() {
    document.getElementById("reports-grid").innerHTML = REPORTS.map((r) =>
      `<div class="pm-report-card" data-report="${r.id}"><i class="fa-solid ${r.icon}"></i><h4>${r.title}</h4><p>${r.desc}</p></div>`,
    ).join("");

    document.querySelectorAll(".pm-report-card").forEach((card) => {
      card.addEventListener("click", () => generateReport(card.dataset.report));
    });
  }

  function generateReport(type) {
    currentReport = type;
    const preview = document.getElementById("report-preview");
    const title = REPORTS.find((r) => r.id === type)?.title || "Report";
    document.getElementById("report-preview-title").textContent = title;
    preview.hidden = false;

    let body = `<p style="margin-bottom:12px;font-size:0.85rem;color:var(--bel-muted)">Generated: ${new Date().toLocaleString("en-IN")} | BEL Project Management System</p>`;

    if (type === "delay") {
      const delayed = BELData.PROJECTS.filter((p) => p.status === "Delayed");
      body += `<table class="pm-mini-table"><thead><tr><th>INC</th><th>Project</th><th>Progress</th><th>End Date</th></tr></thead><tbody>${delayed.map((p) =>
        `<tr><td>${BELUtils.escapeHtml(p.incCode)}</td><td>${BELUtils.escapeHtml(p.name)}</td><td>${p.progress}%</td><td>${BELUtils.formatDate(p.endDate)}</td></tr>`).join("")}</tbody></table>`;
    } else {
      body += `<table class="pm-mini-table"><thead><tr><th>INC</th><th>Project</th><th>Dept</th><th>Status</th><th>Progress</th></tr></thead><tbody>${BELData.PROJECTS.map((p) =>
        `<tr><td>${BELUtils.escapeHtml(p.incCode)}</td><td>${BELUtils.escapeHtml(p.name)}</td><td>${BELUtils.escapeHtml(p.department)}</td><td>${p.status}</td><td>${p.progress}%</td></tr>`).join("")}</tbody></table>`;
    }

    document.getElementById("report-preview-body").innerHTML = body;
  }

  function exportPDF() {
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF("p", "mm", "a4");
    pdf.setFontSize(16);
    pdf.text("BEL — " + (REPORTS.find((r) => r.id === currentReport)?.title || "Report"), 14, 20);
    pdf.setFontSize(10);
    pdf.text("Generated: " + new Date().toLocaleString(), 14, 28);
    let y = 38;
    BELData.PROJECTS.forEach((p) => {
      if (y > 270) { pdf.addPage(); y = 20; }
      pdf.text(`${p.incCode} | ${p.name} | ${p.status} | ${p.progress}%`, 14, y);
      y += 7;
    });
    pdf.save("bel_report_" + (currentReport || "export") + ".pdf");
  }

  function exportExcel() {
    const ws = XLSX.utils.json_to_sheet(BELData.PROJECTS.map((p) => ({
      "Project ID": p.id, "INC Code": p.incCode, Name: p.name, Department: p.department,
      Manager: p.manager, Status: p.status, Progress: p.progress, Budget: p.budget,
    })));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Report");
    XLSX.writeFile(wb, "bel_report_" + (currentReport || "export") + ".xlsx");
  }

  function init() {
    renderGrid();
    document.getElementById("export-report-pdf")?.addEventListener("click", exportPDF);
    document.getElementById("export-report-excel")?.addEventListener("click", exportExcel);
  }

  return { init };
})();

/* ============================================================
   MODULE: Excel Analytics
   ============================================================ */
const BELExcel = (() => {
  let workbook = null;
  let currentSheet = null;
  let rows = [];
  let columns = [];

  function processFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          workbook = XLSX.read(e.target.result, { type: "array" });
          resolve(workbook);
        } catch (err) { reject(err); }
      };
      reader.onerror = reject;
      reader.readAsArrayBuffer(file);
    });
  }

  function loadSheet(sheetName) {
    if (!workbook) return;
    currentSheet = sheetName;
    rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: "" });
    columns = rows.length ? Object.keys(rows[0]) : [];
    render();
  }

  function render() {
    const colSelect = document.getElementById("excel-col-filter");
    colSelect.innerHTML = '<option value="">All Columns</option>' + columns.map((c) => `<option value="${BELUtils.escapeHtml(c)}">${BELUtils.escapeHtml(c)}</option>`).join("");

    const numericCols = columns.filter((c) => rows.slice(0, 50).filter((r) => !isNaN(parseFloat(r[c]))).length > rows.slice(0, 50).length * 0.5);
    document.getElementById("excel-kpis").innerHTML = [
      ["Total Rows", rows.length], ["Columns", columns.length],
      ["Numeric Fields", numericCols.length], ["Sheets", workbook?.SheetNames.length || 0],
    ].map(([k, v]) => `<div class="pm-excel-kpi"><strong>${v}</strong><span>${k}</span></div>`).join("");

    if (numericCols.length >= 1) {
      const col = numericCols[0];
      const vals = rows.map((r) => parseFloat(r[col])).filter((v) => !isNaN(v));
      const sum = vals.reduce((a, b) => a + b, 0);
      const avg = vals.length ? (sum / vals.length).toFixed(2) : 0;
      document.getElementById("excel-kpis").innerHTML += [
        ["Sum (" + col + ")", sum.toFixed(0)], ["Average", avg], ["Min", Math.min(...vals).toFixed(0)], ["Max", Math.max(...vals).toFixed(0)],
      ].map(([k, v]) => `<div class="pm-excel-kpi"><strong>${v}</strong><span>${k}</span></div>`).join("");
    }

    renderPivot();
    BELCharts.initExcelCharts(rows, columns);

    if ($.fn.DataTable.isDataTable("#excel-data-table")) $("#excel-data-table").DataTable().destroy();
    $("#excel-data-table").empty();
    if (rows.length && columns.length) {
      $("#excel-data-table").DataTable({
        data: rows.map((r) => columns.map((c) => r[c] ?? "")),
        columns: columns.map((c) => ({ title: c })),
        pageLength: 15,
        dom: "Bfrtip",
        buttons: ["csv", "excel", "print"],
      });
    }
  }

  function renderPivot() {
    if (!rows.length || columns.length < 2) {
      document.getElementById("excel-pivot").innerHTML = "";
      return;
    }
    const catCol = columns[0];
    const numCol = columns.find((c) => c !== catCol && rows.some((r) => !isNaN(parseFloat(r[c])))) || columns[1];
    const pivot = {};
    rows.forEach((r) => {
      const k = String(r[catCol] || "Unknown");
      pivot[k] = (pivot[k] || 0) + (parseFloat(r[numCol]) || 1);
    });
    const entries = Object.entries(pivot).sort((a, b) => b[1] - a[1]).slice(0, 10);
    document.getElementById("excel-pivot").innerHTML = `<table class="pm-pivot-table"><thead><tr><th>${BELUtils.escapeHtml(catCol)}</th><th>Sum (${BELUtils.escapeHtml(numCol)})</th></tr></thead><tbody>${entries.map(([k, v]) => `<tr><td>${BELUtils.escapeHtml(k)}</td><td>${v.toFixed(2)}</td></tr>`).join("")}</tbody></table>`;
  }

  async function handleUpload(file) {
    const status = document.getElementById("excel-status");
    if (!file) return;
    status.textContent = "Processing...";
    status.className = "pm-status-text processing";
    try {
      await processFile(file);
      const select = document.getElementById("excel-sheet-select");
      select.innerHTML = workbook.SheetNames.map((s) => `<option value="${BELUtils.escapeHtml(s)}">${BELUtils.escapeHtml(s)}</option>`).join("");
      loadSheet(workbook.SheetNames[0]);
      status.textContent = `Loaded: ${file.name} (${workbook.SheetNames.length} sheet(s), ${rows.length} rows)`;
      status.className = "pm-status-text success";
    } catch {
      status.textContent = "Failed to parse Excel file.";
      status.className = "pm-status-text error";
    }
  }

  function init() {
    document.getElementById("excel-upload")?.addEventListener("change", (e) => {
      handleUpload(e.target.files[0]);
      e.target.value = "";
    });
    document.getElementById("excel-sheet-select")?.addEventListener("change", (e) => loadSheet(e.target.value));
    document.getElementById("excel-search")?.addEventListener("input", BELUtils.debounce((e) => {
      if ($.fn.DataTable.isDataTable("#excel-data-table")) $("#excel-data-table").DataTable().search(e.target.value).draw();
    }, 300));
    document.getElementById("excel-export-processed")?.addEventListener("click", () => {
      if (!rows.length) return alert("Upload an Excel file first.");
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, currentSheet || "Processed");
      XLSX.writeFile(wb, "bel_processed.xlsx");
    });

    loadServerFiles();
  }

  async function loadServerFiles() {
    try {
      const data = await BELUtils.api("/api/upload");
      if (data.files?.length) {
        document.getElementById("excel-status").textContent = `${data.files.length} server file(s) available — upload or use local Excel.`;
      }
    } catch { /* optional */ }
  }

  return { init };
})();

/* ============================================================
   MODULE: Admin Dashboard
   ============================================================ */
const BELAdmin = (() => {
  async function load() {
    try {
      const [stats, logs, depts] = await Promise.all([
        BELUtils.api("/api/dashboard/system-stats"),
        BELUtils.api("/api/dashboard/audit-logs"),
        BELUtils.api("/api/dashboard/departments"),
      ]);

      document.getElementById("admin-kpi-grid").innerHTML = [
        { label: "Employee Count", value: stats.activeUsers, icon: "fa-users" },
        { label: "Total Projects", value: stats.totalProjects, icon: "fa-diagram-project" },
        { label: "Storage Usage", value: (stats.storageUsed / 1024 / 1024).toFixed(1) + " MB", icon: "fa-hard-drive" },
        { label: "Excel Files", value: stats.totalFiles, icon: "fa-file-excel" },
        { label: "Total Records", value: stats.totalRecords, icon: "fa-database" },
        { label: "Departments", value: stats.totalDepartments, icon: "fa-building" },
      ].map((k) => `<div class="pm-kpi-card"><div class="pm-kpi-top"><div class="pm-kpi-icon"><i class="fa-solid ${k.icon}"></i></div></div><div class="pm-kpi-value">${k.value}</div><div class="pm-kpi-label">${k.label}</div></div>`).join("");

      document.getElementById("admin-dept-stats").innerHTML = renderMiniTable(depts.departments, ["name", "code"]);
      document.getElementById("admin-audit").innerHTML = renderMiniTable(logs.logs.slice(0, 15), ["created_at", "user_name", "action", "details"]);
      document.getElementById("admin-recent-uploads").innerHTML = `<p style="font-size:0.85rem;color:var(--bel-muted)">${stats.totalFiles} Excel file(s) uploaded — ${stats.totalRecords} total records processed.</p>`;
      document.getElementById("admin-approvals").innerHTML = BELData.PROJECTS.filter((p) => p.status === "Pending").map((p) =>
        `<div class="pm-cal-event"><strong>${BELUtils.escapeHtml(p.incCode)}</strong>${BELUtils.escapeHtml(p.name)} — Awaiting approval</div>`).join("") || "<p>No pending approvals</p>";
      document.getElementById("admin-pending").innerHTML = `<div class="pm-cal-event"><strong>Access Request</strong>BEL10245 — Analytics module access</div><div class="pm-cal-event"><strong>Budget Revision</strong>INC-441-E — Additional ₹2.5 Cr</div>`;
      document.getElementById("admin-user-activity").innerHTML = logs.logs.slice(0, 8).map((l) =>
        `<div style="font-size:0.8rem;padding:6px 0;border-bottom:1px solid #f0f4f8"><strong>${BELUtils.escapeHtml(l.user_name || "System")}</strong> — ${BELUtils.escapeHtml(l.action)} <span style="color:var(--bel-muted)">${l.created_at}</span></div>`).join("");

      BELCharts.initAdminChart();
    } catch (err) {
      console.error("Admin load error:", err);
    }
  }

  function renderMiniTable(rows, cols) {
    if (!rows?.length) return "<p>No data</p>";
    return `<table class="pm-mini-table"><thead><tr>${cols.map((c) => `<th>${c.replace(/_/g, " ")}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${cols.map((c) => `<td>${BELUtils.escapeHtml(String(r[c] ?? ""))}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  }

  return { load };
})();

/* ============================================================
   MODULE: App Controller
   ============================================================ */
const BELApp = (() => {
  let currentUser = null;
  let clockTimer = null;

  function updateDateTime() {
    const el = document.getElementById("datetime-text");
    if (el) el.textContent = new Date().toLocaleString("en-IN", { weekday: "short", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }

  function switchView(viewId) {
    document.querySelectorAll(".pm-nav-item").forEach((n) => n.classList.toggle("active", n.dataset.view === viewId));
    document.querySelectorAll(".pm-view").forEach((v) => v.classList.toggle("active", v.id === "view-" + viewId));

    if (viewId === "analytics") {
      BELCharts.initAnalyticsCharts();
      BELSections.renderAnalyticsSummary();
    }
    if (viewId === "timeline") BELGantt.render();
    if (viewId === "tasks") BELSections.renderTasks();
    if (viewId === "departments") BELSections.renderDepartments();
    if (viewId === "documents") BELSections.renderDocuments();
    if (viewId === "admin" && currentUser?.role === "admin") BELAdmin.load();
  }

  function showDashboard(user) {
    currentUser = user;
    document.body.classList.toggle("is-admin", user.role === "admin");

    document.getElementById("profile-name").textContent = user.name;
    document.getElementById("profile-info").innerHTML = `
      <strong>${BELUtils.escapeHtml(user.name)}</strong><br>
      <span style="font-size:0.82rem;color:var(--bel-muted)">${BELUtils.escapeHtml(user.userId)} | ${user.role === "admin" ? "Administrator" : "Employee"}</span><br>
      <span style="font-size:0.82rem">${BELUtils.escapeHtml(user.departmentName || "Corporate")}</span>`;

    document.getElementById("settings-profile").innerHTML = document.getElementById("profile-info").innerHTML;

    BELKPI.render();
    BELCharts.initDashboardCharts();
    BELWidgets.renderTaskCompletion();
    BELWidgets.renderDeadlines();
    BELWidgets.renderRiskMatrix();
    BELWidgets.renderNotifications();
    BELTables.initMainTable();
    BELTables.initMiniTable();
    BELReports.init();
    BELCalendar.init();

    updateDateTime();
    clockTimer = setInterval(updateDateTime, 1000);
  }

  function initNavigation() {
    document.querySelectorAll(".pm-nav-item[data-view]").forEach((item) => {
      item.addEventListener("click", (e) => {
        e.preventDefault();
        switchView(item.dataset.view);
        document.getElementById("pm-sidebar")?.classList.remove("open");
      });
    });

    document.querySelectorAll("[data-view-link]").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.viewLink));
    });

    document.getElementById("sidebar-toggle")?.addEventListener("click", () => {
      document.getElementById("pm-sidebar")?.classList.toggle("open");
    });
  }

  function initDropdowns() {
    const toggle = (btnId, dropId) => {
      const btn = document.getElementById(btnId);
      const drop = document.getElementById(dropId);
      btn?.addEventListener("click", (e) => {
        e.stopPropagation();
        drop?.classList.toggle("open");
        document.querySelectorAll(".pm-dropdown").forEach((d) => { if (d !== drop) d.classList.remove("open"); });
      });
    };
    toggle("notif-btn", "notif-dropdown");
    toggle("profile-btn", "profile-dropdown");
    document.addEventListener("click", () => document.querySelectorAll(".pm-dropdown").forEach((d) => d.classList.remove("open")));
  }

  function initSettings() {
    document.getElementById("setting-animations")?.addEventListener("change", (e) => {
      document.body.classList.toggle("no-animations", !e.target.checked);
    });
    document.getElementById("setting-compact")?.addEventListener("change", (e) => {
      document.body.classList.toggle("compact-mode", e.target.checked);
    });
  }

  async function checkSession() {
    try {
      const data = await BELUtils.api("/api/v1/auth/me");
      if (data.user) showDashboard(data.user);
      else window.location.href = "/";
    } catch {
      window.location.href = "/";
    }
  }

  function init() {
    BELPanel.init();
    BELSearch.init();
    BELExcel.init();
    BELTables.bindViewButtons();
    initNavigation();
    initDropdowns();
    initSettings();

    document.getElementById("logout-btn")?.addEventListener("click", async () => {
      await BELUtils.api("/api/v1/auth/logout", { method: "POST" });
      window.location.href = "/";
    });

    checkSession();
  }

  return { init, switchView, showDashboard };
})();

document.addEventListener("DOMContentLoaded", () => BELApp.init());
