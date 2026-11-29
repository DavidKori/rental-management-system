import db  from'../config/db.js';
import bcrypt from 'bcryptjs';

// Helper: check whether a tenant belongs to a landlord
const isTenantUnderLandlord = async (tenantId, landlordId) => {
    const [rows] = await db.query(
        `SELECT u.user_id
         FROM users u
         INNER JOIN leases l ON l.tenant_id = u.user_id
         INNER JOIN units un ON un.unit_id = l.unit_id
         INNER JOIN properties p ON p.property_id = un.property_id
         WHERE u.user_id = ?
           AND u.role = 'TENANT'
           AND p.landlord_id = ?
         LIMIT 1`,
        [tenantId, landlordId]
    );

    return rows.length > 0;
};


// ========================================
// 1. CREATE USER (LANDLORD ONLY)
// ========================================

export const createUser = async (req, res) => {
    console.log('body', req.body);
    console.log('params', req.params);
    try {
        const { full_name, email, phone, password } = req.body;

        // Only landlords can create tenant accounts
        if (req.body.role == 'LANDLORD') {
            return res.status(403).json({
                message: 'Only landlords can create tenant accounts'
            });
        }

        if (!full_name || !email || !password) {
            return res.status(400).json({
                message: 'Full name, email and password are required'
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                message: 'Password must be at least 8 characters'
            });
        }

        const [existingUser] = await db.query(
            'SELECT user_id FROM users WHERE email = ?',
            [email]
        );

        if (existingUser.length > 0) {
            return res.status(409).json({
                message: 'Email already exists'
            });
        }

        const password_hash = await bcrypt.hash(password, 12);

        const [result] = await db.query(
            `INSERT INTO users
             (full_name, email, phone, password_hash, role)
             VALUES (?, ?, ?, ?, 'TENANT')`,
            [full_name, email, phone || null, password_hash]
        );

        return res.status(201).json({
            message: 'Tenant account created successfully',
            user: {
                user_id: result.insertId,
                full_name,
                email,
                phone: phone || null,
                role: 'TENANT',
                account_status: 'ACTIVE'
            },
            note: 'The tenant will appear under your managed tenants after being connected to one of your properties through a lease.'
        });

    } catch (error) {
        console.error('Create user error:', error);

        return res.status(500).json({
            message: 'Failed to create user'
        });
    }
};


// ========================================
// 2. GET ALL USERS (LANDLORD ONLY)
// ========================================

export const getAllUsers = async (req, res) => {
    console.log('query', req.query);
    try {
        if (req.query.role !== 'LANDLORD') {
            return res.status(403).json({
                message: 'Only landlords can fetch tenants'
            });
        }

        const landlordId = req.query.user_id;

        const [users] = await db.query(
            `SELECT DISTINCT
                u.user_id,
                u.full_name,
                u.email,
                u.phone,
                u.role,
                u.account_status,
                u.created_at
             FROM users u
             INNER JOIN leases l ON l.tenant_id = u.user_id
             INNER JOIN units un ON un.unit_id = l.unit_id
             INNER JOIN properties p ON p.property_id = un.property_id
             WHERE p.landlord_id = ?
               AND u.role = 'TENANT'
             ORDER BY u.created_at DESC`,
            [landlordId]
        );

        return res.status(200).json({
            message: 'Your tenants retrieved successfully',
            total: users.length,
            users
        });

    } catch (error) {
        console.error('Get all users error:', error);

        return res.status(500).json({
            message: 'Failed to retrieve tenants'
        });
    }
};


// ========================================
// 3. GET SINGLE USER
// LANDLORD: Own profile or managed tenant
// TENANT: Own profile only
// ========================================

export const getUserById = async (req, res) => {
    console.log('user',req.user)
    try {
        const requestedId = Number(req.params.id);
        const loggedInUserId = req.params.user_id;
        const role = req.user.role;

        if (!Number.isInteger(requestedId) || requestedId < 1) {
            return res.status(400).json({
                message: 'Invalid user ID'
            });
        }

        // Tenants can only access their own account
        if (role === 'TENANT' && requestedId !== loggedInUserId) {
            return res.status(403).json({
                message: 'You can only access your own profile'
            });
        }

        // Landlords can access their own profile
        // or tenants under their properties
        if (role === 'LANDLORD' && requestedId !== loggedInUserId) {
            const allowed = await isTenantUnderLandlord(
                requestedId,
                loggedInUserId
            );

            if (!allowed) {
                return res.status(403).json({
                    message: 'This tenant does not belong to your properties'
                });
            }
        }

        const [users] = await db.query(
            `SELECT
                user_id,
                full_name,
                email,
                phone,
                role,
                account_status,
                created_at
             FROM users
             WHERE user_id = ?`,
            [requestedId]
        );

        if (users.length === 0) {
            return res.status(404).json({
                message: 'User not found'
            });
        }

        return res.status(200).json({
            message: 'User retrieved successfully',
            user: users[0]
        });

    } catch (error) {
        console.error('Get user error:', error);

        return res.status(500).json({
            message: 'Failed to retrieve user'
        });
    }
};


