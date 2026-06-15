import React from "react";
import { User } from "firebase/auth";
import { LogIn, LogOut, CheckSquare } from "lucide-react";
import { loginWithGoogle, logout } from "../firebase";

interface HeaderProps {
  user: User | null;
  loading: boolean;
}

export const Header: React.FC<HeaderProps> = ({ user, loading }) => {
  const handleLogin = async () => {
    try {
      await loginWithGoogle();
    } catch (err) {
      console.error("Failed to sign in: ", err);
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
    } catch (err) {
      console.error("Failed to sign out: ", err);
    }
  };

  return (
    <header className="sticky top-0 z-50 w-full border-b border-gray-200 bg-white/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
        <a
          href="#/"
          className="flex items-center gap-2.5 transition active:scale-98"
          id="nav-logo"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-purple-600 text-white shadow-sm">
            <CheckSquare className="h-5 w-5" />
          </div>
          <span className="font-display text-lg font-semibold tracking-tight text-neutral-950">
            Signup Sheets
          </span>
        </a>

        <div className="flex items-center gap-3">
          {loading ? (
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-neutral-300 border-t-neutral-800" />
          ) : user ? (
            <div className="flex items-center gap-3">
              <div className="hidden text-right sm:block">
                <p className="text-xs font-semibold text-neutral-800 leading-none">
                  {user.displayName}
                </p>
                <p className="text-[10px] text-neutral-500 mt-0.5">
                  {user.email}
                </p>
              </div>
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || "Avatar"}
                  referrerPolicy="no-referrer"
                  className="h-8 w-8 rounded-full border border-neutral-200 object-cover"
                />
              ) : (
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-neutral-100 text-xs font-bold text-neutral-700 border border-neutral-200">
                  {user.displayName?.charAt(0) || user.email?.charAt(0) || "?"}
                </div>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-neutral-200 bg-white px-2.5 text-xs font-medium text-neutral-600 shadow-xs hover:bg-neutral-50 hover:text-neutral-900 transition-colors focus:outline-hidden"
                id="btn-signout"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden xs:inline">Sign Out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleLogin}
              className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-neutral-900 px-4 text-xs font-medium text-white shadow-xs hover:bg-neutral-800 transition focus:outline-hidden active:scale-98"
              id="btn-signin-google"
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign in with Google
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
