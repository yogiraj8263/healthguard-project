
require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const crypto = require("crypto");
const path = require("path");
const fs = require("fs");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const multer = require("multer");

const app = express();
const PORT = process.env.PORT || 5000;

// -------------------- BASIC CONFIG --------------------

app.use(
  cors({
    origin: [
      "http://127.0.0.1:5500",
      "http://localhost:5500"
    ],
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"]
  })
);

app.use(express.json({ limit: "1mb" }));

// Frontend files
app.use(express.static(path.join(__dirname, "..")));

const PRIVATE_DIR = path.join(__dirname, "private_uploads");

if (!fs.existsSync(PRIVATE_DIR)) {
  fs.mkdirSync(PRIVATE_DIR, { recursive: true });
}

// -------------------- DATABASE MODELS --------------------

// Complaint model - existing system preserved
const complaintSchema = new mongoose.Schema(
  {
    reference: {
      type: String,
      unique: true,
      required: true
    },
    category: {
      type: String,
      required: true,
      maxlength: 100
    },
    description: {
      type: String,
      required: true,
      maxlength: 3000
    },
    contactPreference: {
      type: String,
      enum: ["phone", "email", "none"],
      default: "none"
    },
    status: {
      type: String,
      enum: ["Pending", "Under Review", "Resolved"],
      default: "Pending"
    },
    history: [
      {
        status: String,
        note: String,
        changedAt: {
          type: Date,
          default: Date.now
        }
      }
    ]
  },
  { timestamps: true }
);

const Complaint = mongoose.model("Complaint", complaintSchema);

// User model
const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true
    },
    password: {
      type: String,
      required: true,
      select: false
    },
    role: {
      type: String,
      enum: ["user", "doctor"],
      default: "user"
    }
  },
  { timestamps: true }
);

const User = mongoose.model("User", userSchema);

// Document model
const documentSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    documentType: {
      type: String,
      enum: [
        "PAN Card",
        "Aadhaar Card",
        "Driving Licence",
        "Voter ID"
      ],
      required: true
    },
    originalName: String,
    fileName: {
      type: String,
      required: true
    },
    filePath: {
      type: String,
      required: true,
      select: false
    },
    mimeType: String,
    fileSize: Number,
    reviewStatus: {
      type: String,
      enum: [
        "Pending",
        "Verified",
        "Rejected",
        "More Information Required"
      ],
      default: "Pending"
    },
    remarks: {
      type: String,
      default: ""
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    },
    reviewedAt: {
      type: Date,
      default: null
    }
  },
  { timestamps: true }
);

const Document = mongoose.model("Document", documentSchema);

// -------------------- AUTHENTICATION --------------------

function createToken(user) {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is missing in .env");
  }

  return jwt.sign(
    {
      id: user._id.toString(),
      role: user.role
    },
    process.env.JWT_SECRET,
    { expiresIn: "1d" }
  );
}

function authenticate(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ")
      ? header.slice(7)
      : "";

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Please login first."
      });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.auth = decoded;
    next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: "Invalid or expired login session."
    });
  }
}

function requireRole(role) {
  return (req, res, next) => {
    if (!req.auth || req.auth.role !== role) {
      return res.status(403).json({
        success: false,
        message: "You are not allowed to access this section."
      });
    }

    next();
  };
}

const userOnly = [authenticate, requireRole("user")];
const doctorOnly = [authenticate, requireRole("doctor")];

// -------------------- FILE UPLOAD --------------------

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, PRIVATE_DIR);
  },

  filename: (req, file, cb) => {
    const extension = path.extname(file.originalname).toLowerCase();
    cb(null, crypto.randomBytes(20).toString("hex") + extension);
  }
});

const allowedMimeTypes = [
  "image/jpeg",
  "image/png",
  "application/pdf"
];

const allowedExtensions = [".jpg", ".jpeg", ".png", ".pdf"];

const upload = multer({
  storage,

  limits: {
    fileSize: 5 * 1024 * 1024
  },

  fileFilter: (req, file, cb) => {
    const extension = path.extname(file.originalname).toLowerCase();

    if (
      !allowedMimeTypes.includes(file.mimetype) ||
      !allowedExtensions.includes(extension)
    ) {
      return cb(
        new Error("Only JPG, PNG and PDF files are allowed.")
      );
    }

    cb(null, true);
  }
});

