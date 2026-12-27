/* Smart Campus frontend: role-aware API client for the existing interface. */

var complaintsList = [];
var currentUser = null;
var activeAdminComplaintId = "";
var lastTrackedId = "";
var toastTimer = 0;
var passwordResetToken = "";

function escapeHTML(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDate(value) {
  if (!value) return "-";
  var parsed = new Date(value.length === 10 ? value + "T00:00:00" : value);
  return Number.isNaN(parsed.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, {day: "numeric", month: "short", year: "numeric"}).format(parsed);
}

function formatDateTime(value) {
  if (!value) return "-";
  var parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(parsed);
}

async function apiRequest(url, options) {
  var requestOptions = Object.assign({credentials: "same-origin"}, options || {});
  if (requestOptions.body && !(requestOptions.body instanceof FormData)) {
    requestOptions.headers = Object.assign({"Content-Type": "application/json"}, requestOptions.headers || {});
    requestOptions.body = JSON.stringify(requestOptions.body);
  }
  var response;
  try {
    response = await fetch(url, requestOptions);
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error("Cannot reach the Smart Campus API. Start the backend on port 3001 and check the Vite /api proxy.");
    }
    throw error;
  }
  var body = null;
  if (response.status !== 204) {
    var responseText = await response.text();
    try {
      body = JSON.parse(responseText);
    } catch (_error) {
      body = {error: "Unexpected API response (" + response.status + "). Check that the request URL and backend route match."};
    }
  }
  if (response.status === 502 || response.status === 504) {
    body = {error: "The API server is unavailable (" + response.status + "). Check the backend startup output, SESSION_SECRET, and DATABASE_PATH."};
  }
  if (response.status === 401 &&
      url !== "/api/auth/login" &&
      url !== "/api/auth/register") {
    showSignedOutScreen();
  }
  if (!response.ok) throw new Error(body && body.error ? body.error : "The request could not be completed.");
  return body;
}

function createStatusBadge(status) {
  var cssClass = status === "Resolved" ? "badge-resolved" : status === "In Progress" ? "badge-progress" : "badge-pending";
  return '<span class="badge ' + cssClass + '">' + escapeHTML(status) + "</span>";
}

function createPriorityTag(priority) {
  var cssClass = priority === "High" ? "priority-high" : priority === "Medium" ? "priority-medium" : "priority-low";
  return '<span class="priority-tag ' + cssClass + '">' + escapeHTML(priority) + "</span>";
}

function showToast(message) {
  var toast = document.getElementById("toastMessage");
  toast.textContent = message;
  toast.classList.remove("hidden");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(function () {
    toast.classList.add("hidden");
  }, 3200);
}

function showAuthError(message) {
  var errorBox = document.getElementById("authErrorBox");
  errorBox.textContent = message;
  errorBox.classList.remove("hidden");
}

function showAuthNotice(message) {
  var notice = document.getElementById("authNoticeBox");
  notice.textContent = message;
  notice.classList.remove("hidden");
}

function clearAuthError() {
  var errorBox = document.getElementById("authErrorBox");
  errorBox.textContent = "";
  errorBox.classList.add("hidden");
  var notice = document.getElementById("authNoticeBox");
  if (notice) {
    notice.textContent = "";
    notice.classList.add("hidden");
  }
}

function setFormBusy(form, busy) {
  var button = form.querySelector('button[type="submit"]');
  if (!button) return;
  button.disabled = busy;
  button.setAttribute("aria-busy", String(busy));
}

function showAuthenticatedApp(user) {
  currentUser = user;
  document.getElementById("authScreen").classList.add("hidden");
  document.getElementById("appLayout").classList.remove("hidden");
  document.getElementById("currentUserLabel").textContent =
    user.name + " · " + (user.role === "admin" ? "Administrator" : "Student");
  document.getElementById("complaintsNavLabel").textContent =
    user.role === "admin" ? "All Complaints" : "My Complaints";

  document.querySelectorAll(".nav-btn").forEach(function (button) {
    var page = button.getAttribute("data-page");
    button.classList.toggle(
      "hidden",
      (user.role === "student" && page === "admin") ||
        (user.role === "admin" && ["register", "track", "notifications"].includes(page))
    );
  });
  document.getElementById("adminDashboardChart").classList.toggle("hidden", user.role !== "admin");
  document.getElementById("profileStudentDetails").classList.toggle("hidden", user.role !== "student");
  document.getElementById("topbarRegisterBtn").classList.toggle("hidden", user.role !== "student");
  document.getElementById("dashRegisterBtn").classList.toggle("hidden", user.role !== "student");
  document.getElementById("pageTitle").textContent =
    user.role === "admin" ? "Admin Dashboard" : "Student Dashboard";
  document.getElementById("pageSubtitle").textContent =
    user.role === "admin"
      ? "Review campus reports and follow verified resolution progress"
      : "Your campus reports and their resolution progress";
  document.getElementById("dashboardWelcome").textContent = user.role === "student"
    ? "Welcome back, " + user.name
    : "Campus operations overview";
  document.getElementById("profileName").value = user.name;
  document.getElementById("profileEmail").value = user.email;
  document.getElementById("profileRole").value = user.role === "admin" ? "Administrator" : "Student";
  document.getElementById("profileStudentId").value = user.usn || "Not applicable";
  document.getElementById("profileDepartment").value = user.department || "Not applicable";

  if (user.role === "student") {
    document.getElementById("studentName").value = user.name;
    document.getElementById("studentUsn").value = user.usn;
    document.getElementById("studentDepartment").value = user.department;
    document.getElementById("studentName").readOnly = true;
    document.getElementById("studentUsn").readOnly = true;
    document.getElementById("studentDepartment").disabled = true;
  }
  refreshAllViews().catch(function (error) {
    showToast(error.message);
  });
  navigateTo("dashboard");
}

