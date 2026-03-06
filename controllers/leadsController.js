const { query, transaction } = require('../config/database');

// Create new lead
const createLead = async (req, res) => {
  try {
    const { name, phone, email, source, notes } = req.body;

    // Check if lead already exists
    const duplicate = await query(`SELECT * FROM leads WHERE phone = $1`, [phone]);

    if (duplicate.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'Lead already exists with this phone number',
        data: {
          lead: duplicate.rows[0],
          isExisting: true
        }
      });
    }

    const result = await query(
      `INSERT INTO leads (name, phone, email, source, notes, status, session_count) 
       VALUES ($1, $2, $3, $4, $5, 'NEW', 0) 
       RETURNING *`,
      [name, phone, email, source, notes]
    );

    res.status(201).json({
      success: true,
      message: 'Lead created successfully',
      data: {
        lead: result.rows[0],
      },
    });
  } catch (error) {
    console.error('Create lead error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create lead',
      error: error.message,
    });
  }
};

// Get all leads with filters
const getLeads = async (req, res) => {
  try {
    const { status, source, page = 1, limit = 10, search, startDate, endDate, unassigned } = req.query;
    const offset = (page - 1) * limit;

    const baseSelect = `
      SELECT l.*, 
             (SELECT COUNT(*) FROM lead_assignments WHERE lead_id = l.id) as assignment_count,
             (SELECT COUNT(*) > 0 FROM lead_assignments WHERE lead_id = l.id AND is_active = true) as is_currently_assigned
    `;

    let whereClause = `
      FROM leads l
      WHERE 1=1
    `;
    const params = [];
    let paramIndex = 1;

    if (status) {
      const statusArray = status.split(',').map(s => s.trim().toUpperCase());
      if (statusArray.length > 1) {
        const statusPlaceholders = statusArray.map((_, i) => `$${paramIndex + i}`).join(',');
        whereClause += ` AND TRIM(UPPER(l.status)) IN (${statusPlaceholders})`;
        params.push(...statusArray);
        paramIndex += statusArray.length;
      } else {
        whereClause += ` AND TRIM(UPPER(l.status)) = $${paramIndex}`;
        params.push(statusArray[0]);
        paramIndex++;
      }
    }

    if (source) {
      whereClause += ` AND l.source = $${paramIndex}`;
      params.push(source);
      paramIndex++;
    }

    if (search) {
      whereClause += ` AND (l.name ILIKE $${paramIndex} OR l.phone ILIKE $${paramIndex} OR l.email ILIKE $${paramIndex})`;
      params.push(`%${search}%`);
      paramIndex++;
    }

    if (unassigned === 'true') {
      whereClause += ` AND NOT EXISTS (SELECT 1 FROM lead_assignments la WHERE la.lead_id = l.id AND la.is_active = true)`;
    }

    if (startDate && endDate) {
      whereClause += ` AND DATE(l.created_at) >= $${paramIndex} AND DATE(l.created_at) <= $${paramIndex + 1}`;
      params.push(startDate, endDate);
      paramIndex += 2;
    }

    // Get total count using the derived whereClause
    const countResult = await query(`SELECT COUNT(*) ${whereClause}`, params);
    const totalLeads = parseInt(countResult.rows[0].count);

    // Get paginated results
    const dataQuery = `
      SELECT l.id, l.name, l.phone, l.email, l.source, l.status, l.session_count, l.notes,
             TO_CHAR(l.created_at, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as created_at,
             TO_CHAR(l.updated_at, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as updated_at,
             (SELECT notes FROM call_logs WHERE lead_id = l.id ORDER BY created_at DESC LIMIT 1) as recent_notes,
             (SELECT created_at FROM call_logs WHERE lead_id = l.id ORDER BY created_at DESC LIMIT 1) as last_call_at,
             (SELECT COUNT(*) FROM lead_assignments WHERE lead_id = l.id) as assignment_count,
             (SELECT COUNT(*) > 0 FROM lead_assignments WHERE lead_id = l.id AND is_active = true) as is_currently_assigned
      ${whereClause} 
      ORDER BY l.updated_at DESC 
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
    `;
    params.push(limit, offset);

    const result = await query(dataQuery, params);

    res.json({
      success: true,
      data: {
        leads: result.rows,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total: totalLeads,
          totalPages: Math.ceil(totalLeads / limit),
        },
      },
    });
  } catch (error) {
    console.error('Get leads error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch leads',
      error: error.message,
    });
  }
};

