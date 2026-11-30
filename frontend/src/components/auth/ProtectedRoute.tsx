import React, { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { AUTH_EXPIRED_EVENT, AuthService } from '../../services/AuthService';
import { PageLoader } from '../common/PageLoader';

interface ProtectedRouteProps {
  children: React.ReactElement;
  allowedRoles?: string[];
  redirectTo?: string;
}

const DEFAULT_ALLOWED_ROLES = ['SUPER_ADMIN'];

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  children,
  allowedRoles = DEFAULT_ALLOWED_ROLES,
  redirectTo = '/admin/login',
}) => {
  const location = useLocation();
  const rolesKey = allowedRoles.join(',');
  const [status, setStatus] = useState<'checking' | 'authorized' | 'unauthorized'>(() =>
    AuthService.getToken() ? 'checking' : 'unauthorized'
  );

  useEffect(() => {
    let active = true;
    const targetRoles = rolesKey.split(',').filter(Boolean);

    const validate = async () => {
      if (!AuthService.getToken()) {
        if (active) setStatus('unauthorized');
        return;
      }

      const user = await AuthService.verifySession(targetRoles);
      if (!active) return;
      setStatus(user ? 'authorized' : 'unauthorized');
    };

    validate();

    const handleExpired = () => {
      if (active) setStatus('unauthorized');
    };

    window.addEventListener(AUTH_EXPIRED_EVENT, handleExpired);
    return () => {
      active = false;
      window.removeEventListener(AUTH_EXPIRED_EVENT, handleExpired);
    };
  }, [rolesKey, location.pathname]);

  if (status === 'checking') {
    return <PageLoader label="Verifying Super Admin Credentials..." />;
  }

  if (status === 'unauthorized') {
    return (
      <Navigate
        to={redirectTo}
        state={{ from: `${location.pathname}${location.search}` }}
        replace
      />
    );
  }

  return children;
};

export default ProtectedRoute;
