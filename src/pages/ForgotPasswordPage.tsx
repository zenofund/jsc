import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Mail } from 'lucide-react';

export function ForgotPasswordPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900 px-4">
      <div className="max-w-md w-full bg-white dark:bg-gray-800 rounded-lg shadow-md p-8">
        <div className="flex justify-center mb-6">
          <div className="w-16 h-16 bg-[#008000] rounded-full flex items-center justify-center">
            <Mail className="w-8 h-8 text-white" />
          </div>
        </div>
        <h1 className="text-center text-gray-900 dark:text-white mb-2">Password Reset Unavailable</h1>
        <p className="text-center text-gray-600 dark:text-gray-400 mb-6">
          Email-based password resets are currently disabled. Please contact your system administrator for help accessing your account.
        </p>
        <Link
          to="/login"
          className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-[#008000] text-white rounded hover:bg-[#006600] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Login
        </Link>
      </div>
    </div>
  );
}
