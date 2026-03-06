const { query } = require('../config/database');

// Admin Dashboard
const getAdminDashboard = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    let dateFilter = '';
    let params = [];

    if (startDate && endDate) {
      dateFilter = `WHERE DATE(created_at) >= $1 AND DATE(created_at) <= $2`;
      params = [startDate, endDate];
    }

    // Lead distribution by status
    const leadDistribution = await query(`
      SELECT 
        TRIM(UPPER(status)) as status,
        COUNT(*) as count
      FROM leads
      ${dateFilter}
      GROUP BY TRIM(UPPER(status))
      ORDER BY 
        CASE TRIM(UPPER(status))
          WHEN 'NEW' THEN 1
          WHEN 'HOT' THEN 2
          WHEN 'WARM' THEN 3
          WHEN 'COLD' THEN 4
          WHEN 'BOOKED' THEN 5
        END
    `, params);

    // Telecaller performance
    const telecallerPerformance = await query(`
      SELECT 
        u.id,
        u.name,
        u.experience_level,
        u.performance_score,
        u.capacity,
        COUNT(DISTINCT la.id) as total_assignments,
        (SELECT COUNT(DISTINCT lead_id) FROM lead_assignments la2 WHERE la2.user_id = u.id AND la2.is_active = true) as active_assignments,
        COUNT(DISTINCT la.id) FILTER (WHERE TRIM(UPPER(la.status_after)) = 'HOT') as hot_conversions,
        COUNT(DISTINCT la.id) FILTER (WHERE TRIM(UPPER(la.status_after)) = 'BOOKED') as bookings,
        (SELECT COUNT(*) FROM call_logs cl WHERE cl.user_id = u.id ${startDate && endDate ? 'AND DATE(cl.created_at) >= $1 AND DATE(cl.created_at) <= $2' : ''}) as total_calls,
        ROUND(
          CAST(COUNT(DISTINCT la.id) FILTER (WHERE TRIM(UPPER(la.status_after)) = 'HOT') AS DECIMAL) * 100 / 
          NULLIF(COUNT(DISTINCT la.id) FILTER (WHERE la.is_active = false), 0),
          2
        ) as conversion_rate
      FROM users u
      LEFT JOIN lead_assignments la ON u.id = la.user_id ${startDate && endDate ? 'AND DATE(la.assigned_at) >= $1 AND DATE(la.assigned_at) <= $2' : ''}
      WHERE u.role = 'TELECALLER' AND u.is_active = true
      GROUP BY u.id, u.name, u.experience_level, u.performance_score, u.capacity
      ORDER BY u.performance_score DESC
    `, params);

    // Sales associate performance
    const salesPerformance = await query(`
      SELECT 
        u.id,
        u.name,
        COUNT(DISTINCT la.id) as total_assignments,
        COUNT(DISTINCT la.id) FILTER (WHERE TRIM(UPPER(la.status_after)) = 'BOOKED') as bookings,
        ROUND(
          CAST(COUNT(DISTINCT la.id) FILTER (WHERE TRIM(UPPER(la.status_after)) = 'BOOKED') AS DECIMAL) * 100 / 
          NULLIF(COUNT(DISTINCT la.id) FILTER (WHERE la.is_active = false), 0),
          2
        ) as booking_rate
      FROM users u
      LEFT JOIN lead_assignments la ON u.id = la.user_id ${startDate && endDate ? 'AND DATE(la.assigned_at) >= $1 AND DATE(la.assigned_at) <= $2' : ''}
      WHERE u.role = 'SALES_ASSOCIATE' AND u.is_active = true
      GROUP BY u.id, u.name
      ORDER BY bookings DESC
    `, params);

    // Conversion funnel
    const conversionFunnel = await query(`
      SELECT 
        COUNT(*) FILTER (WHERE TRIM(UPPER(status)) = 'NEW' AND NOT EXISTS (SELECT 1 FROM lead_assignments la WHERE la.lead_id = leads.id AND la.is_active = true)) as new_leads,
        COUNT(*) FILTER (WHERE TRIM(UPPER(status)) IN ('HOT', 'WARM', 'COLD')) as contacted_leads,
        COUNT(*) FILTER (WHERE TRIM(UPPER(status)) = 'HOT') as hot_leads,
        COUNT(*) FILTER (WHERE TRIM(UPPER(status)) = 'BOOKED') as booked_leads,
        ROUND(
          CAST(COUNT(*) FILTER (WHERE TRIM(UPPER(status)) = 'BOOKED') AS DECIMAL) * 100 / 
          NULLIF(COUNT(*), 0),
          2
        ) as overall_conversion_rate
      FROM leads
      ${dateFilter}
    `, params);

    // Recent activities
    const recentActivities = await query(`
      SELECT 
        la.id,
        la.assigned_at,
        la.completed_at,
        la.status_before,
        la.status_after,
        l.name as lead_name,
        l.phone as lead_phone,
        u.name as user_name,
        u.role as user_role
      FROM lead_assignments la
      JOIN leads l ON la.lead_id = l.id
      JOIN users u ON la.user_id = u.id
      ORDER BY 
        CASE 
          WHEN la.completed_at IS NOT NULL THEN la.completed_at
          ELSE la.assigned_at
        END DESC
      LIMIT 10
    `);

    // Lead sources
    const leadSources = await query(`
      SELECT 
        source,
        COUNT(*) as count,
        COUNT(*) FILTER (WHERE status = 'BOOKED') as booked_count,
        ROUND(
          CAST(COUNT(*) FILTER (WHERE status = 'BOOKED') AS DECIMAL) * 100 / 
          NULLIF(COUNT(*), 0),
          2
        ) as conversion_rate
      FROM leads
      WHERE source IS NOT NULL
      ${startDate && endDate ? 'AND DATE(created_at) >= $1 AND DATE(created_at) <= $2' : ''}
      GROUP BY source
      ORDER BY count DESC
    `, params);

    // Get all-time lead distribution for stat cards
    const allTimeLeadDistribution = await query(`
      SELECT 
        TRIM(UPPER(status)) as status,
        COUNT(*) as count
      FROM leads
      GROUP BY TRIM(UPPER(status))
    `);

    // Get all-time conversion funnel for stat cards
    const allTimeConversionFunnel = await query(`
      SELECT 
        COUNT(*) FILTER (WHERE TRIM(UPPER(status)) = 'NEW' AND NOT EXISTS (SELECT 1 FROM lead_assignments la WHERE la.lead_id = leads.id AND la.is_active = true)) as new_leads,
        COUNT(*) FILTER (WHERE TRIM(UPPER(status)) = 'HOT') as hot_leads,
        COUNT(*) FILTER (WHERE TRIM(UPPER(status)) = 'BOOKED') as booked_leads
      FROM leads
    `);

    // Get total leads all-time for reference
    const totalLeadsAllTime = await query(`SELECT COUNT(*) as count FROM leads`);
    const totalLeadsFiltered = await query(`SELECT COUNT(*) as count FROM leads ${dateFilter}`, params);

    res.json({
      success: true,
      data: {
        leadDistribution: leadDistribution.rows,
        allTimeLeadDistribution: allTimeLeadDistribution.rows,
        telecallerPerformance: telecallerPerformance.rows,
        salesPerformance: salesPerformance.rows,
        conversionFunnel: conversionFunnel.rows[0],
        allTimeConversionFunnel: allTimeConversionFunnel.rows[0],
        recentActivities: recentActivities.rows,
        leadSources: leadSources.rows,
        totalLeadsAllTime: totalLeadsAllTime.rows[0].count,
        totalLeadsFiltered: totalLeadsFiltered.rows[0].count
      },
    });

  } catch (error) {
    console.error('getAdminDashboard error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch dashboard data',
      error: error.message
    });
  }
};

