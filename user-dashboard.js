
document.addEventListener("DOMContentLoaded", () => {
  // ==========================================
  // HEALTHGUARD PATIENT DASHBOARD
  // Existing backend compatible frontend
  // ==========================================

  const API_BASE_URL = "http://localhost:5000";
  const $ = (id) => document.getElementById(id);

  const token = sessionStorage.getItem("userToken");
  let user = {};

  try {
    user = JSON.parse(sessionStorage.getItem("user") || "{}");
  } catch {
    user = {};
  }

  // Protect dashboard page
  if (!token) {
    window.location.replace("index.html");
    return;
  }

  const patientName =
    user.name || sessionStorage.getItem("userName") || "Patient";

  const patientEmail = user.email || "Not available";

  // ==========================================
  // COMMON HELPERS
  // ==========================================

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[character]);
  }

  function showToast(message) {
    const toast = $("toast");
    toast.textContent = message;
    toast.classList.add("show");

    window.clearTimeout(showToast.timer);
    showToast.timer = window.setTimeout(() => {
      toast.classList.remove("show");
    }, 3200);
  }

  function showMessage(element, message, success = false) {
    element.textContent = message;
    element.className = success
      ? "form-message success"
      : "form-message";
  }

  function formatDate(dateValue) {
    if (!dateValue) return "—";

    const date = new Date(dateValue);

    if (Number.isNaN(date.getTime())) return "—";

    return date.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric"
    });
  }

  function statusClass(status) {
    const value = String(status || "").toLowerCase();

    if (value === "verified" || value === "resolved") {
      return "verified";
    }

    if (value === "rejected") return "rejected";

    if (value === "under review" || value === "more information required") {
      return "review";
    }

    return "pending";
  }

  async function apiRequest(endpoint, options = {}) {
    const headers = {
      Authorization: `Bearer ${token}`,
      ...(options.headers || {})
    };

    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers
    });

    let data;

    try {
      data = await response.json();
    } catch {
      throw new Error("Server returned an invalid response.");
    }

    if (!response.ok || data.success === false) {
      if (response.status === 401) {
        sessionStorage.removeItem("userToken");
        sessionStorage.removeItem("user");
        sessionStorage.removeItem("userName");
        window.location.replace("index.html");
      }

      throw new Error(data.message || "Request failed.");
    }

    return data;
  }

  // ==========================================
  // USER INFORMATION
  // ==========================================

  function loadProfile() {
    const initial = patientName.trim().charAt(0).toUpperCase() || "P";

    $("topUserName").textContent = patientName;
    $("welcomeName").textContent = patientName;
    $("topAvatar").textContent = initial;

    $("profileAvatar").textContent = initial;
    $("profileName").textContent = patientName;
    $("profileFullName").textContent = patientName;
    $("profileEmail").textContent = patientEmail;
  }

  // ==========================================
  // NAVIGATION
  // ==========================================

  const sectionTitles = {
    overview: "Dashboard Overview",
    documents: "My Documents",
    reports: "Report an Issue",
    tracking: "Case Tracking",
    billchecker: "Healthcare Bill Checker",
    profile: "My Profile",
    help: "Help & Information"
  };

  function openSection(sectionName) {
    const target = $(`section-${sectionName}`);

    if (!target) return;

    document.querySelectorAll(".page-section").forEach((section) => {
      section.classList.remove("active");
    });

    target.classList.add("active");

    document.querySelectorAll(".nav-item").forEach((button) => {
      button.classList.toggle(
        "active",
        button.dataset.section === sectionName
      );
    });

    $("pageTitle").textContent =
      sectionTitles[sectionName] || "Patient Dashboard";

    $("sidebar").classList.remove("open");

    window.scrollTo({ top: 0, behavior: "smooth" });

    if (sectionName === "documents") loadDocuments();
    if (sectionName === "tracking") renderSavedCases();
  }

  document.querySelectorAll(".nav-item").forEach((button) => {
    button.addEventListener("click", () => {
      openSection(button.dataset.section);
    });
  });

  document.querySelectorAll("[data-go]").forEach((button) => {
    button.addEventListener("click", () => {
      openSection(button.dataset.go);
    });
  });

  $("menuButton").addEventListener("click", () => {
    $("sidebar").classList.toggle("open");
  });

  $("helpButton").addEventListener("click", () => {
    openSection("help");
  });

  $("logoutButton").addEventListener("click", () => {
    const confirmed = window.confirm("Are you sure you want to sign out?");

    if (!confirmed) return;

    sessionStorage.removeItem("userToken");
    sessionStorage.removeItem("user");
    sessionStorage.removeItem("userName");

    window.location.replace("index.html");
  });

  // ==========================================
  // DOCUMENT MANAGEMENT
  // ==========================================

  const documentForm = $("documentForm");

  $("documentFile").addEventListener("change", () => {
    const file = $("documentFile").files[0];

    $("selectedFileName").textContent = file
      ? file.name
      : "No file selected";
  });

  async function loadDocuments() {
    $("documentsTable").innerHTML =
      '<tr><td colspan="5" class="table-empty">Loading documents...</td></tr>';

    try {
      const data = await apiRequest("/api/user/documents");
      const documents = Array.isArray(data.documents)
        ? data.documents
        : [];

      renderDocuments(documents);
      updateDocumentStats(documents);
    } catch (error) {
      $("documentsTable").innerHTML =
        `<tr><td colspan="5" class="table-empty">${escapeHTML(error.message)}</td></tr>`;

      $("overviewDocuments").innerHTML =
        `<div class="empty-state">${escapeHTML(error.message)}</div>`;
    }
  }

  function updateDocumentStats(documents) {
    const pending = documents.filter(
      (doc) => doc.reviewStatus === "Pending"
    ).length;

    const verified = documents.filter(
      (doc) => doc.reviewStatus === "Verified"
    ).length;

    $("totalDocuments").textContent = documents.length;
    $("pendingDocuments").textContent = pending;
    $("verifiedDocuments").textContent = verified;
  }

  function renderDocuments(documents) {
    if (!documents.length) {
      $("documentsTable").innerHTML =
        '<tr><td colspan="5" class="table-empty">No documents uploaded yet.</td></tr>';

      $("overviewDocuments").innerHTML =
        '<div class="empty-state">No documents submitted yet.</div>';

      return;
    }

    $("documentsTable").innerHTML = documents.map((doc) => {
      const id = escapeHTML(doc._id || doc.id || "");
      const type = escapeHTML(doc.documentType || "Document");
      const date = formatDate(doc.createdAt);
      const status = doc.reviewStatus || "Pending";
      const remarks = escapeHTML(doc.remarks || "No remarks");

      return `
        <tr>
          <td><strong>${type}</strong><small>${escapeHTML(doc.originalName || "")}</small></td>
          <td>${date}</td>
          <td><span class="status-badge ${statusClass(status)}">${escapeHTML(status)}</span></td>
          <td>${remarks}</td>
          <td>
            <button type="button" class="action-link view-document" data-id="${id}">
              View file
            </button>
          </td>
        </tr>
      `;
    }).join("");

    $("overviewDocuments").innerHTML = documents.slice(0, 4).map((doc) => `
      <div class="mini-document">
        <div>
          <strong>${escapeHTML(doc.documentType || "Document")}</strong>
          <small>${formatDate(doc.createdAt)}</small>
        </div>
        <span class="status-badge ${statusClass(doc.reviewStatus)}">
          ${escapeHTML(doc.reviewStatus || "Pending")}
        </span>
      </div>
    `).join("");
  }

  $("refreshDocuments").addEventListener("click", loadDocuments);

  documentForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const message = $("documentMessage");
    const uploadButton = $("uploadButton");
    const documentType = $("documentType").value;
    const file = $("documentFile").files[0];

    showMessage(message, "");

    if (!documentType || !file) {
      showMessage(message, "Select a document type and file.");
      return;
    }

    const allowedExtensions = [".jpg", ".jpeg", ".png", ".pdf"];
    const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();

    if (!allowedExtensions.includes(extension)) {
      showMessage(message, "Only JPG, PNG and PDF files are allowed.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      showMessage(message, "File size must not exceed 5 MB.");
      return;
    }

    const formData = new FormData();
    formData.append("document", file);
    formData.append("documentType", documentType);

    uploadButton.disabled = true;
    uploadButton.textContent = "Uploading...";

    try {
      const data = await apiRequest("/api/user/documents", {
        method: "POST",
        body: formData
      });

      showMessage(
        message,
        data.message || "Document uploaded successfully.",
        true
      );

      documentForm.reset();
      $("selectedFileName").textContent = "No file selected";

      await loadDocuments();
      showToast("Document uploaded successfully.");
    } catch (error) {
      showMessage(message, error.message);
    } finally {
      uploadButton.disabled = false;
      uploadButton.innerHTML = 'Upload Document <span>→</span>';
    }
  });

  // View private document using authenticated request
  $("documentsTable").addEventListener("click", async (event) => {
    const button = event.target.closest(".view-document");

    if (!button) return;

    const id = button.dataset.id;

    if (!id) return;

    button.disabled = true;
    button.textContent = "Opening...";

    try {
      const response = await fetch(
        `${API_BASE_URL}/api/user/documents/${encodeURIComponent(id)}/file`,
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      if (!response.ok) {
        let errorMessage = "Unable to open document.";

        try {
          const result = await response.json();
          errorMessage = result.message || errorMessage;
        } catch {}

        throw new Error(errorMessage);
      }

      const blob = await response.blob();
      const objectURL = URL.createObjectURL(blob);
      const newWindow = window.open(objectURL, "_blank");

      if (!newWindow) {
        URL.revokeObjectURL(objectURL);
        throw new Error("Allow pop-ups to view your document.");
      }

      // Keep the object URL alive while the new tab uses it.
      window.setTimeout(() => URL.revokeObjectURL(objectURL), 60000);
    } catch (error) {
      showToast(error.message);
    } finally {
      button.disabled = false;
      button.textContent = "View file";
    }
  });

  // ==========================================
  // COMPLAINT / SAFETY REPORT
  // ==========================================

  const CASE_STORAGE_KEY = "healthguardPatientCases";

  function getSavedCases() {
    try {
      const parsed = JSON.parse(
        localStorage.getItem(CASE_STORAGE_KEY) || "[]"
      );

      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveCase(reference, category) {
    const cases = getSavedCases();

    if (!cases.some((item) => item.reference === reference)) {
      cases.unshift({
        reference,
        category,
        savedAt: new Date().toISOString()
      });
    }

    localStorage.setItem(
      CASE_STORAGE_KEY,
      JSON.stringify(cases.slice(0, 50))
    );

    $("totalReports").textContent = getSavedCases().length;
  }

  const descriptionInput = $("reportDescription");

  descriptionInput.addEventListener("input", () => {
    $("descriptionCount").textContent = descriptionInput.value.length;
  });

  $("reportForm").addEventListener("submit", async (event) => {
    event.preventDefault();

    const button = $("reportButton");
    const message = $("reportMessage");

    const category = $("reportCategory").value;
    const description = descriptionInput.value.trim();
    const contactPreference = $("contactPreference").value;

    showMessage(message, "");

    if (!category || !description) {
      showMessage(message, "Select a category and enter the description.");
      return;
    }

    if (description.length > 3000) {
      showMessage(message, "Description must be 3000 characters or fewer.");
      return;
    }

    button.disabled = true;
    button.textContent = "Submitting...";

    try {
      // The existing complaint API is public and does not use the login token.
      const response = await fetch(`${API_BASE_URL}/api/complaints`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          category,
          description,
          contactPreference
        })
      });

      let data;

      try {
        data = await response.json();
      } catch {
        throw new Error("Server returned an invalid response.");
      }

      if (!response.ok || data.success === false) {
        throw new Error(data.message || "Unable to submit report.");
      }

      const reference = data.complaint?.reference;

      if (!reference) {
        throw new Error("Report saved, but no reference number was returned.");
      }

      saveCase(reference, category);

      $("reportForm").reset();
      $("descriptionCount").textContent = "0";

      showMessage(
        message,
        `Report submitted successfully. Reference: ${reference}`,
        true
      );

      $("trackingReference").value = reference;
      renderSavedCases();

      showToast(`Report submitted: ${reference}`);
    } catch (error) {
      showMessage(message, error.message);
    } finally {
      button.disabled = false;
      button.innerHTML = 'Submit Report <span>→</span>';
    }
  });

  // ==========================================
  // CASE TRACKING
  // ==========================================

  async function trackCase(reference) {
    const message = $("trackingMessage");
    const button = $("trackButton");

    showMessage(message, "");
    $("trackingResult").classList.add("hidden");

    const cleanReference = reference.trim().toUpperCase();

    if (!cleanReference) {
      showMessage(message, "Enter a case reference number.");
      return;
    }

    button.disabled = true;
    button.textContent = "Checking...";

    try {
      // This endpoint is public in the current backend.
      const response = await fetch(
        `${API_BASE_URL}/api/complaints/${encodeURIComponent(cleanReference)}`
      );

      let data;

      try {
        data = await response.json();
      } catch {
        throw new Error("Server returned an invalid response.");
      }

      if (!response.ok || data.success === false) {
        throw new Error(data.message || "Case not found.");
      }

      const complaint = data.complaint;

      if (!complaint) {
        throw new Error("Case information was not returned.");
      }

      renderCase(complaint);
      $("trackingResult").classList.remove("hidden");
    } catch (error) {
      showMessage(message, error.message);
    } finally {
      button.disabled = false;
      button.textContent = "Track Case";
    }
  }

  function renderCase(complaint) {
    const status = complaint.status || "Pending";

    $("trackingStatus").textContent = status;
    $("trackingStatus").className =
      `status-badge ${statusClass(status)}`;

    $("caseReference").textContent = complaint.reference || "—";
    $("caseCategory").textContent = complaint.category || "—";
    $("caseDate").textContent = formatDate(complaint.createdAt);
    $("caseDescription").textContent = complaint.description || "—";

    const history = Array.isArray(complaint.history)
      ? complaint.history
      : [];

    $("caseHistory").innerHTML = history.length
      ? history.map((entry) => `
          <div class="history-entry">
            <span class="history-dot"></span>
            <div>
              <strong>${escapeHTML(entry.status || "Status update")}</strong>
              <small>${escapeHTML(entry.note || "")} · ${formatDate(entry.changedAt)}</small>
            </div>
          </div>
        `).join("")
      : '<div class="empty-state">No case history available.</div>';
  }

  $("trackingForm").addEventListener("submit", (event) => {
    event.preventDefault();
    trackCase($("trackingReference").value);
  });

  function renderSavedCases() {
    const cases = getSavedCases();

    $("totalReports").textContent = cases.length;

    if (!cases.length) {
      $("savedCasesList").innerHTML =
        '<div class="empty-state">No saved case references yet.</div>';
      return;
    }

    $("savedCasesList").innerHTML = cases.map((item) => `
      <div class="saved-case">
        <div>
          <strong>${escapeHTML(item.reference)}</strong>
          <small>${escapeHTML(item.category || "Report")} · ${formatDate(item.savedAt)}</small>
        </div>
        <button type="button" class="saved-track-button" data-reference="${escapeHTML(item.reference)}">
          Track case
        </button>
      </div>
    `).join("");
  }

  $("savedCasesList").addEventListener("click", (event) => {
    const button = event.target.closest(".saved-track-button");

    if (!button) return;

    const reference = button.dataset.reference;
    $("trackingReference").value = reference;
    trackCase(reference);
  });

  // ==========================================
  // BILL CHECKER - FRONTEND DEMO ONLY
  // ==========================================

  const billItems = $("billItems");

  function addBillRow() {
    const row = document.createElement("div");
    row.className = "bill-row bill-entry";

    row.innerHTML = `
      <input type="text" class="bill-item-name" placeholder="Enter item or service name">
      <input type="number" class="bill-item-amount" min="0" step="0.01" placeholder="0.00">
      <button type="button" class="remove-bill-item" aria-label="Remove item">×</button>
    `;

    billItems.appendChild(row);
  }

  $("addBillItem").addEventListener("click", addBillRow);

  billItems.addEventListener("click", (event) => {
    const button = event.target.closest(".remove-bill-item");

    if (!button) return;

    const rows = billItems.querySelectorAll(".bill-entry");

    if (rows.length <= 1) {
      rows[0].querySelector(".bill-item-name").value = "";
      rows[0].querySelector(".bill-item-amount").value = "";
    } else {
      button.closest(".bill-entry").remove();
    }

    calculateBillTotal();
  });

  billItems.addEventListener("input", calculateBillTotal);

  function getBillEntries() {
    return [...billItems.querySelectorAll(".bill-entry")].map((row) => ({
      name: row.querySelector(".bill-item-name").value.trim(),
      amount: row.querySelector(".bill-item-amount").value
    }));
  }

  function calculateBillTotal() {
    const entries = getBillEntries();

    const total = entries.reduce((sum, item) => {
      const amount = Number(item.amount);
      return sum + (Number.isFinite(amount) && amount >= 0 ? amount : 0);
    }, 0);

    $("billTotal").textContent = total.toLocaleString("en-IN", {
      style: "currency",
      currency: "INR"
    });
  }

  $("checkBillButton").addEventListener("click", () => {
    const entries = getBillEntries();

    const filledEntries = entries.filter(
      (item) => item.name || item.amount !== ""
    );

    const invalidAmount = filledEntries.some((item) => {
      const amount = Number(item.amount);
      return item.name && (
        item.amount === "" ||
        !Number.isFinite(amount) ||
        amount < 0
      );
    });

    const missingName = filledEntries.some(
      (item) => !item.name && item.amount !== ""
    );

    if (!filledEntries.length) {
      showToast("Enter at least one bill item.");
      return;
    }

    if (invalidAmount || missingName) {
      showToast("Enter a valid item name and non-negative amount for each row.");
      return;
    }

    const validEntries = filledEntries.filter(
      (item) => item.name && item.amount !== ""
    );

    const names = validEntries.map(
      (item) => item.name.toLowerCase().replace(/\s+/g, " ").trim()
    );

    const duplicates = [...new Set(
      names.filter((name, index) => names.indexOf(name) !== index)
    )];

    const total = validEntries.reduce(
      (sum, item) => sum + Number(item.amount),
      0
    );

    let resultHTML = `
      <p><strong>Total of entered items:</strong> ₹${total.toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      })}</p>
      <p><strong>Items checked:</strong> ${validEntries.length}</p>
    `;

    if (duplicates.length) {
      resultHTML += `
        <p class="issue"><strong>Repeated item names found:</strong>
        ${duplicates.map(escapeHTML).join(", ")}</p>
        <p>Please compare these entries with your original bill.</p>
      `;
    } else {
      resultHTML += `
        <p class="clear"><strong>No repeated item names found in the entered list.</strong></p>
      `;
    }

    $("billResultContent").innerHTML = resultHTML;
    $("billResult").classList.remove("hidden");
  });

  // ==========================================
  // INITIAL DASHBOARD LOAD
  // ==========================================

  loadProfile();
  renderSavedCases();
  loadDocuments();
});