// Get single lead by ID
const getLeadById = async (req, res) => {
  try {
    const { id } = req.params;

    const leadResult = await query(
      'SELECT * FROM leads WHERE id = $1',
      [id]
    );

    if (leadResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Lead not found',
      });
    }

    // Get assignment history
    const assignmentsResult = await query(
      `SELECT la.*, u.name as assigned_to_name, u.role as assigned_to_role,
              admin.name as assigned_by_name
       FROM lead_assignments la
       JOIN users u ON la.user_id = u.id
       LEFT JOIN users admin ON la.assigned_by = admin.id
       WHERE la.lead_id = $1
       ORDER BY la.assigned_at DESC`,
      [id]
    );

    res.json({
      success: true,
      data: {
        lead: leadResult.rows[0],
        assignments: assignmentsResult.rows,
      },
    });
  } catch (error) {
    console.error('Get lead error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch lead',
      error: error.message,
    });
  }
};

// Update lead
const updateLead = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, phone, email, source, notes } = req.body;

    // Check if phone already exists for a DIFFERENT lead
    if (phone) {
      const duplicate = await query(`SELECT * FROM leads WHERE phone = $1 AND id != $2`, [phone, id]);
      if (duplicate.rows.length > 0) {
        return res.status(409).json({
          success: false,
          message: 'Another lead already exists with this phone number',
        });
      }
    }

    const result = await query(
      `UPDATE leads 
       SET name = COALESCE($1, name),
           phone = COALESCE($2, phone),
           email = COALESCE($3, email),
           source = COALESCE($4, source),
           notes = COALESCE($5, notes),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $6
       RETURNING *`,
      [name, phone, email, source, notes, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Lead not found',
      });
    }

    res.json({
      success: true,
      message: 'Lead updated successfully',
      data: {
        lead: result.rows[0],
      },
    });
  } catch (error) {
    console.error('Update lead error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update lead',
      error: error.message,
    });
  }
};

// Update lead status (for telecallers and sales associates)
// const updateLeadStatus = async (req, res) => {
//   try {
//     const { id } = req.params;
//     // Extract booking details from request body (for Sales)
//     // Extract transfer_to for Telecaller -> Sales Associate Handover
//     const { status, notes, booking_date, booking_time, location, transfer_to } = req.body;
//     const userId = req.user.id;
//     const userRole = req.user.role;

//     if (!notes || notes.trim() === '') {
//       return res.status(400).json({
//         success: false,
//         message: 'Notes are mandatory for all updates',
//       });
//     }

//     await transaction(async (client) => {
//       // Get current lead details
//       const leadResult = await client.query(
//         'SELECT * FROM leads WHERE id = $1',
//         [id]
//       );

//       if (leadResult.rows.length === 0) {
//         throw new Error('Lead not found');
//       }

//       const lead = leadResult.rows[0];
//       const oldStatus = lead.status;

//       // Validate status transition based on role
//       if (userRole === 'TELECALLER') {
//         if (!['HOT', 'WARM', 'COLD'].includes(status)) {
//           throw new Error('Telecallers can only set status to HOT, WARM, or COLD');
//         }
//         // Enforce transfer if HOT (optional, but good for workflow)
//         // User said "we are supposed to select the associate", implies it's required? 
//         // Let's make it optional but highly encouraged in UI, or backend enforces if we want strictness.
//         // For now, if passed, we do it.
//       } else if (userRole === 'SALES_ASSOCIATE') {
//         if (status !== 'BOOKED') {
//           throw new Error('Sales Associates can only set status to BOOKED');
//         }
//         if (oldStatus !== 'HOT') {
//           throw new Error('Only HOT leads can be marked as BOOKED');
//         }
//         if (!booking_date || !booking_time) {
//           throw new Error('Booking date and time are required');
//         }
//       }

//       // 1. Insert into call_logs
//       // Fetch user name from req.user
//       const userName = req.user.name;
//       const leadName = lead.name;