// Telecaller Dashboard
const getTelecallerDashboard = async (req, res) => {
  try {
    const userId = parseInt(req.user.id);
    const { startDate, endDate } = req.query;

    // ── 1. Active leads (the list shown on the dashboard) ──────────────────
    const activeLeads = await query(`
      SELECT DISTINCT ON (la.lead_id)
        l.id as id,
        l.name as name,
        l.phone as phone,
        l.email as email,
        l.source as source,
        l.status as status,
        l.session_count as session_count,
        l.notes as notes,
        la.id as assignment_id,
        la.assigned_at,
        la.status_before as assignment_status_before,
        la.notes as assignment_notes,
        l.id as lead_id
      FROM lead_assignments la
      JOIN leads l ON la.lead_id = l.id
      WHERE la.user_id = $1::integer AND la.is_active = true
      ORDER BY la.lead_id, la.assigned_at DESC
    `, [userId]);

    // ── 2. Completed / call history ─────────────────────────────────────────
    let dateFilter = '';
    let params = [userId];
    if (startDate && endDate) {
      dateFilter = `AND DATE(la.assigned_at) >= $2 AND DATE(la.assigned_at) <= $3`;
      params.push(startDate, endDate);
    }

    const callHistory = await query(`
      SELECT 
        l.id as id,
        l.id as lead_id,
        la.id as assignment_id,
        la.assigned_at,
        la.completed_at,
        la.status_before,
        la.status_after,
        la.notes,
        l.name as lead_name,
        l.phone as lead_phone,
        l.email as lead_email,
        l.session_count
      FROM lead_assignments la
      JOIN leads l ON la.lead_id = l.id
      WHERE la.user_id = $1::integer AND la.is_active = false ${dateFilter}
      ORDER BY la.completed_at DESC
      LIMIT 20
    `, params);

    // ── 3. Hot conversions (completed assignments where status_after = HOT) ─
    const hotResult = await query(`
      SELECT COUNT(DISTINCT la.lead_id) as hot_conversions
      FROM lead_assignments la
      WHERE la.user_id = $1::integer AND la.is_active = false
        AND TRIM(UPPER(la.status_after)) = 'HOT'
    `, [userId]);

    // ── 4. Total calls ──────────────────────────────────────────────────────
    const callParams = [userId];
    let callDateFilter = '';
    if (startDate && endDate) {
      callDateFilter = 'AND DATE(cl.created_at) >= $2 AND DATE(cl.created_at) <= $3';
      callParams.push(startDate, endDate);
    }
    const totalCallsResult = await query(`
      SELECT COUNT(*) as total_calls FROM call_logs cl
      WHERE cl.user_id = $1::integer ${callDateFilter}
    `, callParams);

    // ── 5. Derive stats from list data ──────────────────────────────────────
    const activeCount = activeLeads.rows.length;
    const hotConversions = parseInt(hotResult.rows[0]?.hot_conversions || 0);
    const totalCalls = parseInt(totalCallsResult.rows[0]?.total_calls || 0);
    const completedCount = callHistory.rows.length; // up to 20 most recent
    const conversionRate = completedCount > 0
      ? Math.round((hotConversions / (hotConversions + completedCount)) * 100)
      : 0;

    // ── 5.1 All-time stats for cards ────────────────────────────────────────
    const allTimeStats = await query(`
      SELECT 
        COUNT(*) as total_assignments,
        COUNT(*) FILTER (WHERE is_active = true) as active_assignments,
        COUNT(*) FILTER (WHERE is_active = false AND TRIM(UPPER(status_after)) = 'HOT') as hot_conversions,
        (SELECT COUNT(*) FROM call_logs WHERE user_id = $1::integer) as total_calls
      FROM lead_assignments WHERE user_id = $1::integer
    `, [userId]);

    const Ats = allTimeStats.rows[0] || {};

    // ── 6. Performance trend (last 30 days) ──────────────────────────────────
    const performanceTrend = await query(`
      SELECT 
        DATE(la.completed_at) as date,
        COUNT(*) as calls_made,
        COUNT(*) FILTER (WHERE TRIM(UPPER(la.status_after)) = 'HOT') as hot_conversions,
        COUNT(*) FILTER (WHERE TRIM(UPPER(la.status_after)) = 'WARM') as warm_leads,
        COUNT(*) FILTER (WHERE TRIM(UPPER(la.status_after)) = 'COLD') as cold_leads
      FROM lead_assignments la
      WHERE la.user_id = $1::integer 
        AND la.completed_at >= CURRENT_DATE - INTERVAL '30 days'
        AND la.is_active = false
      GROUP BY DATE(la.completed_at)
      ORDER BY date DESC
    `, [userId]);

    res.json({
      success: true,
      data: {
        stats: {
          total_assignments: parseInt(Ats.total_assignments || 0),
          active_assignments: activeCount,
          hot_conversions: hotConversions,
          total_calls: totalCalls,
          conversion_rate: conversionRate,
          // All-time totals for cards
          total_assignments_all_time: parseInt(Ats.total_assignments || 0),
          active_assignments_all_time: parseInt(Ats.active_assignments || 0),
          hot_conversions_all_time: parseInt(Ats.hot_conversions || 0),
          total_calls_all_time: parseInt(Ats.total_calls || 0)
        },
        activeLeads: activeLeads.rows,
        callHistory: callHistory.rows,
        performanceTrend: performanceTrend.rows,
      },
    });
  } catch (error) {
    console.error('getTelecallerDashboard error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch dashboard data',
      error: error.message
    });
  }
};

