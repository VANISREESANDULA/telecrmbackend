const { query } = require('../config/database');
const XLSX = require('xlsx');

// Export assignments to Excel
const exportAssignments = async (req, res) => {
    try {
        const userId = req.user.id;
        const { startDate, endDate } = req.query;

        let queryStr = `SELECT 
        l.name as lead_name,
        l.phone,
        l.email,
        l.source,
        l.status,
        la.assigned_at,
        l.notes
       FROM lead_assignments la
       JOIN leads l ON la.lead_id = l.id
       WHERE la.user_id = $1 AND la.is_active = true`;

        const params = [userId];

        if (startDate && endDate) {
            queryStr += ` AND la.assigned_at >= $2 AND la.assigned_at <= $3`;
            params.push(startDate, endDate);
        }

        queryStr += ` ORDER BY la.assigned_at DESC`;

        const result = await query(queryStr, params);

        const leads = result.rows;

        if (leads.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'No active leads found to export'
            });
        }

        // Format data for Excel
        const excelData = leads.map((lead, index) => ({
            'S.No': index + 1,
            'Lead Name': lead.lead_name,
            'Phone': lead.phone,
            'Email': lead.email || 'N/A',
            'Source': lead.source || 'N/A',
            'Status': lead.status,
            'Assigned Date': new Date(lead.assigned_at).toLocaleDateString(),
            'Notes': lead.notes || ''
        }));

        // Create workbook and worksheet
        const worksheet = XLSX.utils.json_to_sheet(excelData);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, 'My Leads');

        // Set column widths
        worksheet['!cols'] = [
            { wch: 6 },  // S.No
            { wch: 20 }, // Lead Name
            { wch: 15 }, // Phone
            { wch: 25 }, // Email
            { wch: 15 }, // Source
            { wch: 10 }, // Status
            { wch: 15 }, // Assigned Date
            { wch: 40 }  // Notes
        ];

        // Generate buffer
        const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });

        // Set headers for file download
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename=my_leads_${Date.now()}.xlsx`);

        res.send(buffer);

    } catch (error) {
        console.error('Export assignments error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to export leads',
            error: error.message
        });
    }
};

// Export all leads (Admin)
const exportLeads = async (req, res) => {
    try {
        const { startDate, endDate, status, source, search } = req.query;

        let queryStr = `SELECT 
            l.id,
            l.name,
            l.phone,
            l.email,
            l.source,
            l.status,
            l.session_count,
            l.notes,
            l.created_at
        FROM leads l
        WHERE 1=1`;

        const params = [];
        let paramIndex = 1;

        if (startDate && endDate) {
            queryStr += ` AND l.created_at >= $${paramIndex} AND l.created_at <= $${paramIndex + 1}`;
            params.push(startDate, endDate);
            paramIndex += 2;
        }

        if (status) {
            queryStr += ` AND l.status = $${paramIndex}`;
            params.push(status);
            paramIndex++;
        }

        if (source) {
            queryStr += ` AND l.source = $${paramIndex}`;
            params.push(source);
            paramIndex++;
        }

        if (search) {
            queryStr += ` AND (l.name ILIKE $${paramIndex} OR l.phone ILIKE $${paramIndex} OR l.email ILIKE $${paramIndex})`;
            params.push(`%${search}%`);
            paramIndex++;
        }

        queryStr += ` ORDER BY l.created_at DESC`;

        const result = await query(queryStr, params);
        const leads = result.rows;

        if (leads.length === 0) {
            return res.status(404).json({ success: false, message: 'No leads found to export' });
        }

        // Format data
        const excelData = leads.map((lead, index) => ({
            'S.No': index + 1,
            'Name': lead.name,
            'Phone': lead.phone,
            'Email': lead.email || 'N/A',
            'Source': lead.source || 'N/A',
            'Status': lead.status,
            'Sessions': lead.session_count,
            'Created Date': new Date(lead.created_at).toLocaleDateString(),
            'Notes': lead.notes || ''
        }));

        const worksheet = XLSX.utils.json_to_sheet(excelData);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, 'All Leads');

        // Column widths
        worksheet['!cols'] = [
            { wch: 6 }, { wch: 20 }, { wch: 15 }, { wch: 25 }, { wch: 15 },
            { wch: 10 }, { wch: 8 }, { wch: 15 }, { wch: 40 }
        ];

        const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });

        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename=all_leads_${Date.now()}.xlsx`);
        res.send(buffer);

    } catch (error) {
        console.error('Export leads error:', error);
        res.status(500).json({ success: false, message: 'Failed to export leads', error: error.message });
    }
};

// Export lead history to Excel
const exportLeadHistory = async (req, res) => {
    try {
        const { leadId } = req.params;

        // Get lead details
        const leadResult = await query('SELECT name FROM leads WHERE id = $1', [leadId]);
        if (leadResult.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Lead not found' });
        }
        const leadName = leadResult.rows[0].name;

        // Get call logs
        const logsResult = await query(
            `SELECT cl.*, u.name as user_name 
             FROM call_logs cl
             LEFT JOIN users u ON cl.user_id = u.id
             WHERE cl.lead_id = $1 
             ORDER BY cl.created_at ASC`,
            [leadId]
        );

        // Get assignments
        const assignmentsResult = await query(
            `SELECT la.*, u.name as user_name, admin.name as assigned_by_name
             FROM lead_assignments la
             JOIN users u ON la.user_id = u.id
             LEFT JOIN users admin ON la.assigned_by = admin.id
             WHERE la.lead_id = $1
             ORDER BY la.assigned_at ASC`,
            [leadId]
        );

        // Combined history for Excel
        const historyData = [];

        // Interleave assignments and logs
        const logs = logsResult.rows;
        const assignments = assignmentsResult.rows;

        // Add assignments to history data
        assignments.forEach(a => {
            historyData.push({
                date: new Date(a.assigned_at),
                'Date/Time': new Date(a.assigned_at).toLocaleString(),
                'User': a.user_name,
                'Event': `Lead assigned to ${a.user_name} ${a.assigned_by_name ? `by ${a.assigned_by_name}` : ''}`,
                'Status': a.status_before || 'N/A',
                'Notes': a.notes || ''
            });
        });

        // Add call logs to history data
        logs.forEach(l => {
            historyData.push({
                date: new Date(l.created_at),
                'Date/Time': new Date(l.created_at).toLocaleString(),
                'User': l.user_name,
                'Event': 'Call / Status Update',
                'Status': `${l.status_before} → ${l.status_after}`,
                'Notes': l.notes || ''
            });
        });

        // Sort by date ASC
        historyData.sort((a, b) => a.date - b.date);

        // Add S.No after sorting
        const finalData = historyData.map((item, index) => {
            const { date, ...rest } = item;
            return {
                'S.No': index + 1,
                ...rest
            };
        });

        const worksheet = XLSX.utils.json_to_sheet(finalData);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, 'History');

        worksheet['!cols'] = [
            { wch: 6 },  // S.No
            { wch: 20 }, // Date/Time
            { wch: 20 }, // User
            { wch: 40 }, // Event
            { wch: 15 }, // Status
            { wch: 40 }  // Notes
        ];

        const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });

        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename=history_${leadName.replace(/\s+/g, '_')}_${Date.now()}.xlsx`);

        res.send(buffer);

    } catch (error) {
        console.error('Export lead history error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to export history',
            error: error.message
        });
    }
};

module.exports = {
    exportAssignments,
    exportLeadHistory,
    exportLeads
};
