import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { StoreProvider } from './providers/StoreProvider';
import { CartProvider } from './providers/CartProvider';
import { AuthProvider } from './providers/AuthProvider';
import { CustomerLayout } from './components/layout/CustomerLayout';
import { HomePage } from './features/home/HomePage';
import { MenuPage } from './features/menu/MenuPage';
import { CheckoutPage } from './features/checkout/CheckoutPage';
import { OrderTrackPage } from './features/orders/OrderTrackPage';
import { GroupMealsPage } from './features/reservations/GroupMealsPage';
import { PartyPlattersPage } from './features/party-platters/PartyPlattersPage';
import { DrinkStationPage } from './features/drink-station/DrinkStationPage';
import { ReviewsPage } from './features/reviews/ReviewsPage';
import { AdminLayout } from './features/admin/AdminLayout';
import { AdminOverviewPage } from './features/admin/AdminOverviewPage';
import { AdminOrdersPage } from './features/admin/AdminOrdersPage';
import { AdminMenuPage } from './features/admin/AdminMenuPage';
import {
  AdminCategoriesPage,
  AdminCustomersPage,
  AdminInquiriesPage,
  AdminPaymentsPage,
  AdminPlattersPage,
  AdminReservationsPage,
} from './features/admin/AdminOperationsPages';
import { AdminSettingsPage } from './features/admin/AdminSettingsPage';
import { AdminUsersPage } from './features/admin/AdminUsersPage';
import { AdminRiderTrackingPage } from './features/admin/AdminRiderTrackingPage';
import { RiderPortalPage } from './features/rider/RiderPortalPage';
import { LoginPage } from './features/auth/LoginPage';
import { RequireRole } from './components/auth/RequireRole';
import { DemoPreviewModal } from './components/ui/DemoPreviewModal';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <StoreProvider>
          <CartProvider>
            <Toaster position="top-right" richColors />
            <DemoPreviewModal />
            <Routes>
              {/* Customer-Facing Storefront */}
              <Route element={<CustomerLayout />}>
                <Route path="/" element={<HomePage />} />
                <Route path="/menu" element={<MenuPage />} />
                <Route path="/group-meals" element={<GroupMealsPage />} />
                <Route path="/party-platters" element={<PartyPlattersPage />} />
                <Route path="/drink-station" element={<DrinkStationPage />} />
                <Route path="/reviews" element={<ReviewsPage />} />
                <Route path="/checkout" element={<CheckoutPage />} />
                <Route path="/track" element={<OrderTrackPage />} />
                <Route path="/track/:reference" element={<OrderTrackPage />} />
              </Route>

              {/* Unified sign-in for Admin, Staff, Rider, and Customer accounts */}
              <Route path="/login" element={<LoginPage />} />

              {/* Separate Authenticated Admin Dashboard */}
              <Route
                path="/admin"
                element={
                  <RequireRole allow={['admin', 'staff']}>
                    <AdminLayout />
                  </RequireRole>
                }
              >
                <Route index element={<AdminOverviewPage mode="overview" />} />
                <Route path="orders" element={<AdminOrdersPage />} />
                <Route path="menu" element={<AdminMenuPage />} />
                <Route path="categories" element={<AdminCategoriesPage />} />
                <Route path="platters" element={<AdminPlattersPage />} />
                <Route path="reservations" element={<AdminReservationsPage />} />
                <Route path="inquiries" element={<AdminInquiriesPage />} />
                <Route path="customers" element={<AdminCustomersPage />} />
                <Route path="users" element={<AdminUsersPage />} />
                <Route path="riders" element={<Navigate to="/admin/users" replace />} />
                <Route path="rider-tracking" element={<AdminRiderTrackingPage />} />
                <Route path="payments" element={<AdminPaymentsPage />} />
                <Route path="settings" element={<AdminSettingsPage />} />
                <Route path="reports" element={<AdminOverviewPage mode="reports" />} />
              </Route>

              {/* Separate Authenticated Delivery Rider Portal */}
              <Route
                path="/rider"
                element={
                  <RequireRole allow={['admin', 'staff', 'rider']}>
                    <RiderPortalPage />
                  </RequireRole>
                }
              />


              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </CartProvider>
        </StoreProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
