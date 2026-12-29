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

function renderCurrentUser(user) {
  document.getElementById("currentUserLabel").textContent =
    user.name + " · " + (user.role === "admin" ? "Administrator" : "Student");
  document.getElementById("currentUserAvatar").textContent = user.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(function (part) { return part.charAt(0).toUpperCase(); })
    .join("") || "SC";
}

function formatGreeting(name) {
  var hour = new Date().getHours();
  var greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  return greeting + ", " + name;
}

function showAuthenticatedApp(user) {
  currentUser = user;
  document.getElementById("authScreen").classList.add("hidden");
  document.getElementById("appLayout").classList.remove("hidden");
  document.getElementById("appLayout").classList.toggle("role-admin", user.role === "admin");
  document.getElementById("appLayout").classList.toggle("role-student", user.role === "student");
  renderCurrentUser(user);
  document.getElementById("complaintsNavLabel").textContent =
    user.role === "admin" ? "All Complaints" : "My Complaints";
  var complaintsNavButton = document.querySelector('.nav-btn[data-page="complaints"]');
  complaintsNavButton.setAttribute("aria-label", user.role === "admin" ? "All complaints" : "My complaints");
  complaintsNavButton.setAttribute("title", user.role === "admin" ? "All complaints" : "My complaints");

  document.querySelectorAll(".nav-btn").forEach(function (button) {
    var page = button.getAttribute("data-page");
    button.classList.toggle(
      "hidden",
      (user.role === "student" && page === "admin") ||
        (user.role === "admin" && ["register", "track", "notifications"].includes(page))
    );
  });
  document.getElementById("adminDashboardChart").classList.toggle("hidden", user.role !== "admin");
  document.getElementById("statHighPriorityCard").classList.toggle("hidden", user.role !== "admin");
  document.getElementById("studentQuickActions").classList.toggle("hidden", user.role !== "student");
  document.getElementById("topbarNotificationBtn").classList.toggle("hidden", user.role !== "student");
  document.getElementById("profileStudentDetails").classList.toggle("hidden", user.role !== "student");
  document.getElementById("topbarRegisterBtn").classList.toggle("hidden", user.role !== "student");
  document.getElementById("dashRegisterBtn").classList.toggle("hidden", user.role !== "student");
  document.getElementById("adminDashQueueBtn").classList.toggle("hidden", user.role !== "admin");
  document.getElementById("pageTitle").textContent =
    user.role === "admin" ? "Admin Dashboard" : "Student Dashboard";
  document.getElementById("breadcrumbCurrent").textContent = "Dashboard";
  document.getElementById("pageSubtitle").textContent =
    user.role === "admin"
      ? "Review campus reports and follow verified resolution progress"
      : "Your campus reports and their resolution progress";
  document.getElementById("dashboardWelcome").textContent = formatGreeting(user.name);
  document.getElementById("dashboardIntro").textContent = user.role === "student"
    ? "Your campus reports, progress, and updates in one place."
    : "A live view of campus concerns and the teams working to resolve them.";
  document.getElementById("dashboardDate").textContent = new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date());
  closeAccountMenu();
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
  closeAccountMenu();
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
  document.getElementById("breadcrumbCurrent").textContent = pageTitles[pageName][0];
  closeAccountMenu();
  closeMobileSidebar();
}

function openMobileSidebar() {
  var appLayout = document.getElementById("appLayout");
  if (window.matchMedia("(max-width: 768px)").matches) {
    document.getElementById("sidebar").classList.add("open");
    document.getElementById("sidebarOverlay").classList.add("show");
    document.getElementById("menuToggleBtn").setAttribute("aria-label", "Close navigation menu");
    return;
  }
  appLayout.classList.toggle("sidebar-collapsed");
  document.getElementById("menuToggleBtn").setAttribute(
    "aria-label",
    appLayout.classList.contains("sidebar-collapsed") ? "Expand sidebar" : "Collapse sidebar",
  );
}

function closeMobileSidebar() {
  document.getElementById("sidebar").classList.remove("open");
  document.getElementById("sidebarOverlay").classList.remove("show");
  syncSidebarToggleLabel();
}

