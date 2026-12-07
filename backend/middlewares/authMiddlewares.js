import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { tokenRevocation } from '../services/tokenRevocation.js';

const deny = (res, error = 'Invalid token.') => res.status(401).json({ success: false, error });

// Requires "Authorization: Bearer <token>" with a valid, not signed-out token.
export const authenticate = async (req, res, next) => {
  const header = req.header('Authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return deny(res, 'Access denied. No token provided.');

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return deny(res);
  }
  // Tokens without an id cannot be signed out, so they are not accepted.
  if (!decoded?.jti || !decoded?.id) return deny(res);

  try {
    if (await tokenRevocation.isRevoked(decoded.jti)) return deny(res, 'Your session has ended. Please sign in again.');
    const user = await User.findByPk(decoded.id, { attributes: { exclude: ['password_hash'] } });
    if (!user) return deny(res);
    req.user = user;
    req.token = { jti: decoded.jti, exp: decoded.exp };
    return next();
  } catch (error) {
    return next(error);
  }
};