// -------------------- HEALTH CHECK --------------------

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "HealthGuard API is running"
  });
});

// -------------------- PATIENT REGISTER --------------------

app.post("/api/user/register", async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string" ||
      !name.trim() ||
      !email.trim() ||
      password.length < 8
    ) {
      return res.status(400).json({
        success: false,
        message: "Enter your name, valid email and password of at least 8 characters."
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const existing = await User.findOne({
      email: normalizedEmail
    });

    if (existing) {
      return res.status(409).json({
        success: false,
        message: "This email is already registered."
      });
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role: "user"
    });

    const token = createToken(user);

    res.status(201).json({
      success: true,
      message: "Patient account created successfully.",
      token,
      userToken: token,
      userName: user.name,
      user: {
        id: user._id,
        name: user.name,
        email: user.email
      }
    });
  } catch (error) {
    console.error("User registration error:", error.message);

    res.status(500).json({
      success: false,
      message: "Unable to create patient account."
    });
  }
});

// -------------------- PATIENT LOGIN --------------------

app.post("/api/user/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (
      typeof email !== "string" ||
      typeof password !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required."
      });
    }

    const user = await User.findOne({
      email: email.trim().toLowerCase(),
      role: "user"
    }).select("+password");

    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({
        success: false,
        message: "Incorrect email or password."
      });
    }

    const token = createToken(user);

    res.json({
      success: true,
      message: "Patient login successful.",
      token,
      userToken: token,
      userName: user.name,
      user: {
        id: user._id,
        name: user.name,
        email: user.email
      }
    });
  } catch (error) {
    console.error("User login error:", error.message);

    res.status(500).json({
      success: false,
      message: "Unable to login."
    });
  }
});

// -------------------- DOCTOR LOGIN --------------------

app.post("/api/doctor/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (
      typeof email !== "string" ||
      typeof password !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required."
      });
    }

    const doctor = await User.findOne({
      email: email.trim().toLowerCase(),
      role: "doctor"
    }).select("+password");

    if (
      !doctor ||
      !(await bcrypt.compare(password, doctor.password))
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid doctor email or password."
      });
    }

    const token = createToken(doctor);

    res.json({
      success: true,
      message: "Doctor login successful.",
      token,
      doctorToken: token,
      doctorName: doctor.name,
      doctor: {
        id: doctor._id,
        name: doctor.name,
        email: doctor.email
      }
    });
  } catch (error) {
    console.error("Doctor login error:", error.message);

    res.status(500).json({
      success: false,
      message: "Unable to login."
    });
  }
});

// -------------------- PATIENT UPLOAD DOCUMENT --------------------

// Form field names:
// document = selected file
// documentType = PAN Card / Aadhaar Card / Driving Licence / Voter ID

app.post(
  "/api/user/documents",
  ...userOnly,
  (req, res, next) => {
    upload.single("document")(req, res, (error) => {
      if (error) {
        return res.status(400).json({
          success: false,
          message: error.message
        });
      }
      next();
    });
  },
  async (req, res) => {
    try {
      const allowedTypes = [
        "PAN Card",
        "Aadhaar Card",
        "Driving Licence",
        "Voter ID"
      ];

      const documentType = req.body.documentType;

      if (!req.file) {
        return res.status(400).json({
          success: false,
          message: "Please select a document file."
        });
      }

      if (!allowedTypes.includes(documentType)) {
        fs.unlinkSync(req.file.path);

        return res.status(400).json({
          success: false,
          message: "Select a valid document type."
        });
      }

      const document = await Document.create({
        owner: req.auth.id,
        documentType,
        originalName: path.basename(req.file.originalname),
        fileName: req.file.filename,
        filePath: req.file.path,
        mimeType: req.file.mimetype,
        fileSize: req.file.size,
        reviewStatus: "Pending"
      });

      res.status(201).json({
        success: true,
        message: "Document uploaded. Waiting for doctor review.",
        document: {
          id: document._id,
          documentType: document.documentType,
          reviewStatus: document.reviewStatus,
          createdAt: document.createdAt
        }
      });
    } catch (error) {
      if (req.file && fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }

      console.error("Document upload error:", error.message);

      res.status(500).json({
        success: false,
        message: "Unable to upload document."
      });
    }
  }
);