//       await client.query(
//         `INSERT INTO call_logs (lead_id, user_id, lead_name, user_name, status_before, status_after, notes)
//          VALUES ($1, $2, $3, $4, $5, $6, $7)`,
//         [id, userId, leadName, userName, oldStatus, status, notes]
//       );

//       // 2. If BOOKED, insert into bookings
//       if (status === 'BOOKED') {
//         await client.query(
//           `INSERT INTO bookings (lead_id, user_id, lead_name, user_name, booking_date, booking_time, location, notes)
//            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
//           [id, userId, leadName, userName, booking_date, booking_time, location, notes]
//         );
//       }

//       // 3. Update lead status and increment session count
//       const newSessionCount = lead.session_count + 1;
//       await client.query(
//         `UPDATE leads 
//          SET status = $1, session_count = $2, notes = COALESCE($3, notes)
//          WHERE id = $4`,
//         [status, newSessionCount, notes, id]
//       );

//       // 4. Update assignment record (Close current one ONLY if final status or transfer)
//       // WARM and COLD statuses should keep the assignment active for the telecaller to follow up.
//       // HOT leads might also be kept if not transferred? Let's close if BOOKED or Transferred.

//       const shouldCloseAssignment = status === 'BOOKED' || status === 'HOT' || !!transfer_to;

//       if (shouldCloseAssignment) {
//         await client.query(
//           `UPDATE lead_assignments 
//            SET is_active = false, 
//                completed_at = CURRENT_TIMESTAMP,
//                status_after = $1,
//                notes = COALESCE($2, notes)
//            WHERE lead_id = $3 AND user_id = $4 AND is_active = true`,
//           [status, notes, id, userId]
//         );
//       } else {
//         // Optionally update the notes on the active assignment?
//         // Let's just leave the assignment active. 
//         // The call_log captures the interaction details.
//       }

//       // 5. Handle Transfer (Create new assignment for Sales Associate if requested)
//       if (status === 'HOT' && transfer_to) {
//         // Verify user exists and get name
//         const targetUserResult = await client.query('SELECT name FROM users WHERE id = $1', [transfer_to]);

//         if (targetUserResult.rows.length > 0) {
//           const targetUserName = targetUserResult.rows[0].name;

//           await client.query(
//             `INSERT INTO lead_assignments (lead_id, user_id, assigned_by, status_before, is_active, lead_name, user_name)
//                  VALUES ($1, $2, $3, $4, true, $5, $6)`,
//             [id, transfer_to, userId, 'HOT', leadName, targetUserName]
//           );
//         }
//       }

//       // 6. Check if lead should be deleted (session_count >= 3 and status is COLD)
//       if (newSessionCount >= 3 && status === 'COLD') {
//         await client.query('DELETE FROM leads WHERE id = $1', [id]);
//         return { deleted: true };
//       }

//       return { deleted: false, newSessionCount };
//     });