function syncSidebarToggleLabel() {
  var appLayout = document.getElementById("appLayout");
  var sidebar = document.getElementById("sidebar");
  var isMobile = window.matchMedia("(max-width: 768px)").matches;
  if (!isMobile) {
    sidebar.classList.remove("open");
    document.getElementById("sidebarOverlay").classList.remove("show");
  }
  var label = isMobile
    ? sidebar.classList.contains("open") ? "Close navigation menu" : "Open navigation menu"
    : appLayout.classList.contains("sidebar-collapsed") ? "Expand sidebar" : "Collapse sidebar";
  document.getElementById("menuToggleBtn").setAttribute("aria-label", label);
}

function closeAccountMenu() {
  var menu = document.getElementById("accountMenu");
  var toggle = document.getElementById("accountMenuToggle");
  if (!menu || !toggle) return;
  menu.classList.add("hidden");
  toggle.setAttribute("aria-expanded", "false");
}

function toggleAccountMenu() {
  var menu = document.getElementById("accountMenu");
  var toggle = document.getElementById("accountMenuToggle");
  var isOpen = menu.classList.toggle("hidden") === false;
  toggle.setAttribute("aria-expanded", String(isOpen));
}

function findComplaintById(id) {
  var target = String(id || "").trim().toUpperCase();
  return complaintsList.find(function (complaint) {
    return complaint.id.toUpperCase() === target;
  }) || null;
}

function renderDashboard() {
  var stats = {total: complaintsList.length, pending: 0, progress: 0, resolved: 0, highPriority: 0};
  complaintsList.forEach(function (complaint) {
    if (complaint.status === "Pending") stats.pending++;
    if (complaint.status === "In Progress") stats.progress++;
    if (complaint.status === "Resolved") stats.resolved++;
    if (complaint.priority === "High") stats.highPriority++;
  });
  document.getElementById("statTotal").textContent = stats.total;
  document.getElementById("statPending").textContent = stats.pending;
  document.getElementById("statInProgress").textContent = stats.progress;
  document.getElementById("statResolved").textContent = stats.resolved;
  document.getElementById("statHighPriority").textContent = stats.highPriority;
  renderDistributionChart("adminStatusChart", [
    ["Pending", stats.pending, "chart-pending"],
    ["In Progress", stats.progress, "chart-progress"],
    ["Resolved", stats.resolved, "chart-resolved"],
  ], stats.total);
  renderDistributionChart("adminCategoryChart", countComplaintField("category"), stats.total);
  renderDistributionChart("adminDepartmentChart", countComplaintField("department"), stats.total);
  renderTrendChart();
  renderRecentActivity();

  var tbody = document.getElementById("recentComplaintsBody");
  if (!complaintsList.length) {
    tbody.innerHTML = '<tr><td colspan="7"><div class="table-empty-state"><span class="empty-state-icon">+</span><strong>No reports yet</strong><small>New campus reports will show up here.</small></div></td></tr>';
    return;
  }
  tbody.innerHTML = complaintsList.slice(0, 5).map(function (item) {
    return "<tr>" +
      '<td class="mono-id">' + escapeHTML(item.id) + "</td>" +
      '<td class="cell-title">' + escapeHTML(item.title) + "</td>" +
      "<td>" + escapeHTML(item.category) + "</td>" +
      "<td>" + escapeHTML(item.location) + "</td>" +
      '<td class="tabular-nums">' + formatDate(item.date) + "</td>" +
      "<td>" + createStatusBadge(item.status) + "</td>" +
      '<td><button type="button" class="table-link view-details-btn" data-id="' + escapeHTML(item.id) + '">Details <span aria-hidden="true">→</span></button></td></tr>';
  }).join("");
}

function countComplaintField(field) {
  var counts = Object.create(null);
  complaintsList.forEach(function (complaint) {
    var label = complaint[field] || "Unspecified";
    counts[label] = (counts[label] || 0) + 1;
  });
  return Object.keys(counts).sort(function (left, right) {
    return counts[right] - counts[left] || left.localeCompare(right);
  }).map(function (label) {
    return [label, counts[label], "chart-category"];
  });
}

