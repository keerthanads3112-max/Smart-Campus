/* =========================================================
   Smart Campus – College Complaint Management System
   Beginner-Friendly Vanilla JavaScript + localStorage
   ========================================================= */

// Keys used to store and check data in browser localStorage
var STORAGE_KEY = "smartCampusComplaints";
var INIT_KEY = "smartCampusInitialized";

// Initial sample complaints loaded only on the very first visit
var SAMPLE_COMPLAINTS = [
  {
    id: "CMP001",
    studentName: "Aarav Sharma",
    usn: "1MS22CS014",
    department: "CSE",
    category: "Internet / Wi-Fi",
    location: "Computer Lab 2, Block A",
    title: "Wi-Fi not working in Computer Lab 2",
    description:
      "The campus Wi-Fi network disconnects every few minutes in Computer Lab 2, making it difficult to access online lab assignments.",
    priority: "High",
    status: "Pending",
    date: "2026-11-24",
    adminResponse: ""
  },
  {
    id: "CMP002",
    studentName: "Priya Nair",
    usn: "1MS22IS038",
    department: "ISE",
    category: "Classroom Maintenance",
    location: "Room 304, Academic Block",
    title: "Classroom projector not working",
    description:
      "The ceiling-mounted projector in Room 304 powers on but shows 'No Signal' when connected via HDMI.",
    priority: "Medium",
    status: "In Progress",
    date: "2026-11-25",
    adminResponse: "IT maintenance team has inspected the HDMI port and ordered a replacement cable."
  },
  {
    id: "CMP003",
    studentName: "Rohan Kulkarni",
    usn: "1MS22CS079",
    department: "CSE",
    category: "Electrical Issues",
    location: "CSE Block, 2nd Floor Corridor",
    title: "Lights not working in CSE Block",
    description:
      "Three LED tube lights near the CSE seminar hall corridor are completely out, causing low visibility in the evening.",
    priority: "Medium",
    status: "Resolved",
    date: "2026-11-21",
    adminResponse: "Electrician replaced the faulty tube lights and checked the main switchboard."
  },
  {
    id: "CMP004",
    studentName: "Sneha Patel",
    usn: "1MS22EC026",
    department: "ECE",
    category: "Washroom Maintenance",
    location: "ECE Block, Ground Floor",
    title: "Water leakage in washroom",
    description:
      "Continuous water leakage from the second washbasin tap in the ground floor washroom is making the floor slippery.",
    priority: "High",
    status: "Pending",
    date: "2026-11-27",
    adminResponse: ""
  },
  {
    id: "CMP005",
    studentName: "Karthik Rao",
    usn: "1MS22AI019",
    department: "AIML",
    category: "Laboratory Equipment",
    location: "Programming Lab 1",
    title: "Computer keyboard not working in Lab 1",
    description:
      "Several keys on System No. 12 in Lab 1 are unresponsive during practical coding sessions.",
    priority: "Low",
    status: "In Progress",
    date: "2026-11-28",
    adminResponse: "Lab technician has logged the hardware issue and scheduled keyboard replacement."
  }
];

// Global array holding all complaints in memory
var complaintsList = [];
var activeAdminComplaintId = "";
var lastTrackedId = "";

/**
 * Loads complaints from localStorage.
 * Seeds sample complaints only if the application is opened for the first time.
 */
function loadComplaints() {
  var isInitialized = localStorage.getItem(INIT_KEY);
  var storedData = localStorage.getItem(STORAGE_KEY);

  if (!isInitialized && storedData === null) {
    complaintsList = SAMPLE_COMPLAINTS.slice();
    saveComplaints(complaintsList);
    localStorage.setItem(INIT_KEY, "true");
  } else {
    try {
      complaintsList = storedData ? JSON.parse(storedData) : [];
    } catch (error) {
      complaintsList = [];
    }
  }
}

/**
 * Saves the complaints array into browser localStorage.
 */
function saveComplaints(list) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
}

/**
 * Generates the next unique Complaint ID such as CMP001, CMP006, etc.
 */