// Sales Associate Dashboard
const getSalesDashboard = async (req, res) => {
  try {
    const userId = parseInt(req.user.id);

    // ── 1. Active Hot Leads (the list shown on dashboard) ──────────────────
    const activeHotLeads = await query(`
      SELECT DISTINCT ON (la.lead_id)
        l.id as id,
        l.name as name,
        l.phone as phone,
        l.email as email,
        l.source as source,
        l.status as status,
        l.session_count as session_count,
        l.notes as notes,
        la.id as assignment_id,
        la.assigned_at,
        la.status_before as assignment_status_before,
        la.notes as assignment_notes,
        l.id as lead_id
      FROM lead_assignments la
      JOIN leads l ON la.lead_id = l.id
      WHERE la.user_id = $1::integer
        AND la.is_active = true 
        AND TRIM(UPPER(l.status)) = 'HOT'
      ORDER BY la.lead_id, la.assigned_at DESC
    `, [userId]);

    // ── 2. Booking history ─────────────────────────────────────────────────
    const bookingHistory = await query(`
      SELECT DISTINCT ON (la.lead_id)
        l.id as id,
        l.id as lead_id,
        la.id as assignment_id,
        la.assigned_at,
        la.completed_at,
        la.notes,
        l.name as lead_name,
        l.phone as lead_phone,
        l.email as lead_email,
        l.source
      FROM lead_assignments la
      JOIN leads l ON la.lead_id = l.id
      WHERE la.user_id = $1::integer 
        AND TRIM(UPPER(la.status_after)) = 'BOOKED'
      ORDER BY la.lead_id, la.completed_at DESC
    `, [userId]);

    // ── 3. Total assignments ───────────────────────────────────────────────
    const totalResult = await query(`
      SELECT COUNT(DISTINCT la.lead_id) as total
      FROM lead_assignments la
      WHERE la.user_id = $1::integer
    `, [userId]);

    // ── 4. Monthly performance ─────────────────────────────────────────────
    const monthlyPerformance = await query(`
      SELECT 
        DATE_TRUNC('month', la.completed_at) as month,
        COUNT(*) as total_leads,
        COUNT(*) FILTER (WHERE TRIM(UPPER(la.status_after)) = 'BOOKED') as bookings
      FROM lead_assignments la
      WHERE la.user_id = $1::integer 
        AND la.completed_at >= CURRENT_DATE - INTERVAL '6 months'
        AND la.is_active = false
      GROUP BY DATE_TRUNC('month', la.completed_at)
      ORDER BY month DESC
    `, [userId]);

    // ── 5.1 All-time stats for cards ────────────────────────────────────────
    const allTimeStats = await query(`
      SELECT 
        COUNT(*) as total_assignments,
        COUNT(*) FILTER (WHERE is_active = true AND TRIM(UPPER(status_before)) = 'HOT') as active_hot_leads,
        COUNT(*) FILTER (WHERE TRIM(UPPER(status_after)) = 'BOOKED') as total_bookings
      FROM lead_assignments WHERE user_id = $1::integer
    `, [userId]);

    const Ats = allTimeStats.rows[0] || {};

    res.json({
      success: true,
      data: {
        stats: {
          total_assignments: parseInt(Ats.total_assignments || 0),
          active_leads: activeHotCount,
          bookings: bookingCount,
          booking_rate: bookingRate,
          // All-time totals for cards
          total_assignments_all_time: parseInt(Ats.total_assignments || 0),
          active_hot_leads_all_time: parseInt(Ats.active_hot_leads || 0),
          bookings_all_time: parseInt(Ats.total_bookings || 0)
        },
        activeHotLeads: activeHotLeads.rows,
        bookingHistory: bookingHistory.rows,
        monthlyPerformance: monthlyPerformance.rows,
      },
    });
  } catch (error) {
    console.error('getSalesDashboard error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch dashboard data',
      error: error.message
    });
  }
};

// Get dashboard based on user role
const getDashboard = async (req, res) => {
  try {
    const userRole = req.user.role;

    switch (userRole) {
      case 'SUPER_ADMIN':
      case 'ADMIN':
        return getAdminDashboard(req, res);
      case 'TELECALLER':
        return getTelecallerDashboard(req, res);
      case 'SALES_ASSOCIATE':
        return getSalesDashboard(req, res);
      default:
        return res.status(403).json({
          success: false,
          message: 'Invalid user role',
        });
    }
  } catch (error) {
    console.error('Get dashboard error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch dashboard data',
      error: error.message,
    });
  }
};

module.exports = {
  getDashboard,
  getAdminDashboard,
  getTelecallerDashboard,
  getSalesDashboard,
};
