import User from '../models/User.js'
import jwt from "jsonwebtoken";
import { createDemoCompany, deleteExpiredDemoCompanies, DEMO_EMAIL_DOMAIN } from "../services/DemoSeedService.js";

// One-click demo: every visitor gets their own freshly seeded sample company
// (so nobody sees anyone else's chats or data); old demo companies are removed.
const DEMO_ENABLED = process.env.DEMO_LOGIN !== "false";
const DEMO_TTL_HOURS = Number(process.env.DEMO_TTL_HOURS) || 24;
const DEMO_LIMIT_PER_IP_PER_HOUR = 5;
const DEMO_LIMIT_PER_HOUR = 60;
const demoLog = []; // { ip, at }

// Generate JWT Token
const generateToken = (userId) => {
  return jwt.sign({ id: userId }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXP || "7d",
  });
};

// @desc    Register new user
// @route   POST /api/users/register
// @access  Public
const registerUserController = async (req, res) => {
  try {
    const {
      email,
      password,
      company_name,
      accounting_method,
      fiscal_year_start,
      currency,
      timezone,
    } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        error: "Email and password are required",
      });
    }
    if (String(password).length < 8) {
      return res.status(400).json({
        success: false,
        error: "Password must be at least 8 characters",
      });
    }
    // Demo companies live on a reserved domain and are deleted automatically
    if (String(email).toLowerCase().trim().endsWith(`@${DEMO_EMAIL_DOMAIN}`)) {
      return res.status(400).json({
        success: false,
        error: "This email domain is reserved for demo companies",
      });
    }

    // Check if user already exists
    const existingUser = await User.findOne({ where: { email } });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        error: "User already exists with this email",
      });
    }

    // Create user
    const user = await User.create({
      email,
      password_hash: password, // Will be hashed by the beforeCreate hook
      company_name,
      accounting_method: accounting_method || "accrual",
      fiscal_year_start: fiscal_year_start || "2024-01-01",
      currency: currency || "USD",
      timezone: timezone || "UTC",
    });

    // Generate token
    const token = generateToken(user.id);

    // Return user data (without password)
    res.status(201).json({
      success: true,
      message: "User registered successfully",
      data: {
        user: user.toSafeObject(),
        token,
      },
    });
  } catch (error) {
    console.error("Register error:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

// @desc    Login user
// @route   POST /api/users/login
// @access  Public
const loginUserController = async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        error: "Email and password are required",
      });
    }

    // Check if user exists
    const user = await User.findOne({ where: { email } });
    if (!user) {
      return res.status(401).json({
        success: false,
        error: "Invalid email or password",
      });
    }

    // Check password
    const isPasswordValid = await user.checkPassword(password);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        error: "Invalid email or password",
      });
    }

    // Generate token
    const token = generateToken(user.id);

    res.json({
      success: true,
      message: "Login successful",
      data: {
        user: user.toSafeObject(),
        token,
      },
    });
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

// @desc    Start a demo session with a freshly seeded sample company
// @route   POST /api/v1/users/demo
// @access  Public (rate limited)
const demoLoginController = async (req, res) => {
  if (!DEMO_ENABLED) {
    return res.status(404).json({ success: false, error: "The demo is not enabled on this server" });
  }
  const now = Date.now();
  while (demoLog.length && now - demoLog[0].at > 3_600_000) demoLog.shift();
  const ip = String(req.headers["x-forwarded-for"] || req.ip || "").split(",")[0].trim();
  if (demoLog.length >= DEMO_LIMIT_PER_HOUR || demoLog.filter((d) => d.ip === ip).length >= DEMO_LIMIT_PER_IP_PER_HOUR) {
    return res.status(429).json({
      success: false,
      error: "Too many demo sessions were started recently. Please try again later.",
    });
  }
  demoLog.push({ ip, at: now });

  try {
    await deleteExpiredDemoCompanies(DEMO_TTL_HOURS).catch((error) =>
      console.warn("Demo cleanup failed:", error.message)
    );
    const user = await createDemoCompany();
    res.status(201).json({
      success: true,
      message: "Demo company ready",
      data: { user: { ...user.toSafeObject(), is_demo: true }, token: generateToken(user.id) },
    });
  } catch (error) {
    console.error("Demo login error:", error);
    res.status(500).json({ success: false, error: "Could not start the demo. Please try again." });
  }
};

// @desc    Logout user
// @route   POST /api/users/logout
// @access  Private
const logoutUserController = async (req, res) => {
  try {
    // In a real app, you might blacklist the token here
    // For now, we'll just return success

    res.json({
      success: true,
      message: "Logout successful",
    });
  } catch (error) {
    console.error("Logout error:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

// @desc    Get current user profile
// @route   GET /api/users/me
// @access  Private
const getCurrentUserController = async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id, {
      attributes: { exclude: ["password_hash"] },
    });

    res.json({
      success: true,
      data: { user },
    });
  } catch (error) {
    console.error("Get current user error:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

export {
  demoLoginController,
  registerUserController,
  loginUserController,
  logoutUserController,
  getCurrentUserController
};