function showSignedOutScreen() {
  currentUser = null;
  complaintsList = [];
  lastTrackedId = "";
  activeAdminComplaintId = "";
  document.getElementById("studentLoginForm").reset();
  document.getElementById("adminLoginForm").reset();
  document.getElementById("studentSignupForm").reset();
  document.getElementById("studentLoginForm").classList.remove("hidden");
  document.getElementById("studentSignupForm").classList.add("hidden");
  document.getElementById("showStudentSignupBtn").classList.remove("hidden");
  document.getElementById("authRecoveryPanel").classList.add("hidden");
  document.getElementById("forgotPasswordForm").classList.remove("hidden");
  document.getElementById("resetPasswordForm").classList.add("hidden");
  document.getElementById("showStudentSignupBtn").classList.remove("hidden");
  passwordResetToken = "";
  switchRoleTab("student");
  document.getElementById("detailsModal").classList.add("hidden");
  document.getElementById("adminModal").classList.add("hidden");
  document.getElementById("appLayout").classList.add("hidden");
  document.getElementById("authScreen").classList.remove("hidden");
  clearAuthError();
}

async function handleLogin(event) {
  event.preventDefault();
  clearAuthError();
  var form = event.currentTarget;
  setFormBusy(form, true);
  try {
    var data = new FormData(form);
    var result = await apiRequest("/api/auth/login", {
      method: "POST",
      body: {
        email: data.get("email"),
        password: data.get("password"),
        role: form.id === "adminLoginForm" ? "admin" : "student",
      },
    });
    form.reset();
    showAuthenticatedApp(result.user);
  } catch (error) {
    showAuthError(error.message);
  } finally {
    setFormBusy(form, false);
  }
}

function switchRoleTab(role) {
  var studentSelected = role === "student";
  document.getElementById("studentRoleTab").classList.toggle("active", studentSelected);
  document.getElementById("adminRoleTab").classList.toggle("active", !studentSelected);
  document.getElementById("studentRoleTab").setAttribute("aria-selected", String(studentSelected));
  document.getElementById("adminRoleTab").setAttribute("aria-selected", String(!studentSelected));
  document.getElementById("studentLoginForm").classList.toggle("hidden", !studentSelected);
  document.getElementById("adminLoginForm").classList.toggle("hidden", studentSelected);
  document.getElementById("authCardTitle").textContent = studentSelected ? "Welcome back" : "Administrator sign in";
  document.getElementById("authCardSubtitle").textContent = studentSelected
    ? "Sign in to your student account"
    : "Sign in to manage campus complaints";
  document.getElementById("showStudentSignupBtn").classList.toggle("hidden", !studentSelected);
  document.getElementById("studentSignupForm").classList.add("hidden");
  document.getElementById("authRecoveryPanel").classList.add("hidden");
  document.querySelector(".role-tabs").classList.remove("hidden");
  clearAuthError();
}

function openRecovery(token) {
  passwordResetToken = token || "";
  document.getElementById("studentLoginForm").classList.add("hidden");
  document.getElementById("adminLoginForm").classList.add("hidden");
  document.getElementById("studentSignupForm").classList.add("hidden");
  document.getElementById("showStudentSignupBtn").classList.add("hidden");
  document.querySelector(".role-tabs").classList.add("hidden");
  document.getElementById("authRecoveryPanel").classList.remove("hidden");
  document.getElementById("forgotPasswordForm").classList.toggle("hidden", Boolean(passwordResetToken));
  document.getElementById("resetPasswordForm").classList.toggle("hidden", !passwordResetToken);
  document.getElementById("authCardTitle").textContent = passwordResetToken ? "Set a new password" : "Password recovery";
  document.getElementById("authCardSubtitle").textContent = passwordResetToken
    ? "Choose a strong password to secure your account"
    : "We’ll send a secure reset link to your account email";
  clearAuthError();
}

function closeRecovery() {
  document.getElementById("authRecoveryPanel").classList.add("hidden");
  document.querySelector(".role-tabs").classList.remove("hidden");
  switchRoleTab(document.getElementById("adminRoleTab").classList.contains("active") ? "admin" : "student");
}

