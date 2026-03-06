-- Telecaller CRM Database Schema

-- Drop existing tables if they exist
DROP TABLE IF EXISTS lead_assignments CASCADE;
DROP TABLE IF EXISTS leads CASCADE;
DROP TABLE IF EXISTS users CASCADE;

-- Create Users Table
CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    role VARCHAR(50) NOT NULL CHECK (role IN ('SUPER_ADMIN', 'ADMIN', 'TELECALLER', 'SALES_ASSOCIATE')),
    experience_level INTEGER DEFAULT 0,
    performance_score DECIMAL(5,2) DEFAULT 0.00,
    capacity INTEGER DEFAULT 10,
    phone VARCHAR(20),
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create Leads Table
CREATE TABLE leads (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    email VARCHAR(255),
    source VARCHAR(100),
    status VARCHAR(50) NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW', 'HOT', 'WARM', 'COLD', 'BOOKED')),
    session_count INTEGER DEFAULT 0,
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create Lead Assignments Table
CREATE TABLE lead_assignments (
    id SERIAL PRIMARY KEY,
    lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    assigned_by INTEGER REFERENCES users(id),
    assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMP,
    is_active BOOLEAN DEFAULT true,
    status_before VARCHAR(50),
    status_after VARCHAR(50),
    notes TEXT
    -- REMOVED: UNIQUE(lead_id, user_id) to allow re-assignment to same user
);

-- Create indexes for better performance
CREATE INDEX idx_leads_status ON leads(status);
CREATE INDEX idx_leads_session_count ON leads(session_count);
CREATE INDEX idx_lead_assignments_active ON lead_assignments(is_active);
CREATE INDEX idx_lead_assignments_lead_id ON lead_assignments(lead_id);
CREATE INDEX idx_lead_assignments_user_id ON lead_assignments(user_id);
CREATE INDEX idx_users_role ON users(role);
CREATE INDEX idx_users_active ON users(is_active);

-- Create function to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Create triggers for updated_at
CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_leads_updated_at BEFORE UPDATE ON leads
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Insert default Super Admin
INSERT INTO users (name, email, password, role, experience_level, performance_score, capacity)
VALUES 
    ('Super Admin', 'superadmin@crm.com', '$2a$10$XQqhLKZqJqLKqLKqLKqLKuYGqYGqYGqYGqYGqYGqYGqYGqYGqYGqY', 'SUPER_ADMIN', 10, 100.00, 100),
    ('Admin User', 'admin@crm.com', '$2a$10$XQqhLKZqJqLKqLKqLKqLKuYGqYGqYGqYGqYGqYGqYGqYGqYGqYGqY', 'ADMIN', 8, 95.00, 50),
    ('John Telecaller', 'telecaller1@crm.com', '$2a$10$XQqhLKZqJqLKqLKqLKqLKuYGqYGqYGqYGqYGqYGqYGqYGqYGqYGqY', 'TELECALLER', 5, 85.00, 15),
    ('Jane Telecaller', 'telecaller2@crm.com', '$2a$10$XQqhLKZqJqLKqLKqLKqLKuYGqYGqYGqYGqYGqYGqYGqYGqYGqYGqY', 'TELECALLER', 3, 75.00, 10),
    ('Sales Associate', 'sales1@crm.com', '$2a$10$XQqhLKZqJqLKqLKqLKqLKuYGqYGqYGqYGqYGqYGqYGqYGqYGqYGqY', 'SALES_ASSOCIATE', 6, 90.00, 20);

-- Note: Default password for all users is 'password123' (hashed)
-- You should change these passwords in production

-- Insert sample leads for testing
INSERT INTO leads (name, phone, email, source, status, session_count, notes)
VALUES 
    ('Rajesh Kumar', '9876543210', 'rajesh.k@email.com', 'Website', 'NEW', 0, 'Interested in premium properties'),
    ('Priya Sharma', '9876543211', 'priya.s@email.com', 'Referral', 'NEW', 0, 'Looking for 2BHK'),
    ('Amit Patel', '9876543212', 'amit.p@email.com', 'Facebook', 'NEW', 0, 'Budget: 50L-70L'),
    ('Sneha Reddy', '9876543213', 'sneha.r@email.com', 'Google Ads', 'NEW', 0, 'First time buyer'),
    ('Vikram Singh', '9876543214', 'vikram.s@email.com', 'Website', 'NEW', 0, 'Urgent requirement');

-- Create Call Logs Table
CREATE TABLE IF NOT EXISTS call_logs (
    id SERIAL PRIMARY KEY,
    lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status_before VARCHAR(50),
    status_after VARCHAR(50) NOT NULL,
    notes TEXT NOT NULL,
    call_date DATE DEFAULT CURRENT_DATE,
    call_time TIME DEFAULT CURRENT_TIME,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create Bookings Table
CREATE TABLE IF NOT EXISTS bookings (
    id SERIAL PRIMARY KEY,
    lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    booking_date DATE NOT NULL,
    booking_time TIME NOT NULL,
    location VARCHAR(255),
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for new tables
CREATE INDEX idx_call_logs_lead_id ON call_logs(lead_id);
CREATE INDEX idx_call_logs_user_id ON call_logs(user_id);
CREATE INDEX idx_bookings_lead_id ON bookings(lead_id);
CREATE INDEX idx_bookings_user_id ON bookings(user_id);