// -------------------- PATIENT DOCUMENT LIST --------------------

app.get("/api/user/documents", ...userOnly, async (req, res) => {
  try {
    const documents = await Document.find({
      owner: req.auth.id
    })
      .select("-filePath -fileName")
      .sort({ createdAt: -1 })
      .lean();

    res.json({
      success: true,
      documents
    });
  } catch (error) {
    console.error("Patient documents error:", error.message);

    res.status(500).json({
      success: false,
      message: "Unable to load your documents."
    });
  }
});

// -------------------- DOCTOR DOCUMENT LIST --------------------

app.get("/api/doctor/documents", ...doctorOnly, async (req, res) => {
  try {
    const documents = await Document.find()
      .select("-filePath -fileName")
      .populate("owner", "name email")
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    const formatted = documents.map((doc) => ({
      ...doc,
      type: doc.documentType,
      patientName: doc.owner?.name || "Patient",
      patientEmail: doc.owner?.email || "",
      reviewStatus: doc.reviewStatus
    }));

    res.json({
      success: true,
      documents: formatted
    });
  } catch (error) {
    console.error("Doctor documents error:", error.message);

    res.status(500).json({
      success: false,
      message: "Unable to load patient documents."
    });
  }
});

// -------------------- PRIVATE DOCUMENT VIEW --------------------

async function sendPrivateDocument(req, res) {
  try {
    const query = { _id: req.params.id };

    // Patients may view only their own document.
    if (req.auth.role === "user") {
      query.owner = req.auth.id;
    }

    const document = await Document.findOne(query).select("+filePath");

    if (!document) {
      return res.status(404).json({
        success: false,
        message: "Document not found."
      });
    }

    const safePath = path.resolve(document.filePath);
    const privateRoot = path.resolve(PRIVATE_DIR) + path.sep;

    if (!safePath.startsWith(privateRoot) || !fs.existsSync(safePath)) {
      return res.status(404).json({
        success: false,
        message: "Document file is unavailable."
      });
    }

    res.setHeader("Content-Type", document.mimeType || "application/octet-stream");
    res.setHeader("Content-Disposition", "inline");

    res.sendFile(safePath);
  } catch (error) {
    console.error("Private document view error:", error.message);

    res.status(500).json({
      success: false,
      message: "Unable to open document."
    });
  }
}

app.get(
  "/api/doctor/documents/:id/file",
  ...doctorOnly,
  sendPrivateDocument
);

app.get(
  "/api/user/documents/:id/file",
  ...userOnly,
  sendPrivateDocument
);

// -------------------- DOCTOR APPROVE / REJECT --------------------

app.patch(
  "/api/doctor/documents/:id/review",
  ...doctorOnly,
  async (req, res) => {
    try {
      const { status, remarks } = req.body;

      const allowedStatuses = [
        "Verified",
        "Rejected",
        "More Information Required"
      ];

      if (!allowedStatuses.includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Invalid review status."
        });
      }

      if (
        remarks !== undefined &&
        (typeof remarks !== "string" || remarks.length > 1000)
      ) {
        return res.status(400).json({
          success: false,
          message: "Remarks must be 1000 characters or fewer."
        });
      }

      const document = await Document.findById(req.params.id);

      if (!document) {
        return res.status(404).json({
          success: false,
          message: "Document not found."
        });
      }

      document.reviewStatus = status;
      document.remarks = (remarks || "").trim();
      document.reviewedBy = req.auth.id;
      document.reviewedAt = new Date();

      await document.save();

      res.json({
        success: true,
        message: "Document review updated successfully.",
        document: {
          id: document._id,
          documentType: document.documentType,
          reviewStatus: document.reviewStatus,
          remarks: document.remarks,
          reviewedAt: document.reviewedAt
        }
      });
    } catch (error) {
      console.error("Document review error:", error.message);

      res.status(500).json({
        success: false,
        message: "Unable to update document review."
      });
    }
  }
);

// -------------------- EXISTING COMPLAINT APIs --------------------

