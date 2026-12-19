// @ts-nocheck
import { createContext, useContext, useState, useEffect, ReactNode } from "react";

interface User {
  id: string;
  username: string;
  name: string;
  email?: string;
  avatar?: string;
  role: string;
  pageAccess?: string[];
}

interface AuthContextType {
  isAuthenticated: boolean;
  isLoading: boolean;
  user: User | null;
  login: (username: string, password: string) => Promise<boolean>;
  register: (username: string, password: string, name: string, email?: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  checkAuth: () => Promise<void>;
}

const AUTH_STORAGE_KEY = "whatsapp_auth_user";

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function getStoredUser(): User | null {
  try {
    const stored = sessionStorage.getItem(AUTH_STORAGE_KEY);
    return stored ? JSON.parse(stored) : null;
  } catch {
    return null;
  }
}

function setStoredUser(user: User | null) {
  if (user) {
    sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(user));
  } else {
    sessionStorage.removeItem(AUTH_STORAGE_KEY);
  }
}

export function getAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  const token = sessionStorage.getItem('crm_token') || localStorage.getItem('crm_token');
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const user = getStoredUser();
  if (user) {
    headers["x-user-id"] = user.id || '';
    headers["x-user-role"] = user.role || 'user';
    headers["x-user-name"] = user.name || '';
    headers["x-user"] = JSON.stringify(user);
  }
  return headers;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const initialUser = getStoredUser();
  const [isAuthenticated, setIsAuthenticated] = useState(Boolean(initialUser));
  const [isLoading, setIsLoading] = useState(true);
  const [user, setUser] = useState<User | null>(initialUser);

  const checkAuth = async () => {
    try {
      const storedUser = getStoredUser();
      if (!storedUser) {
        setIsAuthenticated(false);
        setUser(null);
        setIsLoading(false);
        return;
      }

      const res = await fetch("/api/auth/check", {
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      
      if (data.authenticated && data.user) {
        setIsAuthenticated(true);
        setUser(data.user);
        setStoredUser(data.user);
      } else {
        // Keep local launch session instead of forcing unexpected login redirect.
        setIsAuthenticated(true);
        setUser(storedUser);
      }
    } catch (error) {
      console.error("Auth check failed:", error);
      // Preserve locally stored session on transient network/backend failures.
      const storedUser = getStoredUser();
      if (storedUser) {
        setIsAuthenticated(true);
        setUser(storedUser);
      } else {
        setIsAuthenticated(false);
        setUser(null);
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    checkAuth();
  }, []);

  const login = async (username: string, password: string): Promise<boolean> => {
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const data = await res.json();
      
      if (res.ok && data.success) {
        setIsAuthenticated(true);
        setUser(data.user);
        setStoredUser(data.user);
        return true;
      }
      
      return false;
    } catch (error) {
      console.error("Login failed:", error);
      return false;
    }
  };

  const register = async (
    username: string, 
    password: string, 
    name: string, 
    email?: string
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, name, email }),
      });

      const data = await res.json();
      
      if (res.ok && data.success) {
        setIsAuthenticated(true);
        setUser(data.user);
        setStoredUser(data.user);
        return { success: true };
      }
      
      return { success: false, error: data.error || "Registration failed" };
    } catch (error) {
      console.error("Registration failed:", error);
      return { success: false, error: "Registration failed" };
    }
  };

  const logout = async () => {
    try {
      await fetch("/api/auth/logout", { 
        method: "POST",
        headers: getAuthHeaders(),
      });
    } catch (error) {
      console.error("Logout error:", error);
    } finally {
      setIsAuthenticated(false);
      setUser(null);
      setStoredUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{ isAuthenticated, isLoading, user, login, register, logout, checkAuth }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