async function handleForgotPasswordSubmit(event) {
  event.preventDefault();
  clearAuthError();
  var form = event.currentTarget;
  setFormBusy(form, true);
  try {
    var email = document.getElementById("recoveryEmail").value.trim();
    var result = await apiRequest("/api/auth/forgot-password", {
      method: "POST",
      body: {email: email},
    });
    showAuthNotice(result.message);
  } catch (error) {
    showAuthError(error.message);
  } finally {
    setFormBusy(form, false);
  }
}

async function handleResetPasswordSubmit(event) {
  event.preventDefault();
  clearAuthError();
  var password = document.getElementById("resetPassword").value;
  if (password !== document.getElementById("resetPasswordConfirm").value) {
    showAuthError("The password confirmation does not match.");
    return;
  }
  var form = event.currentTarget;
  setFormBusy(form, true);
  try {
    var result = await apiRequest("/api/auth/reset-password", {
      method: "POST",
      body: {token: passwordResetToken, password: password},
    });
    var cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete("reset");
    window.history.replaceState(null, "", cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
    form.reset();
    passwordResetToken = "";
    closeRecovery();
    showAuthNotice(result.message);
  } catch (error) {
    showAuthError(error.message);
  } finally {
    setFormBusy(form, false);
  }
}

async function handleStudentSignup(event) {
  event.preventDefault();
  clearAuthError();
  var form = event.currentTarget;
  var password = document.getElementById("signupPassword").value;
  if (password !== document.getElementById("signupPasswordConfirm").value) {
    showAuthError("The password confirmation does not match.");
    return;
  }
  setFormBusy(form, true);
  try {
    var data = new FormData(form);
    var result = await apiRequest("/api/auth/register", {
      method: "POST",
      body: {
        name: data.get("name"),
        email: data.get("email"),
        usn: data.get("usn"),
        department: data.get("department"),
        password: password,
      },
    });
    form.reset();
    showAuthenticatedApp(result.user);
  } catch (error) {
    showAuthError(error.message);
  } finally {
    setFormBusy(form, false);
  }
}

async function handleLogout() {
  try {
    await apiRequest("/api/auth/logout", {method: "POST"});
    showSignedOutScreen();
  } catch (error) {
    showToast(error.message);
  }
}

function navigateTo(pageName) {
  var allowedPages = currentUser && currentUser.role === "admin"
    ? ["dashboard", "complaints", "admin", "profile", "about"]
    : ["dashboard", "register", "complaints", "track", "notifications", "profile", "about"];
  if (!allowedPages.includes(pageName)) return;

  document.querySelectorAll(".page-section").forEach(function (section) {
    section.classList.toggle("active", section.id === "page-" + pageName);
  });
  document.querySelectorAll(".nav-btn").forEach(function (button) {
    button.classList.toggle("active", button.getAttribute("data-page") === pageName);
  });

  var pageTitles = {
    dashboard: [currentUser.role === "admin" ? "Admin Dashboard" : "Student Dashboard",
      currentUser.role === "admin" ? "Review campus reports and follow verified resolution progress" : "Your campus reports and their resolution progress"],
    register: ["Register Complaint", "Submit a new campus facility or maintenance issue"],
    complaints: [currentUser.role === "admin" ? "All Complaints" : "My Complaints", "Search, filter, and inspect reported campus issues"],
    track: ["Track Complaint", "Check status updates and supporting evidence"],
    admin: ["Admin Panel", "Manage complaints and post evidence-backed status updates"],
    notifications: ["Notifications", "Updates to your campus complaints"],
    profile: ["Your Profile", "Manage your account details"],
    about: ["About Smart Campus", "Project overview, objectives, and system workflow"],
  };
  document.getElementById("pageTitle").textContent = pageTitles[pageName][0];
  document.getElementById("pageSubtitle").textContent = pageTitles[pageName][1];
  closeMobileSidebar();
}

function openMobileSidebar() {
  document.getElementById("sidebar").classList.add("open");
  document.getElementById("sidebarOverlay").classList.add("show");
}

function closeMobileSidebar() {
  document.getElementById("sidebar").classList.remove("open");
  document.getElementById("sidebarOverlay").classList.remove("show");
}

function findComplaintById(id) {
  var target = String(id || "").trim().toUpperCase();
  return complaintsList.find(function (complaint) {
    return complaint.id.toUpperCase() === target;
  }) || null;
}

function renderDashboard() {
  var stats = {total: complaintsList.length, pending: 0, progress: 0, resolved: 0};
  complaintsList.forEach(function (complaint) {
    if (complaint.status === "Pending") stats.pending++;
    if (complaint.status === "In Progress") stats.progress++;
    if (complaint.status === "Resolved") stats.resolved++;
  });
  document.getElementById("statTotal").textContent = stats.total;
  document.getElementById("statPending").textContent = stats.pending;
  document.getElementById("statInProgress").textContent = stats.progress;
  document.getElementById("statResolved").textContent = stats.resolved;
  document.getElementById("adminStatusChart").innerHTML = [
    ["Pending", stats.pending, "chart-pending"],
    ["In Progress", stats.progress, "chart-progress"],
    ["Resolved", stats.resolved, "chart-resolved"],
  ].map(function (item) {
    var percent = stats.total ? Math.round((item[1] / stats.total) * 100) : 0;
    return '<div class="status-chart-row"><div class="status-chart-label"><span>' + item[0] +
      '</span><strong>' + item[1] + '</strong></div><div class="status-chart-track"><span class="' +
      item[2] + '" style="width:' + percent + '%"></span></div></div>';
  }).join("");

  var tbody = document.getElementById("recentComplaintsBody");
  if (!complaintsList.length) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:#64748b;">No complaints registered yet.</td></tr>';
    return;
  }
  tbody.innerHTML = complaintsList.slice(0, 5).map(function (item) {
    return "<tr>" +
      '<td class="mono-id">' + escapeHTML(item.id) + "</td>" +
      '<td class="cell-title">' + escapeHTML(item.title) + "</td>" +
      "<td>" + escapeHTML(item.category) + "</td>" +
      "<td>" + escapeHTML(item.location) + "</td>" +
      '<td class="tabular-nums">' + formatDate(item.date) + "</td>" +
      "<td>" + createStatusBadge(item.status) + "</td></tr>";
  }).join("");
}

