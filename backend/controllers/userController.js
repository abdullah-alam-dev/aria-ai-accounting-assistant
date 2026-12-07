import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { ValidationError, UniqueConstraintError } from "sequelize";
import User from "../models/User.js";
import { createDemoCompany, deleteExpiredDemoCompanies, DEMO_EMAIL_DOMAIN } from "../services/DemoSeedService.js";
import { loginThrottle } from "../services/loginThrottle.js";
import { tokenRevocation } from "../services/tokenRevocation.js";
import { clientIp } from "../middlewares/security.js";

// One-click demo: every visitor gets their own freshly seeded sample company
// (so nobody sees anyone else's chats or data); old demo companies are removed.
const DEMO_ENABLED = process.env.DEMO_LOGIN !== "false";
const DEMO_TTL_HOURS = Number(process.env.DEMO_TTL_HOURS) || 24;
const DEMO_LIMIT_PER_IP_PER_HOUR = 5;
const DEMO_LIMIT_PER_HOUR = 60;
const demoLog = []; // { ip, at }

const EMAIL_PATTERN = /^[^\s@<>()[\]\\,;:"']+@[^\s@<>()[\]\\,;:"']+\.[^\s@<>()[\]\\,;:"'.]{2,}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const fail = (res, status, error) => res.status(status).json({ success: false, error });

// Every token gets a unique id (jti) so that signing out can revoke it.
const generateToken = (userId) =>
  jwt.sign({ id: userId }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXP || "7d",
    jwtid: crypto.randomUUID(),
  });

// Returns an error message for the first invalid registration field, or null.
const registrationProblem = (body) => {
  const { email, password, accounting_method, fiscal_year_start } = body;
  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    return "Email and password are required";
  }
  if (email.trim().length > 254 || !EMAIL_PATTERN.test(email.trim())) return "Please enter a valid email address";
  if (password.length < 8) return "Password must be at least 8 characters";
  if (password.length > 128) return "Password must be at most 128 characters";
  if (email.trim().toLowerCase().endsWith(`@${DEMO_EMAIL_DOMAIN}`)) return "This email domain is reserved for demo companies";
  const optionalText = { company_name: 255, currency: 10, timezone: 64 };
  for (const [field, max] of Object.entries(optionalText)) {
    const value = body[field];
    if (value !== undefined && value !== null && (typeof value !== "string" || value.length > max)) {
      return `Invalid ${field.replace("_", " ")}`;
    }
  }
  if (accounting_method !== undefined && !["accrual", "cash"].includes(accounting_method)) return "Invalid accounting method";
  if (fiscal_year_start !== undefined && (typeof fiscal_year_start !== "string" || !DATE_PATTERN.test(fiscal_year_start) || Number.isNaN(Date.parse(fiscal_year_start)))) {
    return "Invalid fiscal year start date";
  }
  return null;
};

// Database validation errors are the client's fault (400), never a 500 that leaks internals.
const dbErrorResponse = (res, error, context) => {
  if (error instanceof UniqueConstraintError) return fail(res, 400, "User already exists with this email");
  if (error instanceof ValidationError) {
    const field = error.errors?.[0]?.path;
    return fail(res, 400, field ? `Invalid ${String(field).replace(/_/g, " ")}` : "Invalid input");
  }
  console.error(`${context} error:`, error.message);
  return fail(res, 500, "Something went wrong. Please try again.");
};

// @route   POST /api/v1/users/register  (public)
const registerUserController = async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const problem = registrationProblem(body);
  if (problem) return fail(res, 400, problem);
  const email = body.email.trim();

  try {
    if (await User.findOne({ where: { email } })) return fail(res, 400, "User already exists with this email");
    const user = await User.create({
      email,
      password_hash: body.password, // hashed by the model's beforeCreate hook
      company_name: body.company_name,
      accounting_method: body.accounting_method || "accrual",
      fiscal_year_start: body.fiscal_year_start || "2024-01-01",
      currency: body.currency || "USD",
      timezone: body.timezone || "UTC",
    });
    return res.status(201).json({
      success: true,
      message: "User registered successfully",
      data: { user: user.toSafeObject(), token: generateToken(user.id) },
    });
  } catch (error) {
    return dbErrorResponse(res, error, "Register");
  }
};

// @route   POST /api/v1/users/login  (public, throttled per IP + email)
const loginUserController = async (req, res) => {
  const { email, password } = req.body && typeof req.body === "object" ? req.body : {};
  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    return fail(res, 400, "Email and password are required");
  }
  if (email.length > 254 || password.length > 128) return fail(res, 400, "Invalid email or password");

  const ip = clientIp(req);
  const wait = loginThrottle.retryAfter(ip, email);
  if (wait) {
    res.setHeader("Retry-After", String(wait));
    return fail(res, 429, `Too many failed sign-in attempts. Try again in ${Math.ceil(wait / 60)} minute(s).`);
  }

  try {
    const user = await User.findOne({ where: { email: email.trim() } });
    if (!user || !(await user.checkPassword(password))) {
      loginThrottle.fail(ip, email);
      return fail(res, 401, "Invalid email or password");
    }
    loginThrottle.succeed(ip, email);
    return res.json({
      success: true,
      message: "Login successful",
      data: { user: user.toSafeObject(), token: generateToken(user.id) },
    });
  } catch (error) {
    return dbErrorResponse(res, error, "Login");
  }
};

// @route   POST /api/v1/users/demo  (public, rate limited)
const demoLoginController = async (req, res) => {
  if (!DEMO_ENABLED) return fail(res, 404, "The demo is not enabled on this server");
  const now = Date.now();
  while (demoLog.length && now - demoLog[0].at > 3_600_000) demoLog.shift();
  const ip = clientIp(req);
  if (demoLog.length >= DEMO_LIMIT_PER_HOUR || demoLog.filter((d) => d.ip === ip).length >= DEMO_LIMIT_PER_IP_PER_HOUR) {
    return fail(res, 429, "Too many demo sessions were started recently. Please try again later.");
  }
  demoLog.push({ ip, at: now });

  try {
    await deleteExpiredDemoCompanies(DEMO_TTL_HOURS).catch((error) => console.warn("Demo cleanup failed:", error.message));
    const user = await createDemoCompany();
    return res.status(201).json({
      success: true,
      message: "Demo company ready",
      data: { user: { ...user.toSafeObject(), is_demo: true }, token: generateToken(user.id) },
    });
  } catch (error) {
    console.error("Demo login error:", error.message);
    return fail(res, 500, "Could not start the demo. Please try again.");
  }
};

// @route   POST /api/v1/users/logout  (private): the token stops working at once
const logoutUserController = async (req, res) => {
  try {
    await tokenRevocation.revoke(req.token.jti, req.token.exp);
    return res.json({ success: true, message: "Logout successful" });
  } catch (error) {
    console.error("Logout error:", error.message);
    return fail(res, 500, "Could not sign out. Please try again.");
  }
};

// @route   GET /api/v1/users/me  (private)
const getCurrentUserController = (req, res) => res.json({ success: true, data: { user: req.user } });

export {
  demoLoginController,
  registerUserController,
  loginUserController,
  logoutUserController,
  getCurrentUserController,
  generateToken,
};
