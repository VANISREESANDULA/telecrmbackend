const { query, transaction } = require("../config/database");

// Assign lead to telecaller (Admin only)
const assignLead = async (req, res) => {
  try {
    const { lead_id, user_id } = req.body;
    const assignedBy = req.user.id;

    await transaction(async (client) => {
      // Check if lead exists
      const leadResult = await client.query(
        "SELECT * FROM leads WHERE id = $1",
        [lead_id],
      );

      if (leadResult.rows.length === 0) {
        throw new Error("Lead not found");
      }

      const lead = leadResult.rows[0];

      // Check if user exists and is a telecaller or sales associate
      const userResult = await client.query(
        "SELECT * FROM users WHERE id = $1 AND role IN ($2, $3) AND is_active = true",
        [user_id, "TELECALLER", "SALES_ASSOCIATE"],
      );

      if (userResult.rows.length === 0) {
        throw new Error("User not found or not eligible for assignment");
      }

      // Create new assignment
      await client.query(
        `INSERT INTO lead_assignments (lead_id, user_id, assigned_by, status_before, lead_name, user_name) 
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          lead_id,
          user_id,
          assignedBy,
          lead.status,
          lead.name,
          userResult.rows[0].name,
        ],
      );
    });

    res.status(201).json({
      success: true,
      message: "Lead assigned successfully",
    });
  } catch (error) {
    console.error("Assign lead error:", error);
    res.status(400).json({
      success: false,
      message: error.message || "Failed to assign lead",
    });
  }
};

// Auto-assign leads based on telecaller performance and capacity
const autoAssignLeads = async (req, res) => {
  try {
    const { lead_ids } = req.body;

    if (!Array.isArray(lead_ids) || lead_ids.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please provide an array of lead IDs",
      });
    }

    const assignments = [];

    await transaction(async (client) => {
      for (const leadId of lead_ids) {
        // Get lead details
        const leadResult = await client.query(
          "SELECT * FROM leads WHERE id = $1",
          [leadId],
        );

        if (leadResult.rows.length === 0) {
          continue;
        }

        const lead = leadResult.rows[0];

        // Find best telecaller
        const telecallerResult = await client.query(
          `SELECT u.* 
           FROM users u
           WHERE u.role = 'TELECALLER' 
           AND u.is_active = true
           AND u.id NOT IN (
             SELECT user_id FROM lead_assignments WHERE lead_id = $1
           )
           ORDER BY u.performance_score DESC, u.experience_level DESC
           LIMIT 1`,
          [leadId],
        );

        if (telecallerResult.rows.length === 0) {
          continue;
        }

        const telecaller = telecallerResult.rows[0];

        // Create new assignment
        await client.query(
          `INSERT INTO lead_assignments (lead_id, user_id, assigned_by, status_before) 
           VALUES ($1, $2, $3, $4)`,
          [leadId, telecaller.id, req.user.id, lead.status],
        );

        assignments.push({
          lead_id: leadId,
          lead_name: lead.name,
          assigned_to: telecaller.name,
          assigned_to_id: telecaller.id,
        });
      }
    });

    res.json({
      success: true,
      message: `${assignments.length} leads assigned successfully`,
      data: { assignments },
    });
  } catch (error) {
    console.error("Auto-assign leads error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to auto-assign leads",
      error: error.message,
    });
  }
};

// Get assignments for current user
const getMyAssignments = async (req, res) => {
  try {
    const userId = req.user.id;
    const { status, is_active, startDate, endDate } = req.query;

    let whereClause = `WHERE CAST(la.user_id AS TEXT) = $1::TEXT`;
    const params = [userId];
    let paramIndex = 2;

    if (status) {
      const statusArray = status.split(',').map(s => s.trim().toUpperCase());
      if (statusArray.length > 1) {
        const placeholders = statusArray.map((_, i) => `$${paramIndex + i}`).join(',');
        whereClause += ` AND TRIM(UPPER(la.status_after)) IN (${placeholders})`;
        params.push(...statusArray);
        paramIndex += statusArray.length;
      } else {
        whereClause += ` AND TRIM(UPPER(la.status_after)) = $${paramIndex}`;
        params.push(statusArray[0]);
        paramIndex++;
      }
    }

    if (is_active !== undefined) {
      whereClause += ` AND la.is_active = $${paramIndex}`;
      params.push(is_active === 'true');
      paramIndex++;
    }

    if (startDate && endDate) {
      whereClause += ` AND la.assigned_at >= $${paramIndex} AND la.assigned_at <= $${paramIndex + 1}`;
      params.push(startDate, endDate);
      paramIndex += 2;
    }

    const queryText = `
      SELECT la.id as assignment_id, la.assigned_at, la.completed_at, la.is_active, la.status_before, la.status_after, la.notes as assignment_notes, la.user_id, la.assigned_by,
             l.id, l.id as lead_id, l.name, l.name as lead_name, l.phone, l.phone as lead_phone, l.email, l.email as lead_email, l.source, l.source as lead_source, l.status, l.status as lead_status, l.session_count, l.notes as notes,
             (SELECT COUNT(*) FROM lead_assignments WHERE lead_id = l.id) as total_assignment_count
      FROM lead_assignments la
      JOIN leads l ON la.lead_id = l.id
      ${whereClause}
      ORDER BY la.assigned_at DESC
    `;

    const result = await query(queryText, params);

    res.json({
      success: true,
      data: {
        assignments: result.rows,
        leads: result.rows
      },
    });
  } catch (error) {
    console.error("Get my assignments error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch assignments",
      error: error.message,
    });
  }
};

// Get assignments by user ID
const getAssignmentsByUserId = async (req, res) => {
  try {
    const { userId } = req.params;
    const queryText = `
      SELECT la.*, l.name as lead_name, l.phone as lead_phone, l.status as lead_status,
             u.name as assigned_to_name, u.role as assigned_to_role,
             admin.name as assigned_by_name
      FROM lead_assignments la
      JOIN leads l ON la.lead_id = l.id
      JOIN users u ON la.user_id = u.id
      LEFT JOIN users admin ON la.assigned_by = admin.id
      WHERE la.user_id = $1
      ORDER BY la.assigned_at DESC
    `;
    const result = await query(queryText, [userId]);
    res.json({
      success: true,
      data: { assignments: result.rows },
    });
  } catch (error) {
    console.error("Get assignments by user ID error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch assignments",
    });
  }
};

// Get all assignments
const getAllAssignments = async (req, res) => {
  try {
    const { page = 1, limit = 10, startDate, endDate } = req.query;
    const offset = (page - 1) * limit;

    let whereClause = 'WHERE 1=1';
    const params = [];
    let paramIndex = 1;

    if (startDate && endDate) {
      whereClause += ` AND la.assigned_at >= $${paramIndex} AND la.assigned_at <= $${paramIndex + 1}`;
      params.push(startDate, endDate);
      paramIndex += 2;
    }

    const queryText = `
      SELECT la.*, l.name as lead_name, l.phone as lead_phone, l.status as lead_status,
             u.name as assigned_to_name, u.role as assigned_to_role,
             admin.name as assigned_by_name
      FROM lead_assignments la
      JOIN leads l ON la.lead_id = l.id
      JOIN users u ON la.user_id = u.id
      LEFT JOIN users admin ON la.assigned_by = admin.id
      ${whereClause}
      ORDER BY la.assigned_at DESC
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
    `;

    // For counts, we need the same where clause
    const countResult = await query(`
      SELECT COUNT(*) FROM lead_assignments la 
      JOIN leads l ON la.lead_id = l.id
      JOIN users u ON la.user_id = u.id
      ${whereClause}
    `, params);

    const total = parseInt(countResult.rows[0].count);

    const queryParams = [...params, limit, offset];
    const result = await query(queryText, queryParams);

    res.json({
      success: true,
      data: {
        assignments: result.rows,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          totalPages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    console.error("Get all assignments error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch assignments",
    });
  }
};

// Reassign leads
const reassignLeads = async (req, res) => {
  try {
    const reassignedLeads = [];
    await transaction(async (client) => {
      const leadsResult = await client.query(`
        SELECT DISTINCT l.* FROM leads l
        JOIN lead_assignments la ON l.id = la.lead_id
        WHERE TRIM(UPPER(l.status)) IN ('WARM', 'COLD') 
        AND la.is_active = false
        AND l.session_count < 3
        AND NOT EXISTS (
          SELECT 1 FROM lead_assignments 
          WHERE lead_id = l.id AND is_active = true
        )
      `);

      for (const lead of leadsResult.rows) {
        const telecallerResult = await client.query(`
          SELECT u.* FROM users u
          WHERE u.role = 'TELECALLER' AND u.is_active = true
          AND u.id NOT IN (SELECT user_id FROM lead_assignments WHERE lead_id = $1)
          ORDER BY u.performance_score DESC, u.experience_level DESC
          LIMIT 1
        `, [lead.id]);

        if (telecallerResult.rows.length > 0) {
          const telecaller = telecallerResult.rows[0];
          await client.query(`
            INSERT INTO lead_assignments (lead_id, user_id, status_before)
            VALUES ($1, $2, $3)
          `, [lead.id, telecaller.id, lead.status]);

          reassignedLeads.push({
            lead_id: lead.id,
            lead_name: lead.name,
            status: lead.status,
            assigned_to: telecaller.name,
          });
        }
      }
    });

    res.json({
      success: true,
      message: `${reassignedLeads.length} leads reassigned successfully`,
      data: { reassigned: reassignedLeads }
    });
  } catch (error) {
    console.error("Reassign leads error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to reassign leads"
    });
  }
};

module.exports = {
  assignLead,
  autoAssignLeads,
  getMyAssignments,
  getAllAssignments,
  getAssignmentsByUserId,
  reassignLeads,
};