function handleComplaintSubmit(event) {
  event.preventDefault();
  var form = event.currentTarget;
  var errorBox = document.getElementById("registerErrorBox");
  var successBox = document.getElementById("registerSuccessBox");
  errorBox.classList.add("hidden");
  successBox.classList.add("hidden");
  var payload = {
    category: document.getElementById("complaintCategory").value,
    location: document.getElementById("complaintLocation").value.trim(),
    priority: document.getElementById("complaintPriority").value,
    title: document.getElementById("complaintTitle").value.trim(),
    description: document.getElementById("complaintDescription").value.trim(),
  };
  setFormBusy(form, true);
  apiRequest("/api/complaints", {method: "POST", body: payload})
    .then(function (result) {
      var newComplaint = result.complaint;
      document.getElementById("generatedComplaintId").textContent = newComplaint.id;
      document.getElementById("trackNewIdBtn").setAttribute("data-id", newComplaint.id);
      document.getElementById("copyNewIdBtn").setAttribute("data-id", newComplaint.id);
      successBox.classList.remove("hidden");
      form.reset();
      document.getElementById("studentName").value = currentUser.name;
      document.getElementById("studentUsn").value = currentUser.usn;
      document.getElementById("studentDepartment").value = currentUser.department;
      refreshAllViews().catch(function (error) {
        showToast(error.message);
      });
      showToast("Complaint " + newComplaint.id + " submitted successfully.");
    })
    .catch(function (error) {
      errorBox.textContent = error.message;
      errorBox.classList.remove("hidden");
    })
    .finally(function () {
      setFormBusy(form, false);
    });
}

function renderAllComplaints() {
  var searchTerm = document.getElementById("searchInput").value.trim().toLowerCase();
  var category = document.getElementById("filterCategory").value;
  var status = document.getElementById("filterStatus").value;
  var filtered = complaintsList.filter(function (item) {
    return (item.id.toLowerCase().includes(searchTerm) || item.title.toLowerCase().includes(searchTerm)) &&
      (category === "All" || item.category === category) &&
      (status === "All" || item.status === status);
  });

  document.getElementById("complaintsCountText").textContent =
    "Showing " + filtered.length + " of " + complaintsList.length + " complaints";
  var emptyState = document.getElementById("complaintsEmptyState");
  var tbody = document.getElementById("allComplaintsBody");
  emptyState.classList.toggle("hidden", filtered.length !== 0);
  tbody.innerHTML = filtered.map(function (item) {
    return "<tr>" +
      '<td class="mono-id">' + escapeHTML(item.id) + "</td>" +
      "<td>" + escapeHTML(item.studentName) +
      '<span class="cell-subtext">' + escapeHTML(item.usn) + " · " + escapeHTML(item.department) + "</span></td>" +
      "<td>" + escapeHTML(item.category) + "</td>" +
      '<td class="cell-title">' + escapeHTML(item.title) + "</td>" +
      "<td>" + escapeHTML(item.location) + "</td>" +
      '<td class="tabular-nums">' + formatDate(item.date) + "</td>" +
      "<td>" + createPriorityTag(item.priority) + "</td>" +
      "<td>" + createStatusBadge(item.status) + "</td>" +
      '<td><button type="button" class="btn btn-light-blue btn-sm view-details-btn" data-id="' + escapeHTML(item.id) + '">View Details</button></td></tr>';
  }).join("");
}

