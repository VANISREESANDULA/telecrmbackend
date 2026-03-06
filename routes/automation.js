const express = require('express');
const router = express.Router();
const {
  runAutomation,
  autoDeleteLeads,
  autoReassignLeads,
  autoAssignHotLeads,
} = require('../services/automationService');
const { authenticate, authorize } = require('../middleware/auth');

// Routes - Only admins can trigger automation manually
router.post('/run', authenticate, authorize('SUPER_ADMIN', 'ADMIN'), async (req, res) => {
  try {
    await runAutomation();
    res.json({
      success: true,
      message: 'Automation tasks completed successfully',
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Automation failed',
      error: error.message,
    });
  }
});

router.post('/delete-leads', authenticate, authorize('SUPER_ADMIN', 'ADMIN'), async (req, res) => {
  try {
    const deleted = await autoDeleteLeads();
    res.json({
      success: true,
      message: `${deleted.length} leads deleted successfully`,
      data: { deleted },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to delete leads',
      error: error.message,
    });
  }
});

router.post('/reassign-leads', authenticate, authorize('SUPER_ADMIN', 'ADMIN'), async (req, res) => {
  try {
    const reassigned = await autoReassignLeads();
    res.json({
      success: true,
      message: `${reassigned.length} leads reassigned successfully`,
      data: { reassigned },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to reassign leads',
      error: error.message,
    });
  }
});

router.post('/assign-hot-leads', authenticate, authorize('SUPER_ADMIN', 'ADMIN'), async (req, res) => {
  try {
    const assigned = await autoAssignHotLeads();
    res.json({
      success: true,
      message: `${assigned.length} HOT leads assigned successfully`,
      data: { assigned },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to assign HOT leads',
      error: error.message,
    });
  }
});

module.exports = router;
