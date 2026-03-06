const express = require('express');
const router = express.Router();
const { body } = require('express-validator');
const {
  assignLead,
  autoAssignLeads,
  getMyAssignments,
  getAllAssignments,
  getAssignmentsByUserId,
  reassignLeads,
} = require('../controllers/assignmentController');
const { exportAssignments } = require('../controllers/exportController');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');

// Validation rules
const assignLeadValidation = [
  body('lead_id').isInt().withMessage('Valid lead ID is required'),
  body('user_id').isInt().withMessage('Valid user ID is required'),
];

const autoAssignValidation = [
  body('lead_ids').isArray({ min: 1 }).withMessage('At least one lead ID is required'),
  body('lead_ids.*').isInt().withMessage('All lead IDs must be valid integers'),
];

// Routes
router.post('/assign', authenticate, authorize('SUPER_ADMIN', 'ADMIN'), assignLeadValidation, validate, assignLead);
router.post('/auto-assign', authenticate, authorize('SUPER_ADMIN', 'ADMIN'), autoAssignValidation, validate, autoAssignLeads);
router.post('/reassign', authenticate, authorize('SUPER_ADMIN', 'ADMIN'), reassignLeads);
router.get('/my-assignments', authenticate, getMyAssignments);

router.get('/all', authenticate, authorize('SUPER_ADMIN', 'ADMIN'), getAllAssignments);

// Export assignments to Excel
router.get('/export', authenticate, authorize('TELECALLER', 'SALES_ASSOCIATE'), exportAssignments);

module.exports = router;