function renderHistory(container, complaint) {
  if (!complaint.history || complaint.history.length === 0) {
    container.innerHTML = '<p class="evidence-empty">No status updates or proof images have been posted yet.</p>';
    return;
  }
  container.innerHTML = '<h3 class="card-title">Status updates &amp; proof</h3>' +
    complaint.history.slice().reverse().map(function (update) {
      return '<article class="evidence-card">' +
        '<img src="' + escapeHTML(update.evidenceUrl) + '" alt="Proof for ' + escapeHTML(update.status) + ' update" loading="lazy">' +
        '<div><h4>' + escapeHTML(update.status) + ' · ' + escapeHTML(formatDateTime(update.updatedAt)) + '</h4>' +
        '<p>Updated by ' + escapeHTML(update.adminName) + '</p>' +
        '<p>' + escapeHTML(update.response || "No administrator remarks provided.") + '</p></div></article>';
    }).join("");
}

function trackComplaintById(complaintId) {
  var cleanId = String(complaintId || "").trim().toUpperCase();
  var errorBox = document.getElementById("trackErrorBox");
  var resultCard = document.getElementById("trackResultCard");
  errorBox.classList.add("hidden");
  var complaint = findComplaintById(cleanId);
  if (!cleanId || !complaint) {
    resultCard.classList.add("hidden");
    errorBox.textContent = cleanId
      ? "No complaint found with that ID in your account."
      : "Please enter a valid Complaint ID.";
    errorBox.classList.remove("hidden");
    lastTrackedId = "";
    return;
  }

  lastTrackedId = complaint.id;
  document.getElementById("trackResultId").textContent = complaint.id;
  document.getElementById("trackResultTitle").textContent = complaint.title;
  document.getElementById("trackResultStatusBadge").innerHTML = createStatusBadge(complaint.status);
  document.getElementById("trackResultCategory").textContent = complaint.category;
  document.getElementById("trackResultDate").textContent = formatDate(complaint.date);
  document.getElementById("trackResultLocation").textContent = complaint.location;
  document.getElementById("trackResultPriority").innerHTML = createPriorityTag(complaint.priority);
  document.getElementById("trackResultStudent").textContent =
    complaint.studentName + " (" + complaint.usn + " · " + complaint.department + ")";
  document.getElementById("trackResultDescription").textContent = complaint.description;
  document.getElementById("trackResultAdminResponse").textContent =
    complaint.adminResponse || "No administrator response posted yet.";

  var steps = ["stepPending", "stepInProgress", "stepResolved"];
  var activeStep = complaint.status === "Resolved" ? 2 : complaint.status === "In Progress" ? 1 : 0;
  steps.forEach(function (id, index) {
    var step = document.getElementById(id);
    step.className = "step-item";
    if (index < activeStep) step.classList.add("completed");
    if (index === activeStep) {
      step.classList.add("current");
      if (activeStep === 2) step.classList.add("step-resolved");
    }
  });
  renderHistory(document.getElementById("trackEvidenceHistory"), complaint);
  resultCard.classList.remove("hidden");
}

function renderQuickTrackChips() {
  var container = document.getElementById("quickTrackChips");
  var items = complaintsList.slice(0, 6);
  container.innerHTML = items.length
    ? "<span>Recent complaints:</span>" + items.map(function (item) {
      return '<button type="button" class="quick-id-btn" data-id="' + escapeHTML(item.id) + '">' + escapeHTML(item.id) + "</button>";
    }).join("")
    : '<span>No complaints to track yet.</span>';
}

function renderAdminPanel() {
  var status = document.getElementById("adminStatusFilter").value;
  var category = document.getElementById("adminCategoryFilter").value;
  var search = document.getElementById("adminSearchId").value.trim().toUpperCase();
  var dateFrom = document.getElementById("adminDateFrom").value;
  var dateTo = document.getElementById("adminDateTo").value;
  var filtered = complaintsList.filter(function (item) {
    return (!search || item.id.toUpperCase().includes(search)) &&
      (status === "All" || item.status === status) &&
      (category === "All" || item.category === category) &&
      (!dateFrom || item.date >= dateFrom) &&
      (!dateTo || item.date <= dateTo);
  });
  document.getElementById("adminSummaryText").textContent =
    "Showing " + filtered.length + " of " + complaintsList.length + " complaints";
  document.getElementById("adminEmptyState").classList.toggle("hidden", filtered.length !== 0);
  document.getElementById("adminComplaintsBody").innerHTML = filtered.map(function (item) {
    return "<tr>" +
      '<td class="mono-id">' + escapeHTML(item.id) + "</td>" +
      "<td>" + escapeHTML(item.studentName) +
      '<span class="cell-subtext">' + escapeHTML(item.department) + " · " + escapeHTML(item.usn) + "</span></td>" +
      "<td>" + escapeHTML(item.category) + "</td>" +
      '<td class="cell-title">' + escapeHTML(item.title) + "</td>" +
      "<td>" + escapeHTML(item.location) + "</td>" +
      '<td class="tabular-nums">' + formatDate(item.date) + "</td>" +
      "<td>" + createStatusBadge(item.status) + "</td>" +
      '<td style="max-width:220px; font-size:13px;">' + escapeHTML(item.adminResponse || "No response yet") + "</td>" +
      '<td><button type="button" class="btn btn-primary btn-sm admin-manage-btn" data-id="' + escapeHTML(item.id) + '">Update Status</button></td></tr>';
  }).join("");
}

