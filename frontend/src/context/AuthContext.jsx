import { createContext, useContext, useMemo, useState } from "react";
import { authService } from "../services/authService.js";

const AuthContext = createContext(null);

function storedUser() {
  try {
    return JSON.parse(localStorage.getItem("kcrpms_user")) || null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(storedUser);

  const login = async (credentials) => {
    const result = await authService.login(credentials);
    const authenticatedUser = result.user || result.data?.user;
    const token = result.token || result.data?.token;
    if (!authenticatedUser?.role || !token)
      throw new Error("The server returned an incomplete login response.");
    localStorage.setItem("kcrpms_token", token);
    localStorage.setItem("kcrpms_user", JSON.stringify(authenticatedUser));
    setUser(authenticatedUser);
    return authenticatedUser;
  };

  const signup = async ({ fullName, email, phone, password, role }) => {
    // Public signup is landlord-only — enforce at the client too,
    // even though the backend also rejects TENANT self-registration.
    if (role !== "LANDLORD") {
      throw new Error("Public signup is for landlords only.");
    }

    const result = await authService.register({
      fullName,
      email,
      phone: phone || null,
      password,
      role: "LANDLORD",
    });

    const authenticatedUser = result.user || result.data?.user || result.data;
    const token = result.token || result.accessToken || result.data?.token;
    if (!authenticatedUser?.role || !token) {
      throw new Error("The server returned an incomplete signup response.");
    }

    localStorage.setItem("kcrpms_token", token);
    localStorage.setItem("kcrpms_user", JSON.stringify(authenticatedUser));
    setUser(authenticatedUser);
    return authenticatedUser;
  };

  const acceptInvite = async ({ token, password }) => {
    const result = await authService.acceptInvite({ token, password });
    const authenticatedUser = result.user || result.data?.user;
    const accessToken = result.token || result.data?.token;
    if (!authenticatedUser?.role || !accessToken) {
      throw new Error("The server returned an incomplete invite response.");
    }
    localStorage.setItem("kcrpms_token", accessToken);
    localStorage.setItem("kcrpms_user", JSON.stringify(authenticatedUser));
    setUser(authenticatedUser);
    return authenticatedUser;
  };

  const startPreview = (role) => {
    const previewUser =
      role === "LANDLORD"
        ? {
            name: "Amina Mwangi",
            role,
            email: "amina@example.com",
            phone: "+254 7XX XXX XXX",
            status: "Active",
            preview: true,
          }
        : {
            name: "Brian Otieno",
            role,
            email: "brian@example.com",
            phone: "+254 7XX XXX XXX",
            status: "Active",
            preview: true,
          };
    localStorage.setItem("kcrpms_user", JSON.stringify(previewUser));
    localStorage.setItem("kcrpms_token", "preview-session");
    setUser(previewUser);
    return previewUser;
  };

  const logout = () => {
    authService.logout();
    setUser(null);
  };

  const value = useMemo(
    () => ({ user, login, signup, acceptInvite, logout, startPreview }),
    [user],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
