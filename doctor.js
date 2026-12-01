
document.addEventListener("DOMContentLoaded", () => {
  // ==========================================
  // HEALTHGUARD - DOCTOR DASHBOARD
  // ==========================================

  const API_BASE_URL = "http://localhost:5000";

  const token = sessionStorage.getItem("doctorToken");
  const doctorData = JSON.parse(
    sessionStorage.getItem("doctor") || "null"
  );

  const doctorName =
    sessionStorage.getItem("doctorName") ||
    doctorData?.name ||
    "Doctor";

  // Login check
  if (!token) {
    window.location.href = "index.html";
    return;
  }

  // ==========================================
  // ELEMENT SELECTOR
  // ==========================================

  const $ = (id) => document.getElementById(id);

  const elements = {
    doctorName: $("doctorName"),
    welcomeName: $("welcomeName"),

    totalDocuments: $("totalDocuments"),
    pendingDocuments: $("pendingDocuments"),
    verifiedDocuments: $("verifiedDocuments"),
    rejectedDocuments: $("rejectedDocuments"),

    refreshButton: $("refreshButton"),
    logoutButton: $("logoutButton"),

    dashboardMessage: $("dashboardMessage"),
    documentTableBody: $("documentTableBody"),

    complaintsTableBody: $("complaintsTableBody"),
    complaintTableBody: $("complaintTableBody"),

    recentDocumentsBody: $("recentDocumentsBody"),

    reviewModal: $("reviewModal"),
    closeModal: $("closeModal"),
    documentInfo: $("documentInfo"),
    documentPreview: $("documentPreview"),
    previewFallback: $("previewFallback"),
    doctorRemarks: $("doctorRemarks"),
    reviewMessage: $("reviewMessage"),

    complaintModal: $("complaintModal"),
    complaintDetails: $("complaintDetails")
  };

  let documents = [];
  let complaints = [];
  let selectedDocument = null;
  let currentPreviewUrl = null;

  // ==========================================
  // COMMON FUNCTIONS
  // ==========================================

  function showMessage(element, message, type = "info") {
    if (!element) return;

    element.textContent = message;
    element.className = `message ${type}`;
    element.style.display = "block";
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function formatDate(date) {
    if (!date) return "N/A";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) return "N/A";

    return parsedDate.toLocaleDateString("en-IN", {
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

    if (value === "rejected") {
      return "rejected";
    }

    if (value === "pending" || value === "under review") {
      return "pending";
    }

    return "neutral";
  }

  // ==========================================
  // API REQUEST FUNCTION
  // ==========================================

  async function apiRequest(endpoint, options = {}) {
    const headers = {
      ...(options.headers || {}),
      Authorization: `Bearer ${token}`
    };

    if (
      options.body &&
      !(options.body instanceof FormData) &&
      !headers["Content-Type"]
    ) {
      headers["Content-Type"] = "application/json";
    }

    const response = await fetch(
      `${API_BASE_URL}${endpoint}`,
      {
        ...options,
        headers
      }
    );

    const contentType = response.headers.get("content-type") || "";

    let result;

    if (contentType.includes("application/json")) {
      result = await response.json();
    } else {
      result = await response.text();
    }

    if (response.status === 401 || response.status === 403) {
      sessionStorage.removeItem("doctorToken");
      sessionStorage.removeItem("doctor");
      sessionStorage.removeItem("doctorName");

      alert("Your session has expired. Please login again.");
      window.location.href = "index.html";

      throw new Error("Session expired");
    }

    if (!response.ok) {
      throw new Error(
        result?.message ||
        result?.error ||
        `Request failed (${response.status})`
      );
    }

    return result;
  }

  // ==========================================
  // DOCTOR INFORMATION
  // ==========================================

  if (elements.doctorName) {
    elements.doctorName.textContent = doctorName;
  }

  if (elements.welcomeName) {
    elements.welcomeName.textContent = doctorName;
  }

  // ==========================================
  // LOAD DOCUMENTS
  // ==========================================

  async function loadDocuments() {
    try {
      if (elements.dashboardMessage) {
        showMessage(
          elements.dashboardMessage,
          "Loading patient documents...",
          "info"
        );
      }

      const result = await apiRequest("/api/doctor/documents");

      documents = Array.isArray(result)
        ? result
        : result.documents || result.data || [];

      updateStatistics();
      renderDocuments();
      renderRecentDocuments();
      updateAnalytics();

      if (elements.dashboardMessage) {
        elements.dashboardMessage.style.display = "none";
      }

    } catch (error) {
      console.error("Document loading error:", error);

      if (elements.dashboardMessage) {
        showMessage(
          elements.dashboardMessage,
          error.message || "Unable to load documents.",
          "error"
        );
      }
    }
  }

  // ==========================================
  // DASHBOARD STATISTICS
  // ==========================================

  function updateStatistics() {
    const total = documents.length;

    const pending = documents.filter(
      doc => doc.reviewStatus === "Pending"
    ).length;

    const verified = documents.filter(
      doc => doc.reviewStatus === "Verified"
    ).length;

    const rejected = documents.filter(
      doc => doc.reviewStatus === "Rejected"
    ).length;

    if (elements.totalDocuments) {
      elements.totalDocuments.textContent = total;
    }

    if (elements.pendingDocuments) {
      elements.pendingDocuments.textContent = pending;
    }

    if (elements.verifiedDocuments) {
      elements.verifiedDocuments.textContent = verified;
    }

    if (elements.rejectedDocuments) {
      elements.rejectedDocuments.textContent = rejected;
    }
  }

  // ==========================================
  // DOCUMENT TABLE
  // ==========================================

  function renderDocuments() {
    const tbody = elements.documentTableBody;

    if (!tbody) return;

    if (!documents.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6">No patient documents found.</td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = documents.map(doc => {
      const id = escapeHTML(doc._id || doc.id);
      const patient = escapeHTML(
        doc.patientName ||
        doc.owner?.name ||
        "Patient"
      );

      const email = escapeHTML(
        doc.patientEmail ||
        doc.owner?.email ||
        ""
      );

      const type = escapeHTML(
        doc.documentType || doc.type || "Document"
      );

      const status = escapeHTML(
        doc.reviewStatus || "Pending"
      );

      return `
        <tr>
          <td>
            <strong>${patient}</strong>
            <small>${email}</small>
          </td>

          <td>${type}</td>

          <td>
            <span class="status ${statusClass(status)}">
              ${status}
            </span>
          </td>

          <td>${formatDate(doc.createdAt)}</td>

          <td>
            <button
              type="button"
              class="view-document-btn"
              data-action="view-document"
              data-id="${id}">
              View
            </button>
          </td>
        </tr>
      `;
    }).join("");
  }

  // ==========================================
  // RECENT DOCUMENTS
  // ==========================================

  function renderRecentDocuments() {
    const tbody = elements.recentDocumentsBody;

    if (!tbody) return;

    const recent = [...documents]
      .sort(
        (a, b) =>
          new Date(b.createdAt || 0) -
          new Date(a.createdAt || 0)
      )
      .slice(0, 5);

    if (!recent.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="5">No recent documents.</td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = recent.map(doc => `
      <tr>
        <td>${escapeHTML(doc.patientName || doc.owner?.name || "Patient")}</td>
        <td>${escapeHTML(doc.documentType || doc.type || "Document")}</td>
        <td>
          <span class="status ${statusClass(doc.reviewStatus)}">
            ${escapeHTML(doc.reviewStatus || "Pending")}
          </span>
        </td>
        <td>${formatDate(doc.createdAt)}</td>
      </tr>
    `).join("");
  }

  // ==========================================
  // PRIVATE DOCUMENT PREVIEW
  // ==========================================

  async function openDocument(id) {
    try {
      selectedDocument = documents.find(
        doc => String(doc._id || doc.id) === String(id)
      );

      if (!selectedDocument) {
        throw new Error("Document not found.");
      }

      if (elements.reviewModal) {
        elements.reviewModal.style.display = "flex";
      }

      if (elements.documentInfo) {
        elements.documentInfo.innerHTML = `
          <p><strong>Patient:</strong>
          ${escapeHTML(
            selectedDocument.patientName ||
            selectedDocument.owner?.name ||
            "Patient"
          )}</p>

          <p><strong>Email:</strong>
          ${escapeHTML(
            selectedDocument.patientEmail ||
            selectedDocument.owner?.email ||
            "N/A"
          )}</p>

          <p><strong>Document:</strong>
          ${escapeHTML(
            selectedDocument.documentType ||
            selectedDocument.type ||
            "Document"
          )}</p>

          <p><strong>Status:</strong>
          ${escapeHTML(selectedDocument.reviewStatus || "Pending")}</p>

          <p><strong>Uploaded:</strong>
          ${formatDate(selectedDocument.createdAt)}</p>
        `;
      }

      if (elements.doctorRemarks) {
        elements.doctorRemarks.value =
          selectedDocument.remarks || "";
      }

      if (elements.reviewMessage) {
        elements.reviewMessage.textContent = "";
      }

      await loadDocumentPreview(id);

    } catch (error) {
      console.error("Preview error:", error);
      alert(error.message || "Unable to open document.");
    }
  }

  async function loadDocumentPreview(id) {
    if (!elements.documentPreview) return;

    if (currentPreviewUrl) {
      URL.revokeObjectURL(currentPreviewUrl);
      currentPreviewUrl = null;
    }

    elements.documentPreview.innerHTML = `
      <p>Loading document preview...</p>
    `;

    if (elements.previewFallback) {
      elements.previewFallback.style.display = "none";
    }

    try {
      const response = await fetch(
        `${API_BASE_URL}/api/doctor/documents/${encodeURIComponent(id)}/file`,
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      if (!response.ok) {
        throw new Error("Document preview is unavailable.");
      }

      const blob = await response.blob();
      currentPreviewUrl = URL.createObjectURL(blob);

      const mimeType =
        blob.type || selectedDocument?.mimeType || "";

      if (mimeType.startsWith("image/")) {
        elements.documentPreview.innerHTML = `
          <img
            src="${currentPreviewUrl}"
            alt="Patient document"
            style="max-width:100%;max-height:500px;object-fit:contain;">
        `;
      } else if (mimeType === "application/pdf") {
        elements.documentPreview.innerHTML = `
          <iframe
            src="${currentPreviewUrl}"
            title="Patient PDF"
            style="width:100%;height:500px;border:0;">
          </iframe>
        `;
      } else {
        elements.documentPreview.innerHTML = `
          <p>Preview is not supported for this file type.</p>
          <a href="${currentPreviewUrl}" target="_blank" rel="noopener">
            Open document
          </a>
        `;
      }

    } catch (error) {
      console.error(error);

      elements.documentPreview.innerHTML = `
        <p>Unable to display document preview.</p>
      `;

      if (elements.previewFallback) {
        elements.previewFallback.style.display = "block";
      }
    }
  }

  // ==========================================
  // REVIEW DOCUMENT
  // ==========================================

  async function reviewDocument(status) {
    if (!selectedDocument) {
      alert("Please select a document first.");
      return;
    }

    const id = selectedDocument._id || selectedDocument.id;

    const remarks = elements.doctorRemarks
      ? elements.doctorRemarks.value.trim()
      : "";

    try {
      if (elements.reviewMessage) {
        showMessage(
          elements.reviewMessage,
          "Saving document review...",
          "info"
        );
      }

      await apiRequest(
        `/api/doctor/documents/${encodeURIComponent(id)}/review`,
        {
          method: "PATCH",
          body: JSON.stringify({
            status,
            remarks
          })
        }
      );

      if (elements.reviewMessage) {
        showMessage(
          elements.reviewMessage,
          "Document review saved successfully.",
          "success"
        );
      }

      await loadDocuments();

      setTimeout(() => {
        closeReviewModal();
      }, 700);

    } catch (error) {
      console.error("Review error:", error);

      if (elements.reviewMessage) {
        showMessage(
          elements.reviewMessage,
          error.message || "Unable to save review.",
          "error"
        );
      }
    }
  }

  // ==========================================
  // CLOSE REVIEW MODAL
  // ==========================================

  function closeReviewModal() {
    if (elements.reviewModal) {
      elements.reviewModal.style.display = "none";
    }

    if (currentPreviewUrl) {
      URL.revokeObjectURL(currentPreviewUrl);
      currentPreviewUrl = null;
    }

    if (elements.documentPreview) {
      elements.documentPreview.innerHTML = "";
    }

    selectedDocument = null;
  }

  // ==========================================
  // LOAD PATIENT COMPLAINTS
  // ==========================================

  async function loadComplaints() {
    try {
      const result = await apiRequest("/api/complaints");

      complaints = Array.isArray(result)
        ? result
        : result.complaints || result.data || [];

      renderComplaints();

    } catch (error) {
      console.error("Complaint loading error:", error);

      const tbody =
        elements.complaintsTableBody ||
        elements.complaintTableBody;

      if (tbody) {
        tbody.innerHTML = `
          <tr>
            <td colspan="5">
              Unable to load complaints: ${escapeHTML(error.message)}
            </td>
          </tr>
        `;
      }
    }
  }

  function renderComplaints() {
    const tbody =
      elements.complaintsTableBody ||
      elements.complaintTableBody;

    if (!tbody) return;

    if (!complaints.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="5">No complaints found.</td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = complaints.map(complaint => `
      <tr>
        <td>${escapeHTML(complaint.reference || "N/A")}</td>
        <td>${escapeHTML(complaint.category || "General")}</td>
        <td>${escapeHTML(complaint.description || "")}</td>
        <td>
          <span class="status ${statusClass(complaint.status)}">
            ${escapeHTML(complaint.status || "Pending")}
          </span>
        </td>
        <td>${formatDate(complaint.createdAt)}</td>
      </tr>
    `).join("");
  }

  // ==========================================
  // ANALYTICS
  // ==========================================

  function updateAnalytics() {
    const total = documents.length || 1;

    const pending = documents.filter(
      doc => doc.reviewStatus === "Pending"
    ).length;

    const verified = documents.filter(
      doc => doc.reviewStatus === "Verified"
    ).length;

    const rejected = documents.filter(
      doc => doc.reviewStatus === "Rejected"
    ).length;

    const values = {
      pending: Math.round((pending / total) * 100),
      verified: Math.round((verified / total) * 100),
      rejected: Math.round((rejected / total) * 100)
    };

    Object.entries(values).forEach(([key, value]) => {
      const bar = $(`${key}Bar`);
      const label = $(`${key}Percentage`);

      if (bar) {
        bar.style.width = `${value}%`;
      }

      if (label) {
        label.textContent = `${value}%`;
      }
    });
  }

  // ==========================================
  // BUTTON EVENTS
  // ==========================================

  if (elements.refreshButton) {
    elements.refreshButton.addEventListener("click", async () => {
      await loadDocuments();
      await loadComplaints();
    });
  }

  if (elements.logoutButton) {
    elements.logoutButton.addEventListener("click", () => {
      const confirmed = confirm("Are you sure you want to logout?");

      if (!confirmed) return;

      sessionStorage.removeItem("doctorToken");
      sessionStorage.removeItem("doctor");
      sessionStorage.removeItem("doctorName");

      window.location.href = "index.html";
    });
  }

  if (elements.closeModal) {
    elements.closeModal.addEventListener(
      "click",
      closeReviewModal
    );
  }

  // ==========================================
  // DOCUMENT TABLE EVENT DELEGATION
  // ==========================================

  if (elements.documentTableBody) {
    elements.documentTableBody.addEventListener("click", event => {
      const button = event.target.closest(
        '[data-action="view-document"]'
      );

      if (!button) return;

      openDocument(button.dataset.id);
    });
  }

  // Review buttons can use these data attributes:
  // data-review-status="Verified"
  // data-review-status="Rejected"
  // data-review-status="More Information Required"

  document.addEventListener("click", event => {
    const button = event.target.closest("[data-review-status]");

    if (!button) return;

    event.preventDefault();

    const status = button.dataset.reviewStatus;

    const allowedStatuses = [
      "Verified",
      "Rejected",
      "More Information Required"
    ];

    if (!allowedStatuses.includes(status)) return;

    reviewDocument(status);
  });

  // Close modal when clicking outside it
  if (elements.reviewModal) {
    elements.reviewModal.addEventListener("click", event => {
      if (event.target === elements.reviewModal) {
        closeReviewModal();
      }
    });
  }

  // ==========================================
  // SIDEBAR NAVIGATION
  // ==========================================

  document.querySelectorAll("[data-section]").forEach(button => {
    button.addEventListener("click", () => {
      const sectionId = button.dataset.section;

      document.querySelectorAll(".dashboard-section").forEach(section => {
        section.style.display =
          section.id === sectionId ? "block" : "none";
      });

      document.querySelectorAll("[data-section]").forEach(item => {
        item.classList.toggle("active", item === button);
      });
    });
  });

  // ==========================================
  // INITIALIZE DASHBOARD
  // ==========================================

  async function initializeDashboard() {
    await Promise.all([
      loadDocuments(),
      loadComplaints()
    ]);
  }

  initializeDashboard();

});
