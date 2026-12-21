import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import PageLoader from '../common/PageLoader';

interface ProtectedDashboardRouteProps {
  children: ReactNode;
}

export default function ProtectedDashboardRoute({ children }: ProtectedDashboardRouteProps) {
  const { user, organization, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <PageLoader />;
  }

  if (!user) {
    return <Navigate to="/auth/login" replace state={{ from: location.pathname + location.search }} />;
  }

  if (!organization) {
    return <Navigate to="/onboarding" replace />;
  }

  return children;
}
