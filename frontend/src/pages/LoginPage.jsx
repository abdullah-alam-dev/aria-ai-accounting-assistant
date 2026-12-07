import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Mail, Lock, AlertCircle, Sparkles } from 'lucide-react';
import axios from 'axios';
import AuthShowcase from '../components/auth/AuthShowcase';
import { HOME_PATH, saveSession } from '../lib/session';

const LoginPage = () => {
  const [formData, setFormData] = useState({
    email: '',
    password: ''
  });
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [isStartingDemo, setIsStartingDemo] = useState(false);
  const navigate = useNavigate();

  // One click: the server creates a private sample company and signs you in
  const startDemo = async () => {
    setError('');
    setIsStartingDemo(true);
    try {
      const response = await axios.post(`${import.meta.env.VITE_BASE_URL}/users/demo`, {}, { timeout: 30000 });
      saveSession(response.data.data);
      navigate(HOME_PATH);
    } catch (error) {
      setError(error.response?.data?.error || 'Could not start the demo. Please try again.');
    } finally {
      setIsStartingDemo(false);
    }
  };

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    });
    if (error) setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      const response = await axios.post(
        `${import.meta.env.VITE_BASE_URL}/users/login`,
        formData,
        {
          headers: {
            'Content-Type': 'application/json',
          },
          timeout: 10000,
        }
      );

      if (response.data.success) {
        saveSession(response.data.data);
        navigate(HOME_PATH);
      } else {
        setError(response.data.error || 'Login failed. Please try again.');
      }

    } catch (error) {
      if (error.response) {
        const serverError = error.response.data;
        if (error.response.status === 401) {
          setError('Invalid email or password. Please try again.');
        } else {
          setError(serverError.error || `Login failed: ${error.response.status}`);
        }
      } else if (error.request) {
        setError('Unable to connect to server. Please check your internet connection.');
      } else if (error.code === 'ECONNABORTED') {
        setError('Request timeout. Please try again.');
      } else {
        setError('An unexpected error occurred. Please try again.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const validateForm = () => {
    const errors = [];
    if (!formData.email) {
      errors.push('Email is required');
    } else if (!/\S+@\S+\.\S+/.test(formData.email)) {
      errors.push('Email is invalid');
    }
    if (!formData.password) {
      errors.push('Password is required');
    }
    return errors;
  };

  const enhancedHandleSubmit = async (e) => {
    e.preventDefault();
    const validationErrors = validateForm();
    if (validationErrors.length > 0) {
      setError(validationErrors[0]);
      return;
    }
    await handleSubmit(e);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 font-montserrat flex items-center justify-center">
      <div className="w-full max-w-8xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 bg-white rounded-none shadow-xl overflow-hidden min-h-[641px]">
          
          <AuthShowcase />

          {/* Right Side - Login Form - Full width on small/tablet, 5 columns on large screens */}
          <div className="col-span-1 lg:col-span-5 flex items-center justify-center p-4 lg:p-4">
            <div className="w-full max-w-sm mx-auto">
              <div className="text-center mb-6">
                <h2 className="text-xl font-bold text-gray-900">Welcome to Aria</h2>
                <p className="text-gray-600 text-sm mt-1">Your AI accounting assistant</p>
              </div>

              {/* One-click demo */}
              <button
                type="button"
                onClick={startDemo}
                disabled={isStartingDemo}
                className="mb-2 flex w-full items-center justify-center gap-2 rounded-sm bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-95 disabled:cursor-wait disabled:opacity-70"
              >
                {isStartingDemo ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    Preparing your demo company…
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Try Aria with a demo company
                  </>
                )}
              </button>
              <p className="mb-4 text-center text-xs text-gray-500">
                No sign-up needed: you get your own private sample company with a few months of invoices, payments and expenses.
              </p>

              <div className="relative my-4">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-gray-300"></div>
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-white px-2 text-gray-500">or sign in to your account</span>
                </div>
              </div>

              {/* Error Message */}
              {error && (
                <div className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-sm mb-4 flex items-center text-sm">
                  <AlertCircle className="w-4 h-4 mr-2 flex-shrink-0" />
                  {error}
                </div>
              )}

              <form onSubmit={enhancedHandleSubmit} className="space-y-4">
                {/* Email Field */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
                    <input
                      type="email"
                      name="email"
                      value={formData.email}
                      onChange={handleChange}
                      className="w-full pl-10 pr-3 py-2 border border-gray-300 rounded-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm transition-colors cursor-text"
                      placeholder="your@company.com"
                      required
                    />
                  </div>
                </div>

                {/* Password Field */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
                    <input
                      type={showPassword ? "text" : "password"}
                      name="password"
                      value={formData.password}
                      onChange={handleChange}
                      className="w-full pl-10 pr-10 py-2 border border-gray-300 rounded-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm transition-colors cursor-text"
                      placeholder="Enter your password"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Submit Button */}
                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full bg-blue-600 text-white py-2.5 px-4 rounded-sm font-semibold text-sm hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center shadow-sm cursor-pointer"
                >
                  {isLoading ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin mr-2"></div>
                      Signing In...
                    </>
                  ) : (
                    'Sign In to Account'
                  )}
                </button>

                {/* Divider */}
                <div className="relative my-4">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-gray-300"></div>
                  </div>
                  <div className="relative flex justify-center text-xs">
                    <span className="px-2 bg-white text-gray-500">New to Aria?</span>
                  </div>
                </div>

                {/* Create Account Link */}
                <div className="text-center">
                  <Link 
                    to="/register" 
                    className="inline-flex items-center justify-center w-full bg-white border border-gray-300 text-gray-700 py-2.5 px-4 rounded-sm font-semibold text-sm hover:bg-gray-50 transition-colors shadow-sm cursor-pointer"
                  >
                    Create New Account
                  </Link>
                </div>
              </form>

                          </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;