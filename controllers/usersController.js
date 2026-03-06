const bcrypt = require('bcryptjs');
const { query } = require('../config/database');

// Create new user (Admin only)
const createUser = async (req, res) => {
  try {
    const { name, email, password, role, experience_level, performance_score, capacity, is_active, phone } = req.body;

    // Check if user exists
    const userExists = await query('SELECT * FROM users WHERE email = $1', [email]);
    if (userExists.rows.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'User already exists',
      });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    const result = await query(
      `INSERT INTO users (name, email, password, role, experience_level, performance_score, is_active, phone)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, name, email, role, experience_level, performance_score, is_active, phone, created_at`,
      [name, email, hashedPassword, role, experience_level || 0, performance_score || 0, is_active !== undefined ? is_active : true, phone]
    );

    res.status(201).json({
      success: true,
      message: 'User created successfully',
      data: {
        user: result.rows[0],
      },
    });
  } catch (error) {
    console.error('Create user error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create user',
      error: error.message,
    });
  }
};

// Get all users
const getAllUsers = async (req, res) => {
  try {
    const { role, is_active, page = 1, limit = 10 } = req.query;
    const offset = (page - 1) * limit;

    let queryText = `
      SELECT u.id, u.name, u.email, u.phone, u.role, u.experience_level, u.is_active, u.created_at,
             CASE 
                WHEN u.role = 'TELECALLER' THEN 
                  ROUND(
                    CAST(COUNT(la.id) FILTER (WHERE la.status_after = 'HOT') AS DECIMAL) * 100 / 
                    NULLIF(COUNT(la.id) FILTER (WHERE la.is_active = false), 0),
                    2
                  )
                WHEN u.role = 'SALES_ASSOCIATE' THEN
                  ROUND(
                    CAST(COUNT(la.id) FILTER (WHERE la.status_after = 'BOOKED') AS DECIMAL) * 100 / 
                    NULLIF(COUNT(la.id) FILTER (WHERE la.is_active = false), 0),
                    2
                  )
                ELSE u.performance_score
             END as performance_score
      FROM users u
      LEFT JOIN lead_assignments la ON u.id = la.user_id
      WHERE 1=1
    `;
    const params = [];
    let paramIndex = 1;

    if (role) {
      queryText += ` AND u.role = $${paramIndex}`;
      params.push(role);
      paramIndex++;
    }

    if (is_active !== undefined) {
      queryText += ` AND u.is_active = $${paramIndex}`;
      params.push(is_active === 'true');
      paramIndex++;
    }

    queryText += ` GROUP BY u.id`;

    // Get total count
    const countResult = await query(
      `SELECT COUNT(*) FROM users WHERE 1=1 ${role ? ' AND role = $1' : ''} ${is_active !== undefined ? ` AND is_active = $${role ? '2' : '1'}` : ''}`,
      params
    );
    const totalUsers = parseInt(countResult.rows[0].count);

    // Get paginated results
    queryText += ` ORDER BY u.created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    params.push(limit, offset);

    const result = await query(queryText, params);

    res.json({
      success: true,
      data: {
        users: result.rows,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total: totalUsers,
          totalPages: Math.ceil(totalUsers / limit),
        },
      },
    });
  } catch (error) {
    console.error('Get all users error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch users',
      error: error.message,
    });
  }
};

// Get user by ID
const getUserById = async (req, res) => {
  try {
    const { id } = req.params;

    const result = await query(
      `SELECT id, name, email, phone, role, experience_level, performance_score, 
               is_active, created_at
       FROM users WHERE id = $1`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    res.json({
      success: true,
      data: {
        user: result.rows[0],
      },
    });
  } catch (error) {
    console.error('Get user error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch user',
      error: error.message,
    });
  }
};

// Update user
const updateUser = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, role, experience_level, performance_score, capacity, is_active, phone } = req.body;

    const result = await query(
      `UPDATE users 
       SET name = COALESCE($1, name),
           role = COALESCE($2, role),
           experience_level = COALESCE($3, experience_level),
           performance_score = COALESCE($4, performance_score),
           is_active = COALESCE($5, is_active),
           phone = COALESCE($6, phone)
       WHERE id = $7
       RETURNING id, name, email, phone, role, experience_level, performance_score, 
                 is_active`,
      [name, role, experience_level, performance_score, is_active, phone, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    res.json({
      success: true,
      message: 'User updated successfully',
      data: {
        user: result.rows[0],
      },
    });
  } catch (error) {
    console.error('Update user error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update user',
      error: error.message,
    });
  }
};

// Delete user
const deleteUser = async (req, res) => {
  try {
    const { id } = req.params;

    // Prevent deleting yourself
    if (parseInt(id) === req.user.id) {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete your own account',
      });
    }

    const result = await query(
      'DELETE FROM users WHERE id = $1 RETURNING id',
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    res.json({
      success: true,
      message: 'User deleted successfully',
    });
  } catch (error) {
    console.error('Delete user error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete user',
      error: error.message,
    });
  }
};

// Change password
const changePassword = async (req, res) => {
  try {
    const { id } = req.params;
    const { old_password, new_password } = req.body;

    // Only allow users to change their own password unless admin
    if (parseInt(id) !== req.user.id && !['SUPER_ADMIN', 'ADMIN'].includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: 'You can only change your own password',
      });
    }

    // Get current password
    const userResult = await query(
      'SELECT password FROM users WHERE id = $1',
      [id]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    // Verify old password (skip for admin changing other user's password)
    if (parseInt(id) === req.user.id) {
      const isPasswordValid = await bcrypt.compare(old_password, userResult.rows[0].password);
      if (!isPasswordValid) {
        return res.status(400).json({
          success: false,
          message: 'Old password is incorrect',
        });
      }
    }

    // Hash new password
    const hashedPassword = await bcrypt.hash(new_password, 10);

    // Update password
    await query(
      'UPDATE users SET password = $1 WHERE id = $2',
      [hashedPassword, id]
    );

    res.json({
      success: true,
      message: 'Password changed successfully',
    });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to change password',
      error: error.message,
    });
  }
};

// Get telecallers with their workload
const getTelecallersWorkload = async (req, res) => {
  try {
    const result = await query(`
      SELECT 
        u.id,
        u.name,
        u.email,
        u.experience_level,
        u.performance_score,
        COUNT(la.id) FILTER (WHERE la.is_active = true) as current_workload,
        COUNT(DISTINCT la.lead_id) as total_leads_handled,
        COUNT(DISTINCT la.lead_id) FILTER (WHERE la.status_after = 'HOT') as hot_conversions
      FROM users u
      LEFT JOIN lead_assignments la ON u.id = la.user_id
      WHERE u.role = 'TELECALLER' AND u.is_active = true
      GROUP BY u.id, u.name, u.email, u.experience_level, u.performance_score
      ORDER BY u.performance_score DESC
    `);

    res.json({
      success: true,
      data: {
        telecallers: result.rows,
      },
    });
  } catch (error) {
    console.error('Get telecallers workload error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch telecallers workload',
      error: error.message,
    });
  }
};

// Get active sales associates (for dropdowns)
const getActiveSalesAssociates = async (req, res) => {
  try {
    const result = await query(
      "SELECT id, name, email, phone FROM users WHERE role = 'SALES_ASSOCIATE' AND is_active = true ORDER BY name ASC"
    );

    res.json({
      success: true,
      data: {
        users: result.rows,
      },
    });
  } catch (error) {
    console.error('Get sales associates error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch sales associates',
      error: error.message,
    });
  }
};

module.exports = {
  getAllUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
  changePassword,
  getTelecallersWorkload,
  getActiveSalesAssociates,
};
