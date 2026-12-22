const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:5000/api/v1";

async function request(path, options = {}) {
  const token = localStorage.getItem("kcrpms_token");
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

  // 204 No Content — no JSON body to parse
  if (response.status === 204) return null;

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(
      data.message || "The request could not be completed.",
    );
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

export const api = {
  get: (path) => request(path),
  post: (path, body) =>
    request(path, { method: "POST", body: JSON.stringify(body) }),
  put: (path, body) =>
    request(path, { method: "PUT", body: JSON.stringify(body) }),
  patch: (path, body) =>
    request(path, { method: "PATCH", body: JSON.stringify(body || {}) }),
  delete: (path) => request(path, { method: "DELETE" }),
};

export const apiConfig = {
  baseUrl: API_BASE_URL,
  endpoints: {
    /* ============================================================ */
    /* AUTH                                                          */
    /* ============================================================ */
    register: "/auth/register", // POST   { fullName, email, phone?, password, role: 'LANDLORD' }
    login: "/auth/login", // POST   { email, password }
    acceptInvite: "/auth/accept-invite", // POST   { token, password }
    refresh: "/auth/refresh", // POST   { refreshToken }
    logout: "/auth/logout", // POST   (no body)
    me: "/auth/me", // GET    current user

    /* ============================================================ */
    /* USERS                                                         */
    /* ============================================================ */
    users: "/users", // GET    ?role=&status=&search=&page=&limit=
    userById: (id) => `/users/${id}`, // GET / PATCH / DELETE
    userStatus: (id) => `/users/${id}/status`, // PATCH { accountStatus }

    /* ============================================================ */
    /* TENANTS (landlord-managed)                                    */
    /* ============================================================ */
    tenants: "/tenants", // GET    ?status=
    inviteTenant: "/tenants/invite", // POST   { fullName, email, phone? }
    resendInvite: (id) => `/tenants/${id}/resend-invite`, // POST
    assignTenantUnit: (id) => `/tenants/${id}/assign-unit`, // PATCH { unitId | null }

    /* ============================================================ */
    /* PROPERTIES                                                    */
    /* ============================================================ */
    properties: "/properties", // GET / POST
    propertyById: (id) => `/properties/${id}`, // GET / PATCH / DELETE
    propertyUnits: (id) => `/properties/${id}/units`, // GET

    /* ============================================================ */
    /* UNITS                                                         */
    /* ============================================================ */
    units: "/units", // GET ?propertyId=&status=&type=&search=&page=&limit=
    availableUnits: "/units/available", // GET ?propertyId=&minRent=&maxRent=
    unitById: (id) => `/units/${id}`, // GET / PATCH / DELETE
    unitStatus: (id) => `/units/${id}/status`, // PATCH { status }

    /* ============================================================ */
    /* TENANCY REQUESTS                                              */
    /* ============================================================ */
    tenancyRequests: "/tenancy-requests", // GET ?status=&unitId=&tenantId= / POST
    tenancyRequestById: (id) => `/tenancy-requests/${id}`, // GET
    approveRequest: (id) => `/tenancy-requests/${id}/approve`, // PATCH { endDate, securityDepositAmount? }
    rejectRequest: (id) => `/tenancy-requests/${id}/reject`, // PATCH { reason? }

    /* ============================================================ */
    /* LEASES                                                        */
    /* ============================================================ */
    leases: "/leases", // GET ?status=&unitId=&tenantId= / POST
    leaseById: (id) => `/leases/${id}`, // GET / PATCH
    terminateLease: (id) => `/leases/${id}/terminate`, // PATCH { reason? }
    renewLease: (id) => `/leases/${id}/renew`, // POST  { startDate?, endDate, monthlyRent? }

    /* ============================================================ */
    /* RENT CHARGES                                                  */
    /* ============================================================ */
    rentCharges: "/rent-charges", // GET ?leaseId=&status=&from=&to= / POST
    rentChargeById: (id) => `/rent-charges/${id}`, // GET / DELETE
    chargesByLease: (leaseId) => `/rent-charges/leases/${leaseId}`, // GET

    /* ============================================================ */
    /* PAYMENTS                                                      */
    /* ============================================================ */
    payments: "/payments", // GET ?leaseId=&status=&method=&from=&to= / POST
    paymentById: (id) => `/payments/${id}`, // GET
    allocatePayment: (id) => `/payments/${id}/allocate`, // POST { allocations: [{ chargeId, amount }] }
    reversePayment: (id) => `/payments/${id}/reverse`, // POST { reason? }
    leaseBalance: (leaseId) => `/payments/leases/${leaseId}/balance`, // GET

    /* ============================================================ */
    /* DEPOSITS                                                      */
    /* ============================================================ */
    deposits: "/deposits", // GET ?leaseId=&status=
    depositById: (id) => `/deposits/${id}`, // GET
    depositBalance: (id) => `/deposits/${id}/balance`, // GET
    depositByLease: (leaseId) => `/deposits/by-lease/${leaseId}`, // GET
    createDeposit: "/deposits", // POST { leaseId, requiredAmount }
    depositTransaction: (id) => `/deposits/${id}/transactions`, // POST { type, amount, date?, reference?, notes? }

    /* ============================================================ */
    /* MAINTENANCE                                                   */
    /* ============================================================ */
    maintenance: "/maintenance", // GET ?status=&priority=&unitId= / POST
    maintenanceById: (id) => `/maintenance/${id}`, // GET
    assignMaintenance: (id) => `/maintenance/${id}/assign`, // PATCH { assignedTo }
    completeMaintenance: (id) => `/maintenance/${id}/complete`, // PATCH { resolutionNotes? }
    rejectMaintenance: (id) => `/maintenance/${id}/reject`, // PATCH { reason? }

    /* ============================================================ */
    /* NOTIFICATIONS                                                 */
    /* ============================================================ */
    notifications: "/notifications", // GET ?unread=true&type=&page=&limit=
    unreadCount: "/notifications/unread-count", // GET
    notificationById: (id) => `/notifications/${id}`, // GET / DELETE
    markNotificationRead: (id) => `/notifications/${id}/read`, // PATCH
    markAllRead: "/notifications/read-all", // PATCH
    clearRead: "/notifications", // DELETE (clears read notifications)

    /* ============================================================ */
    /* DASHBOARD                                                     */
    /* ============================================================ */
    dashboard: "/dashboard", // GET (role-aware response)

    /* ============================================================ */
    /* AUDIT LOGS (landlord only)                                    */
    /* ============================================================ */
    auditLogs: "/audit-logs", // GET ?action=&tableAffected=&recordId=&from=&to=&page=&limit=
    auditLogById: (id) => `/audit-logs/${id}`, // GET
    auditSummary: "/audit-logs/summary", // GET ?from=&to=

    /* ============================================================ */
    /* PROFILE (uses /auth/me + /users/:id)                          */
    /* ============================================================ */
    profile: "/auth/me", // GET current user
    /* ============================================================ */
    /* MPESA (tenant-initiated payments)                             */
    /* ============================================================ */
    mpesaStkPush: "/mpesa/stkpush", // POST   { amount, phone } — TENANT only
    mpesaStatus: (paymentId) => `/mpesa/status/${paymentId}`, // GET  poll a payment's M-Pesa status
  },
};