function renderDistributionChart(containerId, items, total) {
  var container = document.getElementById(containerId);
  if (!items.length) {
    container.innerHTML = '<p class="chart-empty">Complaint data will appear here when reports are submitted.</p>';
    return;
  }
  container.innerHTML = items.map(function (item) {
    var percent = total ? Math.round((item[1] / total) * 100) : 0;
    return '<div class="status-chart-row"><div class="status-chart-label"><span>' + escapeHTML(item[0]) +
      '</span><strong>' + item[1] + '</strong></div><div class="status-chart-track"><span class="' +
      item[2] + '" style="width:' + percent + '%"></span></div></div>';
  }).join("");
}

function sortComplaints(items, sortBy) {
  var priorityRank = {High: 0, Medium: 1, Low: 2};
  items.sort(function (left, right) {
    if (sortBy === "priority") {
      return priorityRank[left.priority] - priorityRank[right.priority] ||
        right.date.localeCompare(left.date);
    }
    return sortBy === "oldest"
      ? left.date.localeCompare(right.date)
      : right.date.localeCompare(left.date);
  });
}

function renderAdminDepartmentOptions() {
  var select = document.getElementById("adminDepartmentFilter");
  var selected = select.value;
  var departments = Array.from(new Set(complaintsList.map(function (item) {
    return item.department || "Unspecified";
  }))).sort(function (left, right) {
    return left.localeCompare(right);
  });
  select.innerHTML = '<option value="All">All departments</option>' + departments.map(function (department) {
    return '<option value="' + escapeHTML(department) + '">' + escapeHTML(department) + '</option>';
  }).join("");
  select.value = departments.includes(selected) ? selected : "All";
}