function generateComplaintId() {
  var maxNumber = 0;

  for (var i = 0; i < complaintsList.length; i++) {
    var idText = complaintsList[i].id || "";
    var numericPart = parseInt(idText.replace("CMP", ""), 10);
    if (!isNaN(numericPart) && numericPart > maxNumber) {
      maxNumber = numericPart;
    }
  }

  var nextNumber = maxNumber + 1;
  var paddedNumber = String(nextNumber);
  while (paddedNumber.length < 3) {
    paddedNumber = "0" + paddedNumber;
  }

  return "CMP" + paddedNumber;
}

/**
 * Returns today's date in YYYY-MM-DD format.
 */
function getTodayDate() {
  var today = new Date();
  var year = today.getFullYear();
  var month = String(today.getMonth() + 1);
  var day = String(today.getDate());

  if (month.length < 2) month = "0" + month;
  if (day.length < 2) day = "0" + day;

  return year + "-" + month + "-" + day;
}

/**
 * Formats YYYY-MM-DD into a readable date like "29 Nov 2026".
 */
function formatDate(dateStr) {
  if (!dateStr) return "-";
  var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;

  var year = parts[0];
  var monthIndex = parseInt(parts[1], 10) - 1;
  var day = parts[2];

  if (monthIndex >= 0 && monthIndex < 12) {
    return day + " " + months[monthIndex] + " " + year;
  }
  return dateStr;
}

/**
 * Escapes special HTML characters to safely display user-entered text.
 */
