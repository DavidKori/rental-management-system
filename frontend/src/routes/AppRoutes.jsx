import { Navigate, Route, Routes } from "react-router-dom";
import { DashboardProvider } from "../context/DashboardContext.jsx"; // ← NEW

import LandingPage from "../pages/LandingPage.jsx";
import LoginPage from "../pages/LoginPage.jsx";
import SignupPage from "../pages/SignupPage.jsx"; // ← NEW
import ProtectedRoute from "./ProtectedRoute.jsx";
import LandlordDashboard from "../pages/landlord/LandlordDashboard.jsx";
import Properties from "../pages/landlord/Properties.jsx";
import RentalUnits from "../pages/landlord/RentalUnits.jsx";
import Tenants from "../pages/landlord/Tenants.jsx";
import Leases from "../pages/landlord/Leases.jsx";
import RentPayments from "../pages/landlord/RentPayments.jsx";
import MaintenanceRequests from "../pages/landlord/MaintenanceRequests.jsx";
import LandlordProfile from "../pages/landlord/LandlordProfile.jsx";
import TenantDashboard from "../pages/tenant/TenantDashboard.jsx";
import MyTenancy from "../pages/tenant/MyTenancy.jsx";
import LeaseDetails from "../pages/tenant/LeaseDetails.jsx";
import TenantPayments from "../pages/tenant/TenantPayments.jsx";
import PaymentHistory from "../pages/tenant/PaymentHistory.jsx";
import TenantMaintenance from "../pages/tenant/TenantMaintenance.jsx";
import TenantProfile from "../pages/tenant/TenantProfile.jsx";
import AcceptInvitePage from "../pages/AcceptInvitePage.jsx";
import Notifications from "../pages/Notifications.jsx";
import AvailableUnits from "../pages/tenant/AvailableUnits.jsx";

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} /> {/* ← NEW */}
      <Route path="/accept-invite" element={<AcceptInvitePage />} />
      <Route element={<ProtectedRoute role="LANDLORD" />}>
        <Route element={<DashboardProvider />}>
          <Route path="/landlord/dashboard" element={<LandlordDashboard />} />
          <Route path="/landlord/properties" element={<Properties />} />
          <Route path="/landlord/units" element={<RentalUnits />} />
          <Route path="/landlord/tenants" element={<Tenants />} />
          <Route path="/landlord/leases" element={<Leases />} />
          <Route path="/landlord/payments" element={<RentPayments />} />
          <Route path="/landlord/notifications" element={<Notifications />} />

          <Route
            path="/landlord/maintenance"
            element={<MaintenanceRequests />}
          />
          <Route path="/landlord/profile" element={<LandlordProfile />} />
        </Route>
      </Route>
      <Route element={<ProtectedRoute role="TENANT" />}>
        <Route path="/tenant/dashboard" element={<TenantDashboard />} />
        <Route path="/tenant/tenancy" element={<MyTenancy />} />
        <Route path="/tenant/lease" element={<LeaseDetails />} />
        <Route path="/tenant/payments" element={<TenantPayments />} />
        <Route path="/tenant/payment-history" element={<PaymentHistory />} />
        <Route path="/tenant/maintenance" element={<TenantMaintenance />} />
        <Route path="/tenant/profile" element={<TenantProfile />} />
        <Route path="/tenant/notifications" element={<Notifications />} />
        <Route path="/tenant/available-units" element={<AvailableUnits />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