function syncChoiceButtons(selectId) {
  var select = document.getElementById(selectId);
  document.querySelectorAll('.choice-card[data-select-id="' + selectId + '"]').forEach(function (button) {
    var selected = button.getAttribute("data-value") === select.value;
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
}

function bindChoiceButtons() {
  document.querySelectorAll(".choice-card[data-select-id]").forEach(function (button) {
    button.addEventListener("click", function () {
      var select = document.getElementById(button.getAttribute("data-select-id"));
      select.value = button.getAttribute("data-value");
      select.dispatchEvent(new Event("change", {bubbles: true}));
      syncChoiceButtons(select.id);
    });
  });
  ["complaintCategory", "complaintPriority"].forEach(syncChoiceButtons);
}

function updateDescriptionCharacterCount() {
  var description = document.getElementById("complaintDescription");
  document.getElementById("descriptionCharacterCount").textContent =
    description.value.length.toLocaleString() + " / 4,000";
}

function renderTrendChart() {
  var container = document.getElementById("adminTrendChart");
  var now = new Date();
  var months = [];
  for (var offset = 5; offset >= 0; offset--) {
    var month = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    months.push({
      key: month.getFullYear() + "-" + String(month.getMonth() + 1).padStart(2, "0"),
      label: new Intl.DateTimeFormat(undefined, {month: "short"}).format(month),
      count: 0,
    });
  }
  complaintsList.forEach(function (complaint) {
    var date = new Date(complaint.date.length === 10 ? complaint.date + "T00:00:00" : complaint.date);
    if (Number.isNaN(date.getTime())) return;
    var key = date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0");
    var bucket = months.find(function (item) { return item.key === key; });
    if (bucket) bucket.count++;
  });
  var peak = months.reduce(function (maximum, month) { return Math.max(maximum, month.count); }, 0);
  container.innerHTML = months.map(function (month) {
    var height = peak ? Math.max(8, Math.round((month.count / peak) * 100)) : 0;
    return '<div class="trend-column" aria-label="' + escapeHTML(month.label) + ': ' + month.count + ' complaints">' +
      '<strong>' + month.count + '</strong><span class="trend-bar' + (month.count ? " has-value" : "") +
      '" style="--trend-height:' + height + '%"></span><small>' + escapeHTML(month.label) + '</small></div>';
  }).join("");
}

function renderRecentActivity() {
  var container = document.getElementById("recentActivityList");
  var activity = [];
  complaintsList.forEach(function (complaint) {
    activity.push({
      complaint: complaint,
      date: complaint.date,
      label: "Report submitted",
      description: complaint.title,
      status: "Submitted",
    });
    (complaint.history || []).forEach(function (update) {
      activity.push({
        complaint: complaint,
        date: update.updatedAt,
        label: "Status updated to " + update.status,
        description: update.response || complaint.title,
        status: update.status,
      });
    });
  });
  activity.sort(function (left, right) {
    return new Date(right.date).getTime() - new Date(left.date).getTime();
  });
  var recent = activity.slice(0, 5);
  container.innerHTML = recent.length
    ? recent.map(function (item) {
      return '<article class="activity-item"><span class="activity-marker ' +
        (item.status === "Resolved" ? "activity-marker-resolved" : item.status === "In Progress" ? "activity-marker-progress" : "") +
        '"></span><div class="activity-item-copy"><div class="activity-item-heading"><strong>' +
        escapeHTML(item.label) + '</strong><time>' + escapeHTML(item.date.length === 10 ? formatDate(item.date) : formatDateTime(item.date)) +
        '</time></div><p>' + escapeHTML(item.description) + '</p><button type="button" class="activity-complaint-link" data-id="' +
        escapeHTML(item.complaint.id) + '">' + escapeHTML(item.complaint.id) + ' <span aria-hidden="true">→</span></button></div></article>';
    }).join("")
    : '<div class="activity-empty"><span class="activity-empty-icon">✓</span><strong>Nothing to catch up on</strong><p>New reports and status changes will appear here.</p></div>';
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
  var priority = document.getElementById("filterPriority").value;
  var sortBy = document.getElementById("complaintSort").value;
  var filtered = complaintsList.filter(function (item) {
    var searchable = [item.id, item.title, item.category, item.location].join(" ").toLowerCase();
    return searchable.includes(searchTerm) &&
      (category === "All" || item.category === category) &&
      (status === "All" || item.status === status) &&
      (priority === "All" || item.priority === priority);
  });
  sortComplaints(filtered, sortBy);

  document.getElementById("complaintsCountText").textContent =
    "Showing " + filtered.length + " of " + complaintsList.length + " complaints" +
    (status !== "All" ? " · " + status : "");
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
  var updates = (complaint.history || []).slice().reverse();
  var entries = updates.map(function (update) {
    return '<article class="history-entry"><span class="history-marker"></span><div class="history-entry-body">' +
      '<div class="history-entry-heading"><strong>' + escapeHTML(update.status) + '</strong><time>' +
      escapeHTML(formatDateTime(update.updatedAt)) + '</time></div><p>' + escapeHTML(update.response || "No administrator remarks provided.") +
      '</p><small>Updated by ' + escapeHTML(update.adminName) + '</small><a class="evidence-preview" href="' +
      escapeHTML(update.evidenceUrl) + '" target="_blank" rel="noopener"><img src="' + escapeHTML(update.evidenceUrl) +
      '" alt="Evidence for ' + escapeHTML(update.status) + ' update" loading="lazy"><span>View evidence</span></a></div></article>';
  });
  entries.push('<article class="history-entry history-entry-submitted"><span class="history-marker"></span><div class="history-entry-body">' +
    '<div class="history-entry-heading"><strong>Report submitted</strong><time>' + escapeHTML(formatDate(complaint.date)) +
    '</time></div><p>Your report was received by the campus team.</p></div></article>');
  container.innerHTML = '<h3 class="card-title">Activity &amp; evidence</h3><div class="history-timeline">' +
    entries.join("") + '</div>';
}

function updateStatusStepper(status, prefix) {
  var steps = [prefix + "Pending", prefix + "InProgress", prefix + "Resolved"];
  var activeStep = status === "Resolved" ? 2 : status === "In Progress" ? 1 : 0;
  steps.forEach(function (id, index) {
    var step = document.getElementById(id);
    step.className = "step-item";
    if (index < activeStep) step.classList.add("completed");
    if (index === activeStep) {
      step.classList.add("current");
      if (activeStep === 2) step.classList.add("step-resolved");
    }
  });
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

  updateStatusStepper(complaint.status, "step");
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
  var department = document.getElementById("adminDepartmentFilter").value;
  var priority = document.getElementById("adminPriorityFilter").value;
  var sortBy = document.getElementById("adminSortFilter").value;
  var search = document.getElementById("adminSearchId").value.trim().toLowerCase();
  var dateFrom = document.getElementById("adminDateFrom").value;
  var dateTo = document.getElementById("adminDateTo").value;
  var filtered = complaintsList.filter(function (item) {
    var searchable = [item.id, item.title, item.studentName, item.usn, item.department, item.location].join(" ").toLowerCase();
    return (!search || searchable.includes(search)) &&
      (status === "All" || item.status === status) &&
      (category === "All" || item.category === category) &&
      (department === "All" || (item.department || "Unspecified") === department) &&
      (priority === "All" || item.priority === priority) &&
      (!dateFrom || item.date >= dateFrom) &&
      (!dateTo || item.date <= dateTo);
  });
  sortComplaints(filtered, sortBy);
  document.getElementById("adminSummaryText").textContent =
    "Showing " + filtered.length + " of " + complaintsList.length + " reports" +
    (status !== "All" ? " · " + status : "");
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
      "<td>" + createPriorityTag(item.priority) + "</td>" +
      "<td>" + createStatusBadge(item.status) + "</td>" +
      '<td style="max-width:220px; font-size:13px;">' + escapeHTML(item.adminResponse || "No response yet") + "</td>" +
      '<td class="table-actions"><button type="button" class="btn btn-light-blue btn-sm view-details-btn" data-id="' +
      escapeHTML(item.id) + '">Details</button><button type="button" class="btn btn-primary btn-sm admin-manage-btn" data-id="' +
      escapeHTML(item.id) + '">Update</button></td></tr>';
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
  updateStatusStepper(complaint.status, "detailsStep");
  document.getElementById("detailsModalDescription").textContent = complaint.description;
  document.getElementById("detailsModalResponse").textContent =
    complaint.adminResponse || "No administrator response posted yet.";
  document.getElementById("detailsTrackShortcutBtn").classList.toggle("hidden", currentUser.role !== "student");
  document.getElementById("detailsAdminUpdateBtn").classList.toggle("hidden", currentUser.role !== "admin");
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
  ["notificationCount", "topbarNotificationCount"].forEach(function (id) {
    var count = document.getElementById(id);
    count.textContent = unread > 99 ? "99+" : String(unread);
    count.classList.toggle("hidden", unread === 0);
  });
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
    renderCurrentUser(currentUser);
    if (currentUser.role === "student") document.getElementById("studentName").value = currentUser.name;
    document.getElementById("dashboardWelcome").textContent = formatGreeting(currentUser.name);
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
  renderAdminDepartmentOptions();
  renderQuickTrackChips();
  if (currentUser.role === "admin") renderAdminPanel();
  if (lastTrackedId) trackComplaintById(lastTrackedId);
  await refreshNotifications();
}

function bindEvents() {
  window.addEventListener("resize", syncSidebarToggleLabel);
  syncSidebarToggleLabel();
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
  document.getElementById("accountMenuToggle").addEventListener("click", toggleAccountMenu);
  document.getElementById("openProfileBtn").addEventListener("click", function () { navigateTo("profile"); });
  document.getElementById("topbarNotificationBtn").addEventListener("click", function () { navigateTo("notifications"); });
  document.addEventListener("click", function (event) {
    if (!event.target.closest("#accountDropdown")) closeAccountMenu();
  });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") closeAccountMenu();
  });
  document.getElementById("globalSearchInput").addEventListener("keydown", function (event) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    var search = event.currentTarget.value.trim();
    if (currentUser.role === "admin") {
      document.getElementById("adminSearchId").value = search;
      navigateTo("admin");
      renderAdminPanel();
    } else {
      document.getElementById("searchInput").value = search;
      navigateTo("complaints");
      renderAllComplaints();
    }
  });
  document.getElementById("topbarRegisterBtn").addEventListener("click", function () { navigateTo("register"); });
  document.getElementById("dashRegisterBtn").addEventListener("click", function () { navigateTo("register"); });
  document.getElementById("viewAllFromDashBtn").addEventListener("click", function () { navigateTo("complaints"); });
  document.getElementById("adminDashQueueBtn").addEventListener("click", function () { navigateTo("admin"); });
  document.getElementById("quickSubmitComplaint").addEventListener("click", function () { navigateTo("register"); });
  document.getElementById("quickViewHistory").addEventListener("click", function () {
    document.getElementById("searchInput").value = "";
    document.getElementById("filterCategory").value = "All";
    document.getElementById("filterStatus").value = "All";
    document.getElementById("filterPriority").value = "All";
    document.getElementById("complaintSort").value = "newest";
    navigateTo("complaints");
    renderAllComplaints();
  });
  [["quickViewPending", "Pending"], ["quickViewResolved", "Resolved"]].forEach(function (action) {
    document.getElementById(action[0]).addEventListener("click", function () {
      document.getElementById("searchInput").value = "";
      document.getElementById("filterCategory").value = "All";
      document.getElementById("filterStatus").value = action[1];
      document.getElementById("filterPriority").value = "All";
      document.getElementById("complaintSort").value = "newest";
      navigateTo("complaints");
      renderAllComplaints();
    });
  });
  document.getElementById("complaintForm").addEventListener("submit", handleComplaintSubmit);
  document.getElementById("complaintForm").addEventListener("reset", function () {
    window.setTimeout(function () {
      syncChoiceButtons("complaintCategory");
      syncChoiceButtons("complaintPriority");
      updateDescriptionCharacterCount();
    }, 0);
  });
  bindChoiceButtons();
  document.getElementById("complaintDescription").addEventListener("input", updateDescriptionCharacterCount);
  updateDescriptionCharacterCount();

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
  document.getElementById("filterPriority").addEventListener("change", renderAllComplaints);
  document.getElementById("complaintSort").addEventListener("change", renderAllComplaints);
  document.getElementById("resetFiltersBtn").addEventListener("click", function () {
    document.getElementById("searchInput").value = "";
    document.getElementById("filterCategory").value = "All";
    document.getElementById("filterStatus").value = "All";
    document.getElementById("filterPriority").value = "All";
    document.getElementById("complaintSort").value = "newest";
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
  document.getElementById("adminDepartmentFilter").addEventListener("change", renderAdminPanel);
  document.getElementById("adminPriorityFilter").addEventListener("change", renderAdminPanel);
  document.getElementById("adminSortFilter").addEventListener("change", renderAdminPanel);
  document.getElementById("adminSearchId").addEventListener("input", renderAdminPanel);
  document.getElementById("adminDateFrom").addEventListener("change", renderAdminPanel);
  document.getElementById("adminDateTo").addEventListener("change", renderAdminPanel);
  document.getElementById("adminResetFiltersBtn").addEventListener("click", function () {
    document.getElementById("adminSearchId").value = "";
    document.getElementById("adminDepartmentFilter").value = "All";
    document.getElementById("adminCategoryFilter").value = "All";
    document.getElementById("adminStatusFilter").value = "All";
    document.getElementById("adminPriorityFilter").value = "All";
    document.getElementById("adminSortFilter").value = "newest";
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
    var detailsButton = event.target.closest(".view-details-btn");
    if (detailsButton) {
      openDetailsModal(detailsButton.getAttribute("data-id"));
      return;
    }
    var button = event.target.closest(".admin-manage-btn");
    if (button) openAdminModal(button.getAttribute("data-id"));
  });
  document.getElementById("recentComplaintsBody").addEventListener("click", function (event) {
    var button = event.target.closest(".view-details-btn");
    if (button) openDetailsModal(button.getAttribute("data-id"));
  });
  document.getElementById("recentActivityList").addEventListener("click", function (event) {
    var button = event.target.closest(".activity-complaint-link");
    if (button) openDetailsModal(button.getAttribute("data-id"));
  });
  document.getElementById("closeDetailsModalBtn").addEventListener("click", closeDetailsModal);
  document.getElementById("closeDetailsFooterBtn").addEventListener("click", closeDetailsModal);
  document.getElementById("detailsAdminUpdateBtn").addEventListener("click", function () {
    var complaintId = document.getElementById("detailsModalId").textContent;
    closeDetailsModal();
    openAdminModal(complaintId);
  });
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
