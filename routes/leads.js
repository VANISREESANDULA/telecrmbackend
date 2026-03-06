const express = require("express");
const router = express.Router();
const { auth } = require("../middleware/auth");
const multer = require('multer');

const { body } = require("express-validator");
const {
  createLead,
  getLeads,
  getLeadById,
  updateLead,
  updateLeadStatus,
  deleteLead,
  getLeadStats,
  getLeadCallHistory,
  createBooking,
  getTelecallerConvertedLeads,
  getReminders,
  completeReminder,
} = require("../controllers/leadsController");
const { importLeads } = require('../controllers/importController');
const { exportLeadHistory } = require('../controllers/exportController');
const { authenticate, authorize } = require("../middleware/auth");
const validate = require("../middleware/validate");

// Configure multer for file uploads
const upload = multer({ storage: multer.memoryStorage() });

// Validation rules
const createLeadValidation = [
  body("name").trim().notEmpty().withMessage("Name is required"),
  body("phone").trim().notEmpty().withMessage("Phone is required"),
  body("email")
    .optional()
    .isEmail()
    .normalizeEmail()
    .withMessage("Valid email is required"),
  body("source").optional().trim(),
  body("notes").optional().trim(),
];

const updateLeadValidation = [
  body("name").optional().trim().notEmpty().withMessage("Name cannot be empty"),
  body("phone")
    .optional()
    .trim()
    .notEmpty()
    .withMessage("Phone cannot be empty"),
  body("email")
    .optional()
    .isEmail()
    .normalizeEmail()
    .withMessage("Valid email is required"),
  body("source").optional().trim(),
  body("notes").optional().trim(),
];

const updateStatusValidation = [
  body("status")
    .isIn(["HOT", "WARM", "COLD", "BOOKED"])
    .withMessage("Invalid status"),
  body("notes").optional().trim(),
];

// Routes
router.post(
  "/",
  authenticate,
  authorize("SUPER_ADMIN", "ADMIN"),
  createLeadValidation,
  validate,
  createLead,
);
router.get("/", authenticate, getLeads);
router.get(
  "/stats",
  authenticate,
  authorize("SUPER_ADMIN", "ADMIN"),
  getLeadStats,
);
router.get("/history/:leadId", authenticate, getLeadCallHistory);
router.get("/export", authenticate, authorize("SUPER_ADMIN", "ADMIN"), require('../controllers/exportController').exportLeads);
router.get("/history/:leadId/export", authenticate, authorize("SUPER_ADMIN", "ADMIN"), exportLeadHistory);
router.get("/converted", authenticate, authorize("TELECALLER"), getTelecallerConvertedLeads);
router.get("/reminders", authenticate, getReminders);
router.patch("/reminders/:id/complete", authenticate, completeReminder);
router.get("/:id", authenticate, getLeadById);
router.post("/booking", authenticate, createBooking);
router.put(
  "/:id",
  authenticate,
  authorize("SUPER_ADMIN", "ADMIN"),
  updateLeadValidation,
  validate,
  updateLead,
);
router.patch(
  "/:id/status",
  authenticate,
  authorize("TELECALLER", "SALES_ASSOCIATE"),
  updateStatusValidation,
  validate,
  updateLeadStatus,
);
router.delete(
  "/:id",
  authenticate,
  authorize("SUPER_ADMIN", "ADMIN"),
  deleteLead,
);

// Import leads from Excel
router.post(
  "/import",
  authenticate,
  authorize("SUPER_ADMIN", "ADMIN", "TELECALLER", "SALES_ASSOCIATE"),
  upload.single('file'),
  importLeads
);

module.exports = router;