// Submit complaint
app.post("/api/complaints", async (req, res) => {
  try {
    const { category, description, contactPreference } = req.body;

    if (
      typeof category !== "string" ||
      typeof description !== "string" ||
      !category.trim() ||
      !description.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Category and description are required."
      });
    }

    if (category.length > 100 || description.length > 3000) {
      return res.status(400).json({
        success: false,
        message: "Input is too long."
      });
    }

    const allowedContacts = ["phone", "email", "none"];
    const contact = contactPreference || "none";

    if (!allowedContacts.includes(contact)) {
      return res.status(400).json({
        success: false,
        message: "Invalid contact preference."
      });
    }

    const reference =
      "HG-" + crypto.randomBytes(5).toString("hex").toUpperCase();

    const complaint = await Complaint.create({
      reference,
      category: category.trim(),
      description: description.trim(),
      contactPreference: contact,
      status: "Pending",
      history: [
        {
          status: "Pending",
          note: "Complaint received by the system."
        }
      ]
    });

    res.status(201).json({
      success: true,
      message: "Complaint saved successfully.",
      complaint: {
        reference: complaint.reference,
        category: complaint.category,
        description: complaint.description,
        status: complaint.status,
        history: complaint.history,
        createdAt: complaint.createdAt
      }
    });
  } catch (error) {
    console.error("Complaint save error:", error.message);

    res.status(500).json({
      success: false,
      message: "Unable to save complaint. Please try again."
    });
  }
});

// List complaints
app.get("/api/complaints", async (req, res) => {
  try {
    const complaints = await Complaint.find()
      .select("reference category description status history createdAt updatedAt")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    res.json({
      success: true,
      complaints
    });
  } catch (error) {
    console.error("GET /api/complaints error:", error.message);

    res.status(500).json({
      success: false,
      message: "Unable to load complaints."
    });
  }
});

// Fetch one complaint
app.get("/api/complaints/:reference", async (req, res) => {
  try {
    const reference = req.params.reference.toUpperCase();

    const complaint = await Complaint.findOne({ reference })
      .select("reference category description status history createdAt updatedAt")
      .lean();

    if (!complaint) {
      return res.status(404).json({
        success: false,
        message: "Case not found."
      });
    }

    res.json({
      success: true,
      complaint
    });
  } catch (error) {
    console.error("Fetch complaint error:", error.message);

    res.status(500).json({
      success: false,
      message: "Unable to load case."
    });
  }
});

// -------------------- ERROR HANDLER --------------------

app.use((error, req, res, next) => {
  console.error("Server error:", error.message);

  res.status(500).json({
    success: false,
    message: "Internal server error."
  });
});

// -------------------- CREATE FIRST DOCTOR ACCOUNT --------------------

// Add these values in backend/.env.
// This creates or updates the configured doctor account at startup.
// Never use a real patient's data for a college demo.

async function setupDoctorAccount() {
  const { DOCTOR_NAME, DOCTOR_EMAIL, DOCTOR_PASSWORD } = process.env;

  if (!DOCTOR_NAME || !DOCTOR_EMAIL || !DOCTOR_PASSWORD) {
    console.log("Doctor seed skipped. Add DOCTOR_NAME, DOCTOR_EMAIL and DOCTOR_PASSWORD to .env");
    return;
  }

  if (DOCTOR_PASSWORD.length < 8) {
    throw new Error("DOCTOR_PASSWORD must be at least 8 characters.");
  }

  const email = DOCTOR_EMAIL.trim().toLowerCase();
  const hashedPassword = await bcrypt.hash(DOCTOR_PASSWORD, 12);

  await User.findOneAndUpdate(
    { email, role: "doctor" },
    {
      $set: {
        name: DOCTOR_NAME.trim(),
        email,
        password: hashedPassword,
        role: "doctor"
      }
    },
    { upsert: true, new: true, runValidators: true }
  );

  console.log("Doctor demo account is ready.");
}

// -------------------- START SERVER --------------------

async function startServer() {
  if (!process.env.MONGODB_URI) {
    console.error("Missing MONGODB_URI in .env");
    process.exit(1);
  }

  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    console.error("JWT_SECRET must be set to a random secret of at least 32 characters.");
    process.exit(1);
  }

  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log("Connected to MongoDB");

    await setupDoctorAccount();

    app.listen(PORT, () => {
      console.log(`HealthGuard API: http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("Server startup failed:", error.message);
    process.exit(1);
  }
}

startServer();