//     res.json({
//       success: true,
//       message: transfer_to ? 'Lead updated and transferred successfully' : 'Lead updated successfully',
//     });
//   } catch (error) {
//     console.error('Update lead status error:', error);
//     res.status(500).json({
//       success: false,
//       message: error.message || 'Failed to update lead status',
//     });
//   }
// };
const updateLeadStatus = async (req, res) => {
  try {
    const leadIdStr = req.params.id;
    if (!leadIdStr || leadIdStr === 'undefined') {
      return res.status(400).json({ success: false, message: 'Valid Lead ID is required' });
    }
    const leadId = parseInt(leadIdStr);

    // Align with frontend payload keys
    const { status, notes, callDate, callTime, reminderDate, reminderTime, transfer_to } = req.body;

    await transaction(async (client) => {
      // get current status
      const leadResult = await client.query(
        "SELECT status, session_count, name FROM leads WHERE id = $1::integer",
        [leadId]
      );

      if (leadResult.rows.length === 0) {
        throw new Error('Lead not found');
      }

      const previousStatus = leadResult.rows[0].status;
      const currentSessionCount = leadResult.rows[0].session_count || 0;
      const leadName = leadResult.rows[0].name;

      // 2. Save call log
      await client.query(
        `INSERT INTO call_logs 
           (lead_id, user_id, user_name, status_before, status_after, notes, call_date, call_time, is_completed)
           VALUES (CAST($1 AS INTEGER), CAST($2 AS INTEGER), CAST($3 AS VARCHAR), CAST($4 AS VARCHAR), CAST($5 AS VARCHAR), CAST($6 AS TEXT), CAST($7 AS DATE), CAST($8 AS TIME), true)`,
        [
          leadId,
          parseInt(req.user.id),
          req.user.name,
          previousStatus,
          status,
          notes,
          callDate || null,
          callTime || null
        ]
      );

      // Increment session_count on EVERY call as requested
      const newSessionCount = currentSessionCount + 1;

      // Update main lead
      await client.query(
        "UPDATE leads SET status=CAST($1 AS VARCHAR), session_count=CAST($2 AS INTEGER), notes=COALESCE(CAST($3 AS TEXT), notes), updated_at=CURRENT_TIMESTAMP WHERE id=CAST($4 AS INTEGER)",
        [status, newSessionCount, notes, leadId]
      );

      // 3. Update assignment record
      await client.query(
        `UPDATE lead_assignments 
           SET status_after = CAST($1 AS VARCHAR), 
               notes = COALESCE(CAST($2 AS TEXT), notes), 
               completed_at = CASE WHEN CAST($5 AS VARCHAR) IN ('HOT', 'COLD', 'BOOKED') THEN CURRENT_TIMESTAMP ELSE completed_at END
           WHERE lead_id = CAST($3 AS INTEGER) AND user_id = CAST($4 AS INTEGER) AND is_active = true`,
        [status, notes, leadId, parseInt(req.user.id), status]
      );

      // Deactivate assignment based on status:
      const userRole = (req.user.role || '').toUpperCase();
      let shouldDeactivate = false;

      if (status === "COLD" || status === "BOOKED") {
        shouldDeactivate = true;
      } else if (status === "HOT" && userRole === "TELECALLER") {
        shouldDeactivate = true;
      }

      // Keep active if reminder is scheduled, except for dead leads or transferred leads
      if (req.body.reminderDate && req.body.reminderTime) {
        if (status !== 'COLD' && !(status === 'HOT' && userRole === 'TELECALLER')) {
          shouldDeactivate = false;
        }
      }

      if (shouldDeactivate) {
        await client.query(
          `UPDATE lead_assignments
             SET is_active=false, 
                 completed_at=COALESCE(completed_at, CURRENT_TIMESTAMP),
                 status_after=COALESCE(status_after, CAST($2 AS VARCHAR))
             WHERE lead_id=CAST($1 AS INTEGER) AND is_active = true`,
          [leadId, status]
        );
      }

      // Handle Transfer to Sales Associate 
      // User feedback: Telecallers don't have authority to assign. 
      // HOT leads should wait for Admin or background automation.
      if (status === 'HOT' && transfer_to && userRole !== 'SALES_ASSOCIATE') {
        const saResult = await client.query("SELECT name FROM users WHERE id = CAST($1 AS INTEGER) AND role = 'SALES_ASSOCIATE'", [parseInt(transfer_to)]);
        if (saResult.rows.length > 0) {
          await client.query(
            `INSERT INTO lead_assignments (lead_id, user_id, assigned_by, status_before, lead_name, user_name, is_active) 
               VALUES (CAST($1 AS INTEGER), CAST($2 AS INTEGER), CAST($3 AS INTEGER), CAST($4 AS VARCHAR), CAST($5 AS VARCHAR), CAST($6 AS VARCHAR), true)`,
            [leadId, parseInt(transfer_to), parseInt(req.user.id), 'HOT', leadName, saResult.rows[0].name]
          );
        }
      }

      // 4. Create Reminder Log if requested
      if (req.body.reminderDate && req.body.reminderTime) {
        await client.query(
          `INSERT INTO call_logs 
             (lead_id, user_id, user_name, status_before, status_after, notes, call_date, call_time, is_completed)
             VALUES (CAST($1 AS INTEGER), CAST($2 AS INTEGER), CAST($3 AS VARCHAR), CAST($4 AS VARCHAR), CAST($5 AS VARCHAR), CAST($6 AS TEXT), CAST($7 AS DATE), CAST($8 AS TIME), false)`,
          [
            leadId,
            parseInt(req.user.id),
            req.user.name,
            status, // status_before for the reminder is the current status
            status, // status_after remains the same
            'SCHEDULED FOLLOW-UP: ' + notes,
            reminderDate || null,
            reminderTime || null
          ]
        );
      }
    });

    res.json({ success: true });

  } catch (error) {
    console.error('Update status error:', error);
    res.status(500).json({ success: false, message: error.message || 'Failed to update status' });
  }
};