function renderComplaintDetails(containerId, complaint) {
  document.getElementById("detailsModalId").textContent = complaint.id;
  document.getElementById("detailsModalTitle").textContent = complaint.title;
  document.getElementById("detailsModalStudent").textContent = complaint.studentName + " (" + complaint.usn + ")";
  document.getElementById("detailsModalDept").textContent = complaint.department;
  document.getElementById("detailsModalCategory").textContent = complaint.category;
  document.getElementById("detailsModalLocation").textContent = complaint.location;
  document.getElementById("detailsModalDate").textContent = formatDate(complaint.date);
  document.getElementById("detailsModalPriority").innerHTML = createPriorityTag(complaint.priority);
  document.getElementById("detailsModalStatus").innerHTML = createStatusBadge(complaint.status);
  document.getElementById("detailsModalDescription").textContent = complaint.description;
  document.getElementById("detailsModalResponse").textContent =
    complaint.adminResponse || "No administrator response posted yet.";
  document.getElementById("detailsTrackShortcutBtn").classList.toggle("hidden", currentUser.role !== "student");
  document.getElementById("detailsTrackShortcutBtn").setAttribute("data-id", complaint.id);
  renderHistory(document.getElementById(containerId), complaint);
}

function openDetailsModal(complaintId) {
  var complaint = findComplaintById(complaintId);
  if (!complaint) return;
  renderComplaintDetails("detailsEvidenceHistory", complaint);
  document.getElementById("detailsModal").classList.remove("hidden");
}

function closeDetailsModal() {
  document.getElementById("detailsModal").classList.add("hidden");
}

function openAdminModal(complaintId) {
  var complaint = findComplaintById(complaintId);
  if (!complaint || currentUser.role !== "admin") return;
  activeAdminComplaintId = complaint.id;
  document.getElementById("adminModalId").textContent = complaint.id;
  document.getElementById("adminModalTitle").textContent = complaint.title;
  document.getElementById("adminModalMeta").textContent =
    complaint.studentName + " (" + complaint.usn + ", " + complaint.department + ") · " +
    complaint.category + " · " + complaint.location;
  document.getElementById("adminModalDescription").textContent = complaint.description;
  document.getElementById("adminModalStatus").value = complaint.status;
  document.getElementById("adminModalResponse").value = "";
  document.getElementById("adminModalProof").value = "";
  document.getElementById("adminModal").classList.remove("hidden");
}

function closeAdminModal() {
  activeAdminComplaintId = "";
  document.getElementById("adminModal").classList.add("hidden");
}

function handleAdminUpdateSubmit(event) {
  event.preventDefault();
  if (!activeAdminComplaintId || currentUser.role !== "admin") return;
  var form = event.currentTarget;
  var proof = document.getElementById("adminModalProof").files[0];
  var remarks = document.getElementById("adminModalResponse").value.trim();
  if (!remarks) {
    document.getElementById("adminModalResponse").focus();
    showToast("Administrator remarks are required for every status update.");
    return;
  }
  if (!proof) {
    document.getElementById("adminModalProof").focus();
    showToast("A supporting image is required for every status update.");
    return;
  }
  if (!["image/jpeg", "image/png", "image/webp"].includes(proof.type) || proof.size > 5 * 1024 * 1024) {
    document.getElementById("adminModalProof").focus();
    showToast("Choose a JPEG, PNG, or WebP image no larger than 5 MB.");
    return;
  }

  var formData = new FormData();
  formData.append("status", document.getElementById("adminModalStatus").value);
  formData.append("response", remarks);
  formData.append("proof", proof);
  setFormBusy(form, true);
  apiRequest("/api/complaints/" + encodeURIComponent(activeAdminComplaintId) + "/status", {
    method: "PATCH",
    body: formData,
  }).then(function (result) {
    var updatedId = result.complaint.id;
    closeAdminModal();
    return refreshAllViews().then(function () {
      if (lastTrackedId && lastTrackedId.toUpperCase() === updatedId.toUpperCase()) {
        trackComplaintById(updatedId);
      }
      showToast("Updated " + updatedId + " with proof.");
    });
  }).catch(function (error) {
    showToast(error.message);
  }).finally(function () {
    setFormBusy(form, false);
  });
}