// ========================================
// 4. GET MY PROFILE
// TENANT: Own details + landlord details
// LANDLORD: Own details
// ========================================

export const getMyProfile = async (req, res) => {
    console.log('user',req.user)
    try {
        const userId = req.params?.user_id;

        if (req.params?.role === 'TENANT') {
            const [users] = await db.query(
                `SELECT
                    tenant.user_id,
                    tenant.full_name,
                    tenant.email,
                    tenant.phone,
                    tenant.role,
                    tenant.account_status,
                    tenant.created_at,

                    landlord.user_id AS landlord_id,
                    landlord.full_name AS landlord_name,
                    landlord.email AS landlord_email,
                    landlord.phone AS landlord_phone

                 FROM users tenant

                 LEFT JOIN leases l
                    ON l.tenant_id = tenant.user_id

                 LEFT JOIN units un
                    ON un.unit_id = l.unit_id

                 LEFT JOIN properties p
                    ON p.property_id = un.property_id

                 LEFT JOIN users landlord
                    ON landlord.user_id = p.landlord_id
                    AND landlord.role = 'LANDLORD'

                 WHERE tenant.user_id = ?

                 ORDER BY l.lease_id DESC
                 LIMIT 1`,
                [userId]
            );

            if (users.length === 0) {
                return res.status(404).json({
                    message: 'User not found'
                });
            }

            const profile = users[0];

            const landlord = profile.landlord_id ? {
                user_id: profile.landlord_id,
                full_name: profile.landlord_name,
                email: profile.landlord_email,
                phone: profile.landlord_phone
            } : null;

            return res.status(200).json({
                message: 'Tenant profile retrieved successfully',
                user: {
                    user_id: profile.user_id,
                    full_name: profile.full_name,
                    email: profile.email,
                    phone: profile.phone,
                    role: profile.role,
                    account_status: profile.account_status,
                    created_at: profile.created_at
                },
                landlord
            });
        }

        if (req.params?.role === 'LANDLORD') {
            const [users] = await db.query(
                `SELECT
                    user_id,
                    full_name,
                    email,
                    phone,
                    role,
                    account_status,
                    created_at
                 FROM users
                 WHERE user_id = ?`,
                [userId]
            );

            if (users.length === 0) {
                return res.status(404).json({
                    message: 'User not found'
                });
            }

            return res.status(200).json({
                message: 'Landlord profile retrieved successfully',
                user: users[0]
            });
        }

        return res.status(403).json({
            message: 'Invalid user role'
        });

    } catch (error) {
        console.error('Get profile error:', error);

        return res.status(500).json({
            message: 'Failed to retrieve profile'
        });
    }
};


// ========================================
// 5. UPDATE USER
// LANDLORD: Own profile or managed tenant
// TENANT: Own profile only
// ========================================

