const { query } = require('../config/database');
const XLSX = require('xlsx');
const bcrypt = require('bcryptjs');

// Import leads from Excel file
const importLeads = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: 'No file uploaded'
            });
        }

        const userId = req.user.id;
        const userRole = req.user.role;
        const userName = req.user.name;
        const isTelecaller = userRole === 'TELECALLER' || userRole === 'SALES_ASSOCIATE';

        // Read the uploaded Excel file
        const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];

        // Convert to JSON
        const data = XLSX.utils.sheet_to_json(worksheet);

        if (data.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Excel file is empty'
            });
        }

        let created = 0;
        let updated = 0;
        let failed = 0;
        const errors = [];

        // Process each row
        for (let i = 0; i < data.length; i++) {
            const row = data[i];

            // Skip empty rows
            if (!row || Object.keys(row).length === 0) continue;

            // Normalize keys to handle case sensitivity and common variations
            const normalizedRow = {};
            Object.keys(row).forEach(key => {
                const cleanKey = key.replace(/\(.*\)/g, '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
                if (cleanKey === 'name' || cleanKey === 'fullname' || cleanKey === 'customername' || cleanKey === 'clientname' || cleanKey === 'leadname') normalizedRow.name = row[key];
                else if (cleanKey === 'phone' || cleanKey === 'mobile' || cleanKey === 'contact' || cleanKey === 'phonenumber' || cleanKey === 'mobilenumber' || cleanKey === 'contactnumber') normalizedRow.phone = row[key];
                else if (cleanKey === 'email' || cleanKey === 'emailaddress' || cleanKey === 'mail') normalizedRow.email = row[key];
                else if (cleanKey === 'source' || cleanKey === 'leadsource') normalizedRow.source = row[key];
                else if (cleanKey === 'notes' || cleanKey === 'remarks' || cleanKey === 'comments' || cleanKey === 'description') normalizedRow.notes = row[key];
            });

            // Validate required fields (name and phone)
            if (!normalizedRow.name || !normalizedRow.phone) {
                failed++;
                errors.push({
                    row: i + 2,
                    message: 'Missing required fields: name or phone'
                });
                continue;
            }

            const leadData = normalizedRow;

            try {
                const existingLead = await query(`SELECT id, name FROM leads WHERE phone = $1`, [leadData.phone.toString()]);

                let leadId;
                let leadName;

                if (existingLead.rows.length > 0) {
                    leadId = existingLead.rows[0].id;
                    leadName = existingLead.rows[0].name;
                    await query(
                        `UPDATE leads SET 
                            name = COALESCE($1, name),
                            email = COALESCE($2, email),
                            source = COALESCE($3, source),
                            notes = COALESCE($4, notes),
                            updated_at = CURRENT_TIMESTAMP
                         WHERE id = $5`,
                        [leadData.name, leadData.email || null, leadData.source || null, leadData.notes || null, leadId]
                    );
                    updated++;
                } else {
                    const leadResult = await query(
                        `INSERT INTO leads (name, phone, email, source, notes, status, session_count) 
                         VALUES ($1, $2, $3, $4, $5, 'NEW', 0)
                         RETURNING id, name`,
                        [leadData.name, leadData.phone.toString(), leadData.email || null, leadData.source || null, leadData.notes || null]
                    );
                    leadId = leadResult.rows[0].id;
                    leadName = leadResult.rows[0].name;
                    created++;
                }

                if (isTelecaller) {
                    const existingAssignment = await query(
                        `SELECT id FROM lead_assignments WHERE lead_id = $1 AND user_id = $2 AND is_active = true`,
                        [leadId, userId]
                    );

                    if (existingAssignment.rows.length === 0) {
                        await query(
                            `INSERT INTO lead_assignments (lead_id, user_id, assigned_by, status_before, lead_name, user_name, is_active)
                             VALUES ($1, $2, $2, 'NEW', $3, $4, true)`,
                            [leadId, userId, leadName, userName]
                        );
                    }
                }
            } catch (error) {
                failed++;
                errors.push({ row: i + 2, message: error.message });
            }
        }

        let message = `Import completed: ${created} new created, ${updated} existing updated, ${failed} failed`;
        if (failed > 0 && errors.length > 0) {
            message += `. First Error: ${errors[0].message}`;
        }

        res.json({
            success: true,
            message,
            data: { created, updated, failed, total: data.length, errors: errors.slice(0, 10) }
        });

    } catch (error) {
        console.error('Import leads error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to import leads',
            error: error.message
        });
    }
};

// Import users from Excel file
const importUsers = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: 'No file uploaded'
            });
        }

        const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const data = XLSX.utils.sheet_to_json(worksheet);

        if (data.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Excel file is empty'
            });
        }

        let created = 0;
        let updated = 0;
        let failed = 0;
        const errors = [];

        for (let i = 0; i < data.length; i++) {
            const row = data[i];
            if (!row || Object.keys(row).length === 0) continue;

            const normalizedRow = {};
            Object.keys(row).forEach(key => {
                const cleanKey = key.replace(/\(.*\)/g, '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
                if (['name', 'username', 'fullname'].includes(cleanKey)) normalizedRow.name = row[key];
                else if (['email', 'emailaddress'].includes(cleanKey)) normalizedRow.email = row[key];
                else if (['phone', 'mobile', 'contact'].includes(cleanKey)) normalizedRow.phone = row[key];
                else if (['password', 'pass'].includes(cleanKey)) normalizedRow.password = row[key];
                else if (['role', 'userrole'].includes(cleanKey)) normalizedRow.role = row[key]?.toUpperCase();
                else if (['experience', 'experiencelevel'].includes(cleanKey)) normalizedRow.experience_level = row[key];
            });

            if (!normalizedRow.name || !normalizedRow.email) {
                failed++;
                errors.push({
                    row: i + 2,
                    message: 'Missing required fields: name or email'
                });
                continue;
            }

            try {
                const existingUser = await query(`SELECT id FROM users WHERE email = $1`, [normalizedRow.email]);

                if (existingUser.rows.length > 0) {
                    const userId = existingUser.rows[0].id;
                    await query(
                        `UPDATE users SET 
                            name = COALESCE($1, name),
                            phone = COALESCE($2, phone),
                            role = COALESCE($3, role),
                            experience_level = COALESCE($4, experience_level),
                            updated_at = CURRENT_TIMESTAMP
                         WHERE id = $5`,
                        [normalizedRow.name, normalizedRow.phone || null, normalizedRow.role || 'TELECALLER', normalizedRow.experience_level || 0, userId]
                    );
                    updated++;
                } else {
                    const password = normalizedRow.password || 'Welcome@123';
                    const hashedPassword = await bcrypt.hash(password.toString(), 10);

                    await query(
                        `INSERT INTO users (name, email, phone, password, role, experience_level, is_active) 
                         VALUES ($1, $2, $3, $4, $5, $6, true)`,
                        [normalizedRow.name, normalizedRow.email, normalizedRow.phone || null, hashedPassword, normalizedRow.role || 'TELECALLER', normalizedRow.experience_level || 0]
                    );
                    created++;
                }
            } catch (error) {
                failed++;
                errors.push({ row: i + 2, message: error.message });
            }
        }

        let message = `Import completed: ${created} new created, ${updated} existing updated, ${failed} failed`;
        if (failed > 0 && errors.length > 0) {
            message += `. First Error: ${errors[0].message}`;
        }

        res.json({
            success: true,
            message,
            data: { created, updated, failed, total: data.length }
        });

    } catch (error) {
        console.error('Import users error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to import users',
            error: error.message
        });
    }
};

module.exports = {
    importLeads,
    importUsers
};