async function refreshNotifications() {
  if (!currentUser || currentUser.role !== "student") return;
  var result = await apiRequest("/api/notifications");
  var unread = result.notifications.filter(function (item) { return !item.readAt; }).length;
  var count = document.getElementById("notificationCount");
  count.textContent = unread > 99 ? "99+" : String(unread);
  count.classList.toggle("hidden", unread === 0);
  document.getElementById("notificationSummary").textContent =
    unread + " unread update" + (unread === 1 ? "" : "s");
  document.getElementById("notificationsList").innerHTML = result.notifications.length
    ? result.notifications.map(function (item) {
      return '<article class="notification-item' + (item.readAt ? " is-read" : "") + '">' +
        '<div class="notification-marker" aria-hidden="true"></div><div class="notification-copy">' +
        '<h4>' + escapeHTML(item.title) + '</h4><p>' + escapeHTML(item.message) + '</p>' +
        '<time datetime="' + escapeHTML(item.createdAt) + '">' + escapeHTML(formatDateTime(item.createdAt)) + '</time></div>' +
        (item.readAt ? "" : '<button type="button" class="btn btn-light-blue btn-sm mark-notification-read" data-id="' +
          escapeHTML(item.id) + '">Mark read</button>') + '</article>';
    }).join("")
    : '<div class="empty-state"><h4>You’re all caught up</h4><p>Complaint progress updates will appear here.</p></div>';
}