export const updateUser = async (req, res) => {
    try {
        const requestedId = Number(req.params.id);
        const loggedInUserId = req.user.user_id;
        const role = req.user.role;

        const { full_name, email, phone, password } = req.body;

        if (!Number.isInteger(requestedId) || requestedId < 1) {
            return res.status(400).json({
                message: 'Invalid user ID'
            });
        }

        // Tenants can only update themselves
        if (role === 'TENANT' && requestedId !== loggedInUserId) {
            return res.status(403).json({
                message: 'You can only update your own profile'
            });
        }

        // Landlords can update themselves or their tenants
        if (role === 'LANDLORD' && requestedId !== loggedInUserId) {
            const allowed = await isTenantUnderLandlord(
                requestedId,
                loggedInUserId
            );

            if (!allowed) {
                return res.status(403).json({
                    message: 'You cannot update this user'
                });
            }
        }

        if (role !== 'LANDLORD' && role !== 'TENANT') {
            return res.status(403).json({
                message: 'Unauthorized role'
            });
        }

        const [existing] = await db.query(
            'SELECT user_id FROM users WHERE user_id = ?',
            [requestedId]
        );

        if (existing.length === 0) {
            return res.status(404).json({
                message: 'User not found'
            });
        }

        const updates = [];
        const values = [];

        if (full_name !== undefined) {
            if (!full_name.trim()) {
                return res.status(400).json({
                    message: 'Full name cannot be empty'
                });
            }

            updates.push('full_name = ?');
            values.push(full_name.trim());
        }

        if (email !== undefined) {
            if (!email.trim()) {
                return res.status(400).json({
                    message: 'Email cannot be empty'
                });
            }

            const [emailCheck] = await db.query(
                `SELECT user_id FROM users
                 WHERE email = ? AND user_id != ?`,
                [email, requestedId]
            );

            if (emailCheck.length > 0) {
                return res.status(409).json({
                    message: 'Email already belongs to another user'
                });
            }

            updates.push('email = ?');
            values.push(email.trim());
        }

        if (phone !== undefined) {
            updates.push('phone = ?');
            values.push(phone || null);
        }

        if (password !== undefined) {
            if (password.length < 8) {
                return res.status(400).json({
                    message: 'Password must be at least 8 characters'
                });
            }

            const password_hash = await bcrypt.hash(password, 12);

            updates.push('password_hash = ?');
            values.push(password_hash);
        }

        // Do not allow role or account_status changes through this endpoint
        if (updates.length === 0) {
            return res.status(400).json({
                message: 'No valid fields provided for update'
            });
        }

        values.push(requestedId);

        await db.query(
            `UPDATE users SET ${updates.join(', ')}
             WHERE user_id = ?`,
            values
        );

        return res.status(200).json({
            message: 'User updated successfully'
        });

    } catch (error) {
        console.error('Update user error:', error);

        return res.status(500).json({
            message: 'Failed to update user'
        });
    }
};


// ========================================
// 6. DELETE USER (LANDLORD ONLY)
// Soft delete: Set account_status to INACTIVE
// ========================================

export const deleteUser = async (req, res) => {
    try {
        if (req.user.role !== 'LANDLORD') {
            return res.status(403).json({
                message: 'Only landlords can deactivate tenant accounts'
            });
        }

        const requestedId = Number(req.params.id);
        const landlordId = req.user.user_id;

        if (!Number.isInteger(requestedId) || requestedId < 1) {
            return res.status(400).json({
                message: 'Invalid user ID'
            });
        }

        if (requestedId === landlordId) {
            return res.status(400).json({
                message: 'You cannot deactivate your own account here'
            });
        }

        const allowed = await isTenantUnderLandlord(
            requestedId,
            landlordId
        );

        if (!allowed) {
            return res.status(403).json({
                message: 'You cannot deactivate this tenant'
            });
        }

        await db.query(
            `UPDATE users
             SET account_status = 'INACTIVE'
             WHERE user_id = ?
               AND role = 'TENANT'`,
            [requestedId]
        );

        return res.status(200).json({
            message: 'Tenant account deactivated successfully'
        });

    } catch (error) {
        console.error('Delete user error:', error);

        return res.status(500).json({
            message: 'Failed to deactivate user'
        });
    }
};

// ========================================
// CREATE LANDLORD
// Public registration
// ========================================

export const createLandlord = async (req, res) => {
    console.log('body', req.body);
    try {
        const { full_name, email, phone, password } = req.body;

        // Validate required fields
        if (!full_name || !email || !password) {
            return res.status(400).json({
                message: 'Full name, email and password are required'
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                message: 'Password must be at least 8 characters'
            });
        }

        // Check if email already exists
        const [existingUser] = await db.query(
            'SELECT user_id FROM users WHERE email = ?',
            [email.trim()]
        );

        if (existingUser.length > 0) {
            return res.status(409).json({
                message: 'Email already registered'
            });
        }

        // Hash password
        const password_hash = await bcrypt.hash(password, 12);
        const role = 'LANDLORD'; // Set role to LANDLORD for this endpoint
        // Create landlord account
        const [result] = await db.query(
            `INSERT INTO users
                (full_name, email, phone, password_hash, role, account_status)
             VALUES (?, ?, ?, ?, ?, 'ACTIVE')`,
            [
                full_name.trim(),
                email.trim().toLowerCase(),
                phone || null,
                password_hash,role
            ]
        );

        return res.status(201).json({
            message: 'Landlord account created successfully',
            user: {
                user_id: result.insertId,
                full_name: full_name.trim(),
                email: email.trim().toLowerCase(),
                phone: phone || null,
                role: 'LANDLORD',
                account_status: 'ACTIVE'
            }
        });

    } catch (error) {
        console.error('Create landlord error:', error);

        return res.status(500).json({
            message: 'Failed to create landlord account'
        });
    }
};