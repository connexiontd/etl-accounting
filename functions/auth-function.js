/**
 * Cloud Function for Authentication
 * JWT-based authentication for ETL Dashboard
 */

const functions = require('@google-cloud/functions-framework');
const jwt = require('jsonwebtoken');

// SECURITY: Environment variables validated on first request
const TOKEN_EXPIRY = '8h'; // Reduced from 24h for better security

// Lazy getters for environment variables (validated on use, not at module load)
function getJWTSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('FATAL: JWT_SECRET environment variable is not set');
  }
  return secret;
}

function getValidUser() {
  const password = process.env.AUTH_USER_PASSWORD;
  if (!password) {
    throw new Error('FATAL: AUTH_USER_PASSWORD environment variable is not set');
  }
  return {
    email: process.env.AUTH_USER_EMAIL || 'general@empresa.top',
    password: password,
    name: 'General Admin',
    role: 'ADMIN'
  };
}

/**
 * Set CORS headers for all responses
 */
function setCorsHeaders(res) {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

/**
 * Login endpoint - POST /authLogin
 * Takes email/password, returns JWT token + user info
 */
const authLogin = async (req, res) => {
  setCorsHeaders(res);

  // Handle preflight requests
  if (req.method === 'OPTIONS') {
    return res.status(204).send('');
  }

  // Only allow POST
  if (req.method !== 'POST') {
    return res.status(405).json({
      success: false,
      error: 'Method not allowed. Use POST.'
    });
  }

  try {
    const { email, password } = req.body || {};

    // Validate input
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        error: 'Email y password son requeridos'
      });
    }

    // Get valid user credentials
    const validUser = getValidUser();
    const jwtSecret = getJWTSecret();

    // Check credentials
    if (email === validUser.email && password === validUser.password) {
      // Generate JWT token
      const token = jwt.sign(
        {
          email: validUser.email,
          role: validUser.role,
          name: validUser.name
        },
        jwtSecret,
        { expiresIn: TOKEN_EXPIRY }
      );

      return res.status(200).json({
        success: true,
        token,
        user: {
          email: validUser.email,
          name: validUser.name,
          role: validUser.role
        },
        expiresIn: TOKEN_EXPIRY
      });
    } else {
      return res.status(401).json({
        success: false,
        error: 'Credenciales invalidas'
      });
    }
  } catch (error) {
    console.error('[authLogin] Error:', error);
    return res.status(500).json({
      success: false,
      error: error.message || 'Error interno del servidor'
    });
  }
};

/**
 * Verify endpoint - POST /authVerify
 * Takes JWT token (via Authorization header), returns user info if valid
 */
const authVerify = async (req, res) => {
  setCorsHeaders(res);

  // Handle preflight requests
  if (req.method === 'OPTIONS') {
    return res.status(204).send('');
  }

  // Only allow POST
  if (req.method !== 'POST') {
    return res.status(405).json({
      success: false,
      error: 'Method not allowed. Use POST.'
    });
  }

  try {
    // Get token from Authorization header
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({
        success: false,
        error: 'No se proporciono token de autenticacion'
      });
    }

    // Extract token (remove "Bearer " prefix if present)
    const token = authHeader.replace('Bearer ', '');

    // Get JWT secret
    const jwtSecret = getJWTSecret();
    const validUser = getValidUser();

    // Verify token
    const decoded = jwt.verify(token, jwtSecret);

    return res.status(200).json({
      success: true,
      user: {
        email: decoded.email,
        name: decoded.name || validUser.name,
        role: decoded.role
      }
    });
  } catch (error) {
    console.error('[authVerify] Error:', error);

    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        error: 'Token expirado. Por favor inicie sesion nuevamente.'
      });
    }

    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({
        success: false,
        error: 'Token invalido'
      });
    }

    return res.status(500).json({
      success: false,
      error: error.message || 'Error interno del servidor'
    });
  }
};

// Register functions with Cloud Functions Framework
functions.http('authLogin', authLogin);
functions.http('authVerify', authVerify);

// Export for use in index.js
module.exports = {
  authLogin,
  authVerify
};
