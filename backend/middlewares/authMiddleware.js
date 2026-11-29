import jwt from 'jsonwebtoken';
import db from '../config/db.js';
import dotenv from 'dotenv';

dotenv.config();

// ========================================
// AUTHENTICATION MIDDLEWARE
// ========================================

export const protect = async (req, res, next) => {
    try {
        let token;

        // Get token from Authorization header
        if (
            req.headers.authorization &&
            req.headers.authorization.startsWith('Bearer ')
        ) {
            token = req.headers.authorization.split(' ')[1];
        }

        if (!token) {
            return res.status(401).json({
                message: 'Access denied. No authentication token provided.'
            });
        }

        // Verify JWT
        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET
        );

        // Fetch current user from database
        const [users] = await db.query(
            `SELECT
                user_id,
                full_name,
                email,
                phone,
                role,
                account_status
             FROM users
             WHERE user_id = ?
             LIMIT 1`,
            [decoded.user_id]
        );

        if (users.length === 0) {
            return res.status(401).json({
                message: 'User account not found.'
            });
        }

        const user = users[0];

        // Check account status
        if (user.account_status !== 'ACTIVE') {
            return res.status(403).json({
                message: 'Your account is inactive. Contact your administrator.'
            });
        }

        // Attach authenticated user to request
        req.user = {
            user_id: user.user_id,
            full_name: user.full_name,
            email: user.email,
            phone: user.phone,
            role: user.role
        };

        next();

    } catch (error) {
        console.error('Authentication error:', error.message);

        if (
            error.name === 'JsonWebTokenError' ||
            error.name === 'TokenExpiredError'
        ) {
            return res.status(401).json({
                message: 'Invalid or expired authentication token.'
            });
        }

        return res.status(500).json({
            message: 'Authentication failed.'
        });
    }
};


// ========================================
// ROLE-BASED AUTHORIZATION
// ========================================

export const authorize = (...roles) => {
    return (req, res, next) => {

        if (!req.user) {
            return res.status(401).json({
                message: 'Please login first.'
            });
        }

        if (!roles.includes(req.user.role)) {
            return res.status(403).json({
                message: 'You do not have permission to access this resource.'
            });
        }

        next();
    };
};


// ========================================
// LANDLORD ONLY
// ========================================

export const landlordOnly = authorize('LANDLORD');


// ========================================
// TENANT ONLY
// ========================================

export const tenantOnly = authorize('TENANT');