async function handleProfileSubmit(event) {
  event.preventDefault();
  var form = event.currentTarget;
  setFormBusy(form, true);
  try {
    var result = await apiRequest("/api/auth/profile", {
      method: "PATCH",
      body: {name: document.getElementById("profileName").value.trim()},
    });
    currentUser = result.user;
    document.getElementById("currentUserLabel").textContent =
      currentUser.name + " · " + (currentUser.role === "admin" ? "Administrator" : "Student");
    if (currentUser.role === "student") document.getElementById("studentName").value = currentUser.name;
    document.getElementById("dashboardWelcome").textContent = currentUser.role === "student"
      ? "Welcome back, " + currentUser.name
      : "Campus operations overview";
    showToast("Profile saved.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setFormBusy(form, false);
  }
}

async function refreshAllViews() {
  var result = await apiRequest("/api/complaints");
  complaintsList = result.complaints;
  renderDashboard();
  renderAllComplaints();
  renderQuickTrackChips();
  if (currentUser.role === "admin") renderAdminPanel();
  if (lastTrackedId) trackComplaintById(lastTrackedId);
  await refreshNotifications();
}

function bindEvents() {
  document.getElementById("studentLoginForm").addEventListener("submit", handleLogin);
  document.getElementById("adminLoginForm").addEventListener("submit", handleLogin);
  document.getElementById("studentSignupForm").addEventListener("submit", handleStudentSignup);
  document.getElementById("studentRoleTab").addEventListener("click", function () { switchRoleTab("student"); });
  document.getElementById("adminRoleTab").addEventListener("click", function () { switchRoleTab("admin"); });
  document.querySelectorAll(".password-toggle").forEach(function (button) {
    button.addEventListener("click", function () {
      var input = document.getElementById(button.getAttribute("data-target"));
      var reveal = input.type === "password";
      input.type = reveal ? "text" : "password";
      button.textContent = reveal ? "Hide" : "Show";
      button.setAttribute("aria-label", reveal ? "Hide password" : "Show password");
    });
  });
  document.querySelectorAll(".forgot-password-btn").forEach(function (button) {
    button.addEventListener("click", function () { openRecovery(""); });
  });
  document.getElementById("forgotPasswordForm").addEventListener("submit", handleForgotPasswordSubmit);
  document.getElementById("resetPasswordForm").addEventListener("submit", handleResetPasswordSubmit);
  document.getElementById("cancelRecoveryBtn").addEventListener("click", closeRecovery);
  document.getElementById("showStudentSignupBtn").addEventListener("click", function () {
    document.getElementById("studentSignupForm").classList.remove("hidden");
    document.getElementById("studentLoginForm").classList.add("hidden");
    document.getElementById("showStudentSignupBtn").classList.add("hidden");
    clearAuthError();
  });
  document.getElementById("hideStudentSignupBtn").addEventListener("click", function () {
    document.getElementById("studentSignupForm").classList.add("hidden");
    document.getElementById("studentLoginForm").classList.remove("hidden");
    document.getElementById("showStudentSignupBtn").classList.remove("hidden");
    clearAuthError();
  });
  document.getElementById("logoutBtn").addEventListener("click", handleLogout);

  document.querySelectorAll(".nav-btn").forEach(function (button) {
    button.addEventListener("click", function () {
      navigateTo(button.getAttribute("data-page"));
    });
  });
  document.getElementById("menuToggleBtn").addEventListener("click", openMobileSidebar);
  document.getElementById("closeSidebarBtn").addEventListener("click", closeMobileSidebar);
  document.getElementById("sidebarOverlay").addEventListener("click", closeMobileSidebar);
  document.getElementById("topbarRegisterBtn").addEventListener("click", function () { navigateTo("register"); });
  document.getElementById("dashRegisterBtn").addEventListener("click", function () { navigateTo("register"); });
  document.getElementById("viewAllFromDashBtn").addEventListener("click", function () { navigateTo("complaints"); });
  document.getElementById("complaintForm").addEventListener("submit", handleComplaintSubmit);

  document.getElementById("copyNewIdBtn").addEventListener("click", async function () {
    var id = this.getAttribute("data-id");
    try {
      await navigator.clipboard.writeText(id);
      showToast("Copied Complaint ID: " + id);
    } catch (_error) {
      showToast("Complaint ID: " + id);
    }
  });
  document.getElementById("trackNewIdBtn").addEventListener("click", function () {
    var id = this.getAttribute("data-id");
    document.getElementById("trackInput").value = id;
    navigateTo("track");
    trackComplaintById(id);
  });

  document.getElementById("searchInput").addEventListener("input", renderAllComplaints);
  document.getElementById("filterCategory").addEventListener("change", renderAllComplaints);
  document.getElementById("filterStatus").addEventListener("change", renderAllComplaints);
  document.getElementById("resetFiltersBtn").addEventListener("click", function () {
    document.getElementById("searchInput").value = "";
    document.getElementById("filterCategory").value = "All";
    document.getElementById("filterStatus").value = "All";
    renderAllComplaints();
  });
  document.getElementById("trackForm").addEventListener("submit", function (event) {
    event.preventDefault();
    trackComplaintById(document.getElementById("trackInput").value);
  });
  document.getElementById("quickTrackChips").addEventListener("click", function (event) {
    var button = event.target.closest(".quick-id-btn");
    if (!button) return;
    document.getElementById("trackInput").value = button.getAttribute("data-id");
    trackComplaintById(button.getAttribute("data-id"));
  });
  document.getElementById("adminStatusFilter").addEventListener("change", renderAdminPanel);
  document.getElementById("adminCategoryFilter").addEventListener("change", renderAdminPanel);
  document.getElementById("adminSearchId").addEventListener("input", renderAdminPanel);
  document.getElementById("adminDateFrom").addEventListener("change", renderAdminPanel);
  document.getElementById("adminDateTo").addEventListener("change", renderAdminPanel);
  document.getElementById("adminResetFiltersBtn").addEventListener("click", function () {
    document.getElementById("adminSearchId").value = "";
    document.getElementById("adminCategoryFilter").value = "All";
    document.getElementById("adminStatusFilter").value = "All";
    document.getElementById("adminDateFrom").value = "";
    document.getElementById("adminDateTo").value = "";
    renderAdminPanel();
  });
  document.getElementById("notificationsList").addEventListener("click", async function (event) {
    var button = event.target.closest(".mark-notification-read");
    if (!button) return;
    try {
      await apiRequest("/api/notifications/" + encodeURIComponent(button.getAttribute("data-id")) + "/read", {
        method: "PATCH",
      });
      await refreshNotifications();
    } catch (error) {
      showToast(error.message);
    }
  });
  document.getElementById("markAllNotificationsReadBtn").addEventListener("click", async function () {
    try {
      await apiRequest("/api/notifications/read-all", {method: "POST"});
      await refreshNotifications();
    } catch (error) {
      showToast(error.message);
    }
  });
  document.getElementById("profileForm").addEventListener("submit", handleProfileSubmit);
  document.getElementById("allComplaintsBody").addEventListener("click", function (event) {
    var button = event.target.closest(".view-details-btn");
    if (button) openDetailsModal(button.getAttribute("data-id"));
  });
  document.getElementById("adminComplaintsBody").addEventListener("click", function (event) {
    var button = event.target.closest(".admin-manage-btn");
    if (button) openAdminModal(button.getAttribute("data-id"));
  });
  document.getElementById("closeDetailsModalBtn").addEventListener("click", closeDetailsModal);
  document.getElementById("closeDetailsFooterBtn").addEventListener("click", closeDetailsModal);
  document.getElementById("detailsTrackShortcutBtn").addEventListener("click", function () {
    var id = this.getAttribute("data-id");
    closeDetailsModal();
    document.getElementById("trackInput").value = id;
    navigateTo("track");
    trackComplaintById(id);
  });
  document.getElementById("closeAdminModalBtn").addEventListener("click", closeAdminModal);
  document.getElementById("cancelAdminModalBtn").addEventListener("click", closeAdminModal);
  document.getElementById("adminUpdateForm").addEventListener("submit", handleAdminUpdateSubmit);
  document.getElementById("detailsModal").addEventListener("click", function (event) {
    if (event.target === this) closeDetailsModal();
  });
  document.getElementById("adminModal").addEventListener("click", function (event) {
    if (event.target === this) closeAdminModal();
  });
}

async function initApp() {
  bindEvents();
  var resetToken = new URLSearchParams(window.location.search).get("reset");
  if (resetToken) {
    showSignedOutScreen();
    openRecovery(resetToken);
    return;
  }
  try {
    var result = await apiRequest("/api/auth/me");
    showAuthenticatedApp(result.user);
  } catch (error) {
    showSignedOutScreen();
    if (error.message !== "Please sign in to continue.") showAuthError(error.message);
  }
}

document.addEventListener("DOMContentLoaded", initApp);