// Delete lead
const deleteLead = async (req, res) => {
  try {
    const { id } = req.params;

    const result = await query(
      'DELETE FROM leads WHERE id = $1 RETURNING *',
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Lead not found',
      });
    }

    res.json({
      success: true,
      message: 'Lead deleted successfully',
    });
  } catch (error) {
    console.error('Delete lead error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete lead',
      error: error.message,
    });
  }
};

// Get lead statistics
const getLeadStats = async (req, res) => {
  try {
    const statsResult = await query(`
      SELECT 
        COUNT(*) as total_leads,
        COUNT(*) FILTER (WHERE status = 'NEW') as new_leads,
        COUNT(*) FILTER (WHERE status = 'HOT') as hot_leads,
        COUNT(*) FILTER (WHERE status = 'WARM') as warm_leads,
        COUNT(*) FILTER (WHERE status = 'COLD') as cold_leads,
        COUNT(*) FILTER (WHERE status = 'BOOKED') as booked_leads,
        AVG(session_count) as avg_session_count
      FROM leads
    `);

    const sourceResult = await query(`
      SELECT source, COUNT(*) as count
      FROM leads
      WHERE source IS NOT NULL
      GROUP BY source
      ORDER BY count DESC
    `);

    res.json({
      success: true,
      data: {
        stats: statsResult.rows[0],
        sources: sourceResult.rows,
      },
    });
  } catch (error) {
    console.error('Get lead stats error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch lead statistics',
      error: error.message,
    });
  }
};
const getLeadCallHistory = async (req, res) => {
  try {
    const leadId = parseInt(req.params.leadId);
    if (!leadId || isNaN(leadId)) {
      return res.status(400).json({ success: false, message: 'Valid Lead ID is required' });
    }

    // Get lead phone to unify history if multiple records exist
    const leadResult = await query(`SELECT id, phone, name, status FROM leads WHERE id = CAST($1 AS INTEGER)`, [leadId]);
    if (leadResult.rows.length === 0) {
      return res.status(404).json({ success: false, message: "Lead not found" });
    }
    const phone = leadResult.rows[0].phone;

    const logsResult = await query(
      `SELECT cl.*, TO_CHAR(cl.created_at, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as created_at, u.name as user_name 
       FROM call_logs cl
       JOIN leads l ON cl.lead_id = l.id
       LEFT JOIN users u ON cl.user_id = u.id
       WHERE l.phone = CAST($1 AS VARCHAR) 
       ORDER BY cl.created_at DESC`,
      [phone]
    );

    const assignmentsResult = await query(
      `SELECT la.*, TO_CHAR(la.assigned_at, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as assigned_at, 
              u.name as user_name, admin.name as assigned_by_name
       FROM lead_assignments la
       JOIN leads l ON la.lead_id = l.id
       JOIN users u ON la.user_id = u.id
       LEFT JOIN users admin ON la.assigned_by = admin.id
       WHERE l.phone = CAST($1 AS VARCHAR)
       ORDER BY la.assigned_at DESC`,
      [phone]
    );

    res.json({
      success: true,
      lead: leadResult.rows[0],
      history: logsResult.rows,
      assignments: assignmentsResult.rows
    });

  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch history"
    });
  }
};
const createBooking = async (req, res) => {
  try {

    const { leadId, bookingDate, bookingTime, location, notes } = req.body;

    await query(
      `INSERT INTO bookings
       (lead_id, user_id, booking_date, booking_time, location, notes)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        leadId,
        req.user.id,
        bookingDate,
        bookingTime,
        location,
        notes
      ]
    );

    await query(
      `UPDATE leads SET status='BOOKED' WHERE id=$1`,
      [leadId]
    );

    res.json({ success: true });

  } catch (error) {
    res.status(500).json({ success: false });
  }
};
const getTelecallerConvertedLeads = async (req, res) => {
  try {
    const userId = parseInt(req.user.id);

    // Find leads that were assigned to this telecaller but are now HOT/BOOKED and assigned to someone else
    // We look for past assignments for this user where the lead is now HOT or BOOKED
    const queryStr = `
      SELECT * FROM (
        SELECT DISTINCT ON (l.id) 
               l.id, l.id as lead_id, l.name, l.phone, l.status, l.source,
               COALESCE(sa.name, 'Pending Assignment') as assigned_to_name,
               sa.phone as assigned_to_phone,
               la_past.completed_at as transferred_at
        FROM lead_assignments la_past
        JOIN leads l ON la_past.lead_id = l.id
        -- Join to find any Sales Associate assignment for this lead
        LEFT JOIN (
          SELECT DISTINCT ON (lead_id) lead_id, user_id
          FROM lead_assignments la
          JOIN users u ON la.user_id = u.id
          WHERE u.role = 'SALES_ASSOCIATE'
          ORDER BY lead_id, assigned_at DESC
        ) la_latest_sa ON l.id = la_latest_sa.lead_id
        LEFT JOIN users sa ON la_latest_sa.user_id = sa.id
        WHERE la_past.user_id = CAST($1 AS INTEGER)
        AND la_past.status_after IN ('HOT', 'BOOKED')
        ORDER BY l.id, la_past.completed_at DESC
      ) t
      ORDER BY transferred_at DESC NULLS LAST
    `;

    const result = await query(queryStr, [userId]);

    res.json({
      success: true,
      data: result.rows
    });
  } catch (error) {
    console.error('Get converted leads error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch converted leads' });
  }
};

const getUserAssignmentHistory = async (req, res) => {
  try {
    const { id } = req.params; // Fix: was userId
    const queryStr = `
      SELECT la.*, l.name as lead_name, l.phone as lead_phone,
             admin.name as assigned_by_name
      FROM lead_assignments la
      JOIN leads l ON la.lead_id = l.id
      LEFT JOIN users admin ON la.assigned_by = admin.id
      WHERE la.user_id = CAST($1 AS INTEGER)
      ORDER BY la.assigned_at DESC
    `;
    const result = await query(queryStr, [id]);
    res.json({ success: true, data: result.rows });
  } catch (error) {
    console.error('Get user assignment history error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch user history' });
  }
};

const getReminders = async (req, res) => {
  try {
    const userId = req.user.id;

    // Get calls scheduled for today that haven't happened yet (or all for today)
    // We use call_logs as the storage for scheduled calls (based on implementation plan)
    // Assuming status_after contains 'WARM' or similar for follow-ups
    // Get calls scheduled for today that haven't happened yet (or all for today)
    const result = await query(
      `SELECT cl.id as id, cl.lead_id, cl.notes, cl.call_date, cl.call_time, 
              l.name as lead_name, l.phone as lead_phone
       FROM call_logs cl
       JOIN leads l ON cl.lead_id = l.id
       WHERE cl.user_id = CAST($1 AS INTEGER) 
       AND cl.is_completed = false
       AND (cl.call_date + cl.call_time) >= CURRENT_TIMESTAMP
       ORDER BY cl.call_date ASC, cl.call_time ASC`,
      [userId]
    );

    res.json({
      success: true,
      data: result.rows
    });
  } catch (error) {
    console.error('Get reminders error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch reminders' });
  }
};

const completeReminder = async (req, res) => {
  try {
    const { id } = req.params;
    await query(
      "UPDATE call_logs SET is_completed = true WHERE id = CAST($1 AS INTEGER)",
      [id]
    );
    res.json({ success: true, message: 'Reminder marked as completed' });
  } catch (error) {
    console.error('Complete reminder error:', error);
    res.status(500).json({ success: false, message: 'Failed to complete reminder' });
  }
};

module.exports = {
  createLead,
  getLeads,
  getLeadById,
  updateLead,
  updateLeadStatus,
  deleteLead,
  getLeadStats,
  createBooking,
  getLeadCallHistory,
  getTelecallerConvertedLeads,
  getReminders,
  completeReminder,
  getUserAssignmentHistory
};