function escapeHTML(text) {
  if (!text) return "";
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Returns an HTML badge string for a complaint status.
 */
function createStatusBadge(status) {
  var cssClass = "badge-pending";
  if (status === "In Progress") {
    cssClass = "badge-progress";
  } else if (status === "Resolved") {
    cssClass = "badge-resolved";
  }
  return '<span class="badge ' + cssClass + '">' + escapeHTML(status) + "</span>";
}

/**
 * Returns an HTML tag string for complaint priority.
 */
function createPriorityTag(priority) {
  var cssClass = "priority-low";
  if (priority === "High") {
    cssClass = "priority-high";
  } else if (priority === "Medium") {
    cssClass = "priority-medium";
  }
  return '<span class="priority-tag ' + cssClass + '">' + escapeHTML(priority) + "</span>";
}

/**
 * Finds a single complaint object by its ID (case-insensitive).
 */
function findComplaintById(complaintId) {
  var targetId = String(complaintId || "").trim().toUpperCase();
  for (var i = 0; i < complaintsList.length; i++) {
    if (complaintsList[i].id.toUpperCase() === targetId) {
      return complaintsList[i];
    }
  }
  return null;
}

/**
 * Displays a temporary notification message at the bottom-right corner.
 */
function showToast(message) {
  var toast = document.getElementById("toastMessage");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.remove("hidden");

  setTimeout(function () {
    toast.classList.add("hidden");
  }, 3000);
}

/**
 * Switches between the six application pages without reloading the browser.
 */
function navigateTo(pageName) {
  var pageSections = document.querySelectorAll(".page-section");
  var navButtons = document.querySelectorAll(".nav-btn");

  for (var i = 0; i < pageSections.length; i++) {
    pageSections[i].classList.remove("active");
  }

  for (var j = 0; j < navButtons.length; j++) {
    navButtons[j].classList.remove("active");
    if (navButtons[j].getAttribute("data-page") === pageName) {
      navButtons[j].classList.add("active");
    }
  }

  var activeSection = document.getElementById("page-" + pageName);
  if (activeSection) {
    activeSection.classList.add("active");
  }

  // Update Top Bar title and subtitle based on the selected section
  var pageTitles = {
    dashboard: ["Dashboard", "Overview of campus complaints and resolution progress"],
    register: ["Register Complaint", "Submit a new campus facility or maintenance issue"],
    complaints: ["All Complaints", "Search, filter, and inspect all reported campus issues"],
    track: ["Track Complaint", "Check live status progression using your Complaint ID"],
    admin: ["Admin Panel", "Demonstration Admin Interface for managing complaint statuses"],
    about: ["About Smart Campus", "Project overview, objectives, and system workflow"]
  };

  var titleEl = document.getElementById("pageTitle");
  var subtitleEl = document.getElementById("pageSubtitle");
  if (titleEl && subtitleEl && pageTitles[pageName]) {
    titleEl.textContent = pageTitles[pageName][0];
    subtitleEl.textContent = pageTitles[pageName][1];
  }

  closeMobileSidebar();
}

/**
 * Opens or closes the sidebar drawer on mobile viewports.
 */
function openMobileSidebar() {
  document.getElementById("sidebar").classList.add("open");
  document.getElementById("sidebarOverlay").classList.add("show");
}

function closeMobileSidebar() {
  document.getElementById("sidebar").classList.remove("open");
  document.getElementById("sidebarOverlay").classList.remove("show");
}

/**
 * Updates the four Dashboard statistic cards and the Recently Submitted table.
 */
function renderDashboard() {
  var total = complaintsList.length;
  var pending = 0;
  var inProgress = 0;
  var resolved = 0;

  for (var i = 0; i < complaintsList.length; i++) {
    var status = complaintsList[i].status;
    if (status === "Pending") {
      pending++;
    } else if (status === "In Progress") {
      inProgress++;
    } else if (status === "Resolved") {
      resolved++;
    }
  }

  document.getElementById("statTotal").textContent = total;
  document.getElementById("statPending").textContent = pending;
  document.getElementById("statInProgress").textContent = inProgress;
  document.getElementById("statResolved").textContent = resolved;

  // Show the 5 most recently added complaints (newest first)
  var tbody = document.getElementById("recentComplaintsBody");
  tbody.innerHTML = "";

  if (complaintsList.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="6" style="text-align:center; color:#64748b;">No complaints registered yet.</td></tr>';
    return;
  }

  var recentList = complaintsList.slice().reverse().slice(0, 5);
  var rowsHtml = "";

  for (var j = 0; j < recentList.length; j++) {
    var item = recentList[j];
    rowsHtml +=
      "<tr>" +
      '<td class="mono-id">' + escapeHTML(item.id) + "</td>" +
      '<td class="cell-title">' + escapeHTML(item.title) + "</td>" +
      "<td>" + escapeHTML(item.category) + "</td>" +
      "<td>" + escapeHTML(item.location) + "</td>" +
      '<td class="tabular-nums">' + formatDate(item.date) + "</td>" +
      "<td>" + createStatusBadge(item.status) + "</td>" +
      "</tr>";
  }

  tbody.innerHTML = rowsHtml;
}

/**
 * Handles new complaint form submission, validation, ID generation, and storage.
 */
function handleComplaintSubmit(event) {
  event.preventDefault();

  var studentName = document.getElementById("studentName").value.trim();
  var usn = document.getElementById("studentUsn").value.trim().toUpperCase();
  var department = document.getElementById("studentDepartment").value;
  var category = document.getElementById("complaintCategory").value;
  var location = document.getElementById("complaintLocation").value.trim();
  var priority = document.getElementById("complaintPriority").value;
  var title = document.getElementById("complaintTitle").value.trim();
  var description = document.getElementById("complaintDescription").value.trim();

  var errorBox = document.getElementById("registerErrorBox");
  var successBox = document.getElementById("registerSuccessBox");

  errorBox.classList.add("hidden");
  successBox.classList.add("hidden");

  // Validate required fields
  if (
    !studentName ||
    !usn ||
    !department ||
    !category ||
    !location ||
    !priority ||
    !title ||
    !description
  ) {
    errorBox.textContent = "Please fill in all required fields before submitting your complaint.";
    errorBox.classList.remove("hidden");
    return;
  }

  // Create new complaint object
  var newId = generateComplaintId();
  var newComplaint = {
    id: newId,
    studentName: studentName,
    usn: usn,
    department: department,
    category: category,
    location: location,
    title: title,
    description: description,
    priority: priority,
    status: "Pending",
    date: getTodayDate(),
    adminResponse: ""
  };

  // Save to array and localStorage
  complaintsList.push(newComplaint);
  saveComplaints(complaintsList);

  // Show success message with generated ID
  document.getElementById("generatedComplaintId").textContent = newId;
  document.getElementById("trackNewIdBtn").setAttribute("data-id", newId);
  document.getElementById("copyNewIdBtn").setAttribute("data-id", newId);
  successBox.classList.remove("hidden");

  // Reset form and refresh all pages
  document.getElementById("complaintForm").reset();
  refreshAllViews();
  showToast("Complaint " + newId + " submitted successfully!");
}

/**
 * Renders the All Complaints table with search, category filter, and status filter.
 */
function renderAllComplaints() {
  var searchTerm = document.getElementById("searchInput").value.trim().toLowerCase();
  var selectedCategory = document.getElementById("filterCategory").value;
  var selectedStatus = document.getElementById("filterStatus").value;

  var filteredList = [];

  for (var i = 0; i < complaintsList.length; i++) {
    var item = complaintsList[i];
    var matchesSearch =
      item.id.toLowerCase().indexOf(searchTerm) !== -1 ||
      item.title.toLowerCase().indexOf(searchTerm) !== -1;
    var matchesCategory = selectedCategory === "All" || item.category === selectedCategory;
    var matchesStatus = selectedStatus === "All" || item.status === selectedStatus;

    if (matchesSearch && matchesCategory && matchesStatus) {
      filteredList.push(item);
    }
  }

  // Show newest complaints first
  filteredList.reverse();

  var tbody = document.getElementById("allComplaintsBody");
  var emptyState = document.getElementById("complaintsEmptyState");
  var countText = document.getElementById("complaintsCountText");

  countText.textContent = "Showing " + filteredList.length + " of " + complaintsList.length + " complaints";

  if (filteredList.length === 0) {
    tbody.innerHTML = "";
    emptyState.classList.remove("hidden");
    return;
  }

  emptyState.classList.add("hidden");
  var rowsHtml = "";

  for (var j = 0; j < filteredList.length; j++) {
    var c = filteredList[j];
    rowsHtml +=
      "<tr>" +
      '<td class="mono-id">' + escapeHTML(c.id) + "</td>" +
      "<td>" +
      escapeHTML(c.studentName) +
      '<span class="cell-subtext">' + escapeHTML(c.usn) + " · " + escapeHTML(c.department) + "</span>" +
      "</td>" +
      "<td>" + escapeHTML(c.category) + "</td>" +
      '<td class="cell-title">' + escapeHTML(c.title) + "</td>" +
      "<td>" + escapeHTML(c.location) + "</td>" +
      '<td class="tabular-nums">' + formatDate(c.date) + "</td>" +
      "<td>" + createPriorityTag(c.priority) + "</td>" +
      "<td>" + createStatusBadge(c.status) + "</td>" +
      '<td><button type="button" class="btn btn-light-blue btn-sm view-details-btn" data-id="' +
      escapeHTML(c.id) +
      '">View Details</button></td>' +
      "</tr>";
  }

  tbody.innerHTML = rowsHtml;
}

/**
 * Searches and displays a complaint's status and progression on the Track Complaint page.
 */
function trackComplaintById(complaintId) {
  var cleanId = String(complaintId || "").trim().toUpperCase();
  var errorBox = document.getElementById("trackErrorBox");
  var resultCard = document.getElementById("trackResultCard");

  errorBox.classList.add("hidden");

  if (!cleanId) {
    resultCard.classList.add("hidden");
    errorBox.textContent = "Please enter a valid Complaint ID (for example, CMP001).";
    errorBox.classList.remove("hidden");
    lastTrackedId = "";
    return;
  }

  var complaint = findComplaintById(cleanId);

  if (!complaint) {
    resultCard.classList.add("hidden");
    errorBox.textContent =
      'No complaint found with ID "' + cleanId + '". Please verify the Complaint ID and try again.';
    errorBox.classList.remove("hidden");
    lastTrackedId = "";
    return;
  }

  lastTrackedId = complaint.id;

  // Populate complaint details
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

  var adminResponseEl = document.getElementById("trackResultAdminResponse");
  if (complaint.adminResponse && complaint.adminResponse.trim() !== "") {
    adminResponseEl.textContent = complaint.adminResponse;
  } else {
    adminResponseEl.textContent = "No administrator response posted yet.";
  }

  // Update Status Stepper: Pending -> In Progress -> Resolved
  var stepPending = document.getElementById("stepPending");
  var stepInProgress = document.getElementById("stepInProgress");
  var stepResolved = document.getElementById("stepResolved");

  stepPending.className = "step-item";
  stepInProgress.className = "step-item";
  stepResolved.className = "step-item";

  if (complaint.status === "Pending") {
    stepPending.classList.add("current");
  } else if (complaint.status === "In Progress") {
    stepPending.classList.add("completed");
    stepInProgress.classList.add("current");
  } else if (complaint.status === "Resolved") {
    stepPending.classList.add("completed");
    stepInProgress.classList.add("completed");
    stepResolved.classList.add("current", "step-resolved");
  }

  resultCard.classList.remove("hidden");
}

/**
 * Renders quick-click Complaint ID buttons on the Track page for fast demonstration.
 */
function renderQuickTrackChips() {
  var container = document.getElementById("quickTrackChips");
  if (!container) return;

  var recent = complaintsList.slice().reverse().slice(0, 6);
  var html = "<span>Quick lookup:</span>";

  for (var i = 0; i < recent.length; i++) {
    html +=
      '<button type="button" class="quick-id-btn" data-id="' +
      escapeHTML(recent[i].id) +
      '">' +
      escapeHTML(recent[i].id) +
      "</button>";
  }

  container.innerHTML = html;
}

/**
 * Renders the demonstration Admin Panel table with status filtering.
 */
function renderAdminPanel() {
  var statusFilter = document.getElementById("adminStatusFilter").value;
  var filtered = [];

  for (var i = 0; i < complaintsList.length; i++) {
    if (statusFilter === "All" || complaintsList[i].status === statusFilter) {
      filtered.push(complaintsList[i]);
    }
  }

  filtered.reverse();

  var tbody = document.getElementById("adminComplaintsBody");
  var emptyState = document.getElementById("adminEmptyState");
  var summaryText = document.getElementById("adminSummaryText");

  summaryText.textContent = "Showing " + filtered.length + " complaints (" + statusFilter + ")";

  if (filtered.length === 0) {
    tbody.innerHTML = "";
    emptyState.classList.remove("hidden");
    return;
  }

  emptyState.classList.add("hidden");
  var rowsHtml = "";

  for (var j = 0; j < filtered.length; j++) {
    var c = filtered[j];
    var responsePreview = c.adminResponse ? escapeHTML(c.adminResponse) : '<span style="color:#64748b;">No response yet</span>';

    rowsHtml +=
      "<tr>" +
      '<td class="mono-id">' + escapeHTML(c.id) + "</td>" +
      "<td>" +
      escapeHTML(c.studentName) +
      '<span class="cell-subtext">' + escapeHTML(c.department) + " · " + escapeHTML(c.usn) + "</span>" +
      "</td>" +
      "<td>" + escapeHTML(c.category) + "</td>" +
      '<td class="cell-title">' + escapeHTML(c.title) + "</td>" +
      "<td>" + escapeHTML(c.location) + "</td>" +
      "<td>" + createStatusBadge(c.status) + "</td>" +
      '<td style="max-width:220px; font-size:13px;">' + responsePreview + "</td>" +
      '<td><button type="button" class="btn btn-primary btn-sm admin-manage-btn" data-id="' +
      escapeHTML(c.id) +
      '">Update Status</button></td>' +
      "</tr>";
  }

  tbody.innerHTML = rowsHtml;
}

/**
 * Opens the View Complaint Details modal for any complaint ID.
 */
function openDetailsModal(complaintId) {
  var complaint = findComplaintById(complaintId);
  if (!complaint) return;

  document.getElementById("detailsModalId").textContent = complaint.id;
  document.getElementById("detailsModalTitle").textContent = complaint.title;
  document.getElementById("detailsModalStudent").textContent =
    complaint.studentName + " (" + complaint.usn + ")";
  document.getElementById("detailsModalDept").textContent = complaint.department;
  document.getElementById("detailsModalCategory").textContent = complaint.category;
  document.getElementById("detailsModalLocation").textContent = complaint.location;
  document.getElementById("detailsModalDate").textContent = formatDate(complaint.date);
  document.getElementById("detailsModalPriority").innerHTML = createPriorityTag(complaint.priority);
  document.getElementById("detailsModalStatus").innerHTML = createStatusBadge(complaint.status);
  document.getElementById("detailsModalDescription").textContent = complaint.description;
  document.getElementById("detailsModalResponse").textContent =
    complaint.adminResponse ? complaint.adminResponse : "No administrator response posted yet.";

  document.getElementById("detailsTrackShortcutBtn").setAttribute("data-id", complaint.id);
  document.getElementById("detailsModal").classList.remove("hidden");
}

function closeDetailsModal() {
  document.getElementById("detailsModal").classList.add("hidden");
}

/**
 * Opens the Admin Update Modal to inspect details, change status, and add a response.
 */
function openAdminModal(complaintId) {
  var complaint = findComplaintById(complaintId);
  if (!complaint) return;

  activeAdminComplaintId = complaint.id;

  document.getElementById("adminModalId").textContent = complaint.id;
  document.getElementById("adminModalTitle").textContent = complaint.title;
  document.getElementById("adminModalMeta").textContent =
    complaint.studentName + " (" + complaint.usn + ", " + complaint.department + ") · " +
    complaint.category + " · " + complaint.location;
  document.getElementById("adminModalDescription").textContent = complaint.description;

  document.getElementById("adminModalStatus").value = complaint.status;
  document.getElementById("adminModalResponse").value = complaint.adminResponse || "";

  document.getElementById("adminModal").classList.remove("hidden");
}

function closeAdminModal() {
  activeAdminComplaintId = "";
  document.getElementById("adminModal").classList.add("hidden");
}

/**
 * Saves the updated status and administrator response to localStorage and refreshes all views.
 */
function handleAdminUpdateSubmit(event) {
  event.preventDefault();

  var complaint = findComplaintById(activeAdminComplaintId);
  if (!complaint) return;

  var newStatus = document.getElementById("adminModalStatus").value;
  var newResponse = document.getElementById("adminModalResponse").value.trim();

  complaint.status = newStatus;
  complaint.adminResponse = newResponse;

  saveComplaints(complaintsList);
  closeAdminModal();
  refreshAllViews();

  // If the Track page currently shows this complaint, refresh it immediately
  if (lastTrackedId && lastTrackedId.toUpperCase() === complaint.id.toUpperCase()) {
    trackComplaintById(complaint.id);
  }

  showToast("Updated " + complaint.id + " status to " + newStatus + ".");
}

/**
 * Refreshes every view in the application after data changes.
 */
function refreshAllViews() {
  renderDashboard();
  renderAllComplaints();
  renderAdminPanel();
  renderQuickTrackChips();
}

/**
 * Sets up all event listeners once the DOM is fully loaded.
 */
function initApp() {
  loadComplaints();
  refreshAllViews();

  // Sidebar navigation clicks
  var navButtons = document.querySelectorAll(".nav-btn");
  for (var i = 0; i < navButtons.length; i++) {
    navButtons[i].addEventListener("click", function () {
      var targetPage = this.getAttribute("data-page");
      navigateTo(targetPage);
    });
  }

  // Mobile sidebar controls
  document.getElementById("menuToggleBtn").addEventListener("click", openMobileSidebar);
  document.getElementById("closeSidebarBtn").addEventListener("click", closeMobileSidebar);
  document.getElementById("sidebarOverlay").addEventListener("click", closeMobileSidebar);

  // Quick navigation buttons
  document.getElementById("topbarRegisterBtn").addEventListener("click", function () {
    navigateTo("register");
  });
  document.getElementById("dashRegisterBtn").addEventListener("click", function () {
    navigateTo("register");
  });
  document.getElementById("viewAllFromDashBtn").addEventListener("click", function () {
    navigateTo("complaints");
  });

  // Complaint registration form
  document.getElementById("complaintForm").addEventListener("submit", handleComplaintSubmit);

  // Success banner actions after registering a complaint
  document.getElementById("copyNewIdBtn").addEventListener("click", function () {
    var idToCopy = this.getAttribute("data-id");
    if (navigator.clipboard && idToCopy) {
      navigator.clipboard.writeText(idToCopy);
    }
    showToast("Copied Complaint ID: " + idToCopy);
  });

  document.getElementById("trackNewIdBtn").addEventListener("click", function () {
    var idToTrack = this.getAttribute("data-id");
    document.getElementById("trackInput").value = idToTrack;
    navigateTo("track");
    trackComplaintById(idToTrack);
  });

  // Search and filter listeners on All Complaints page
  document.getElementById("searchInput").addEventListener("input", renderAllComplaints);
  document.getElementById("filterCategory").addEventListener("change", renderAllComplaints);
  document.getElementById("filterStatus").addEventListener("change", renderAllComplaints);

  document.getElementById("resetFiltersBtn").addEventListener("click", function () {
    document.getElementById("searchInput").value = "";
    document.getElementById("filterCategory").value = "All";
    document.getElementById("filterStatus").value = "All";
    renderAllComplaints();
  });

  // Track Complaint form and quick-lookup buttons
  document.getElementById("trackForm").addEventListener("submit", function (event) {
    event.preventDefault();
    var enteredId = document.getElementById("trackInput").value;
    trackComplaintById(enteredId);
  });

  document.getElementById("quickTrackChips").addEventListener("click", function (event) {
    if (event.target.classList.contains("quick-id-btn")) {
      var chosenId = event.target.getAttribute("data-id");
      document.getElementById("trackInput").value = chosenId;
      trackComplaintById(chosenId);
    }
  });

  // Admin status filter
  document.getElementById("adminStatusFilter").addEventListener("change", renderAdminPanel);

  // Event delegation for dynamically rendered table action buttons
  document.getElementById("allComplaintsBody").addEventListener("click", function (event) {
    if (event.target.classList.contains("view-details-btn")) {
      var id = event.target.getAttribute("data-id");
      openDetailsModal(id);
    }
  });

  document.getElementById("adminComplaintsBody").addEventListener("click", function (event) {
    if (event.target.classList.contains("admin-manage-btn")) {
      var id = event.target.getAttribute("data-id");
      openAdminModal(id);
    }
  });

  // Details Modal controls
  document.getElementById("closeDetailsModalBtn").addEventListener("click", closeDetailsModal);
  document.getElementById("closeDetailsFooterBtn").addEventListener("click", closeDetailsModal);
  document.getElementById("detailsTrackShortcutBtn").addEventListener("click", function () {
    var id = this.getAttribute("data-id");
    closeDetailsModal();
    document.getElementById("trackInput").value = id;
    navigateTo("track");
    trackComplaintById(id);
  });

  // Admin Update Modal controls
  document.getElementById("closeAdminModalBtn").addEventListener("click", closeAdminModal);
  document.getElementById("cancelAdminModalBtn").addEventListener("click", closeAdminModal);
  document.getElementById("adminUpdateForm").addEventListener("submit", handleAdminUpdateSubmit);

  // Close modals if user clicks the dark backdrop
  document.getElementById("detailsModal").addEventListener("click", function (event) {
    if (event.target === this) closeDetailsModal();
  });
  document.getElementById("adminModal").addEventListener("click", function (event) {
    if (event.target === this) closeAdminModal();
  });
}

// Start the application once the HTML document is ready
document.addEventListener("DOMContentLoaded", initApp);
