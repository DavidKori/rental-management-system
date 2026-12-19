// services/authService.js
import { api, apiConfig } from "./api.js";

export const authService = {
  /* ================================================================ */
  /* POST /api/v1/auth/register        — public, LANDLORD only        */
  /* Normalizes backend response to { user, token, refreshToken }     */
  /* ================================================================ */
  async register(payload) {
    const res = await api.post(apiConfig.endpoints.register, {
      fullName: payload.fullName,
      email: payload.email,
      phone: payload.phone ?? null,
      password: payload.password,
      role: payload.role || "LANDLORD",
    });
    return {
      user: res.data,
      token: res.accessToken,
      refreshToken: res.refreshToken,
    };
  },

  /* ================================================================ */
  /* POST /api/v1/auth/login                                          */
  /* Normalizes backend response to { user, token, refreshToken }     */
  /* ================================================================ */
  async login(credentials) {
    const res = await api.post(apiConfig.endpoints.login, credentials);
    return {
      user: res.data,
      token: res.accessToken,
      refreshToken: res.refreshToken,
    };
  },

  /* ================================================================ */
  /* POST /api/v1/auth/accept-invite    — public (token proves user)  */
  /* Used when a tenant opens their emailed invite link.              */
  /* ================================================================ */
  async acceptInvite({ token, password }) {
    const res = await api.post(apiConfig.endpoints.acceptInvite, {
      token,
      password,
    });
    return {
      user: res.data,
      token: res.accessToken,
      refreshToken: res.refreshToken,
    };
  },

  /* ================================================================ */
  /* POST /api/v1/auth/refresh                                        */
  /* Exchanges a refresh token for a new access token.                */
  /* ================================================================ */
  async refresh(refreshToken) {
    const res = await api.post(apiConfig.endpoints.refresh, { refreshToken });
    return { token: res.accessToken };
  },

  /* ================================================================ */
  /* GET /api/v1/auth/me                                              */
  /* Returns the current authenticated user (requires access token).  */
  /* ================================================================ */
  async me() {
    const res = await api.get(apiConfig.endpoints.me);
    return res.data;
  },

  /* ================================================================ */
  /* POST /api/v1/auth/logout                                         */
  /* Backend is stateless — this just clears local storage.           */
  /* ================================================================ */
  logout() {
    localStorage.removeItem("kcrpms_token");
    localStorage.removeItem("kcrpms_user");
  },

  /* ================================================================ */
  /* Convenience getters used by other modules                        */
  /* ================================================================ */
  getToken() {
    return localStorage.getItem("kcrpms_token");
  },

  getUser() {
    try {
      return JSON.parse(localStorage.getItem("kcrpms_user")) || null;
    } catch {
      return null;
    }
  },
};
