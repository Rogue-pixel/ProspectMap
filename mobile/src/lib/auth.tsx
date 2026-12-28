import React, { createContext, useContext, useEffect, useState } from 'react';
import { loginRequest, setOnAuthExpired } from './api';
import { clearTokens, getAccessToken, getRefreshToken } from './storage';

type AuthContextValue = {
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [isLoading, setIsLoading] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [access, refresh] = await Promise.all([
          getAccessToken(),
          getRefreshToken(),
        ]);
        if (active) setIsAuthenticated(Boolean(access || refresh));
      } finally {
        if (active) setIsLoading(false);
      }
    })();

    setOnAuthExpired(() => setIsAuthenticated(false));
    return () => {
      active = false;
      setOnAuthExpired(null);
    };
  }, []);

  const login = async (username: string, password: string) => {
    await loginRequest(username, password);
    setIsAuthenticated(true);
  };

  const logout = async () => {
    await clearTokens();
    setIsAuthenticated(false);
  };

  return (
    <AuthContext.Provider value={{ isLoading, isAuthenticated, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}