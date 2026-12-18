import React, { Suspense, useState, useEffect, useRef, useCallback } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import {
  AlertTriangle,
  Wifi,
  WifiOff,
  Bus,
  Lock,
  Mail,
  KeyRound,
  UserCheck,
  AlertOctagon,
  Check,
  Server,
  QrCode,
} from 'lucide-react';
import { checkBatteryOptimizations, requestBatteryExemption } from './services/batteryOptimization';
import { trackingDaemon, TrackingDaemonState } from './services/trackingDaemon';
import {
  DriverTelemetry,
  isNativeAndroidPlatform,
  LocationReadinessStatus,
} from './services/nativeBridge';
import {
  triggerLightTap,
  triggerMediumImpact,
  triggerSuccessHaptic,
  triggerWarningHaptic,
} from './services/haptics';
import { AuthService, AuthSession, DelegationActiveStatus } from './services/auth';
import { ConsoleCard } from './components/console/ConsoleCard';
import { DriverHeader } from './components/console/DriverHeader';
import { ShiftControlCard } from './components/console/ShiftControlCard';
import { RouteWindowCard } from './components/console/RouteWindowCard';
import { PassengerLoadCard } from './components/console/PassengerLoadCard';
import { TelematicsCard } from './components/console/TelematicsCard';
import { ActiveSosCard, SosConfirmModal, SosTriggerCard } from './components/console/SosCard';
import { ServerConfigModal } from './components/console/ServerConfigModal';
import { GpsReadinessBanner } from './components/console/GpsReadinessBanner';
import { RouteManifest } from './types/route';
import { ENDPOINTS, getApiBaseUrl } from './config/api';

const DelegateShiftModal = React.lazy(() =>
  import('./components/DelegateShiftModal').then((m) => ({ default: m.DelegateShiftModal }))
);
const RouteConfigModal = React.lazy(() =>
  import('./components/RouteConfigModal').then((m) => ({ default: m.RouteConfigModal }))
);
import {
  SosService,
  PassengerBand,
  SosReason,
  SosIncidentRecord,
  getBandForPassengerCount,
} from './services/sos';

function extractDelegationTicket(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('ATS:DELEGATE:')) {
    return trimmed.slice('ATS:DELEGATE:'.length).trim() || null;
  }
  try {
    const parsed = new URL(trimmed);
    const ticket = parsed.searchParams.get('ticket');
    if (ticket) return ticket.trim();
  } catch {
    // Plain ticket ID entered directly
  }
  return trimmed;
}

export const App: React.FC = () => {
  // Session State
  const [session, setSession] = useState<AuthSession | null>(() => AuthService.getSession());

  // Login Form State
  const [loginEmail, setLoginEmail] = useState<string>('');
  const [loginPassword, setLoginPassword] = useState<string>('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);

  // Tracking Daemon State
  const [daemonState, setDaemonState] = useState<TrackingDaemonState>(trackingDaemon.getState());
  const [batteryStatus, setBatteryStatus] = useState<string>('Exemption Ready');
  const [locationReadiness, setLocationReadiness] = useState<LocationReadinessStatus | null>(null);
  const [passengerCount, setPassengerCount] = useState<number>(38);

  // SOS Breakdown & Press-and-Hold State (Sprint 9 Requirement)
  const [isHoldingSos, setIsHoldingSos] = useState<boolean>(false);
  const [sosHoldProgress, setSosHoldProgress] = useState<number>(0); // 0 - 100%
  const [isSosModalOpen, setIsSosModalOpen] = useState<boolean>(false);
  const [selectedBand, setSelectedBand] = useState<PassengerBand>('BAND_C_30_TO_50');
  const [selectedReason, setSelectedReason] = useState<SosReason>('MECHANICAL_BREAKDOWN');
  const [sosNotes, setSosNotes] = useState<string>('');
  const [isSubmittingSos, setIsSubmittingSos] = useState<boolean>(false);
  const [activeIncident, setActiveIncident] = useState<SosIncidentRecord | null>(() =>
    SosService.getStoredActiveIncident(session?.user?.assignedBusId)
  );
  const [sosElapsedSeconds, setSosElapsedSeconds] = useState<number>(0);
  const [shiftDurationSeconds, setShiftDurationSeconds] = useState<number>(0);

  // Dynamic Route Manifest & APSRTC Stop Sequence State
  const [routeManifest, setRouteManifest] = useState<RouteManifest | null>(null);
  const [activeStopIndex, setActiveStopIndex] = useState<number>(0);
  const [loadingManifest, setLoadingManifest] = useState<boolean>(false);

  // Ephemeral Shift Delegation State (Sprint 17)
  const [isDelegateModalOpen, setIsDelegateModalOpen] = useState<boolean>(false);
  const [isRouteModalOpen, setIsRouteModalOpen] = useState<boolean>(false);
  const [isServerModalOpen, setIsServerModalOpen] = useState<boolean>(false);
  const [activeApiUrl, setActiveApiUrl] = useState<string>(() => getApiBaseUrl());
  const [isClaimingTicket, setIsClaimingTicket] = useState<boolean>(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [showPassInput, setShowPassInput] = useState<boolean>(false);
  const [manualPassCode, setManualPassCode] = useState<string>('');
  const [isShiftReleased, setIsShiftReleased] = useState<boolean>(false);
  const [confirmAction, setConfirmAction] = useState<'release' | 'revoke' | null>(null);
  const [parentDelegationActive, setParentDelegationActive] = useState<DelegationActiveStatus | null>(null);

  // Monitor active delegation state for parent driver: lock transmission if substitute is active
  useEffect(() => {
    if (!session?.token || session.user?.isDelegated) {
      setParentDelegationActive(null);
      return;
    }

    let isMounted = true;
    const checkDelegation = async () => {
      try {
        const status = await AuthService.getActiveDelegation(session.token);
        if (!isMounted) return;
        setParentDelegationActive(status.activeSession ? status : null);
        // Automatically pause transmission if relief driver is actively transmitting
        if (status.activeSession && trackingDaemon.getState().isRunning) {
          trackingDaemon.stopTracking();
        }
      } catch {
        // Silently ignore polling error
      }
    };

    checkDelegation();
    const interval = setInterval(checkDelegation, 5000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [session?.token, session?.user?.isDelegated]);

  // Deep-Link Ticket Redemption Handler (?ticket=del_...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ticketId = params.get('ticket');
    if (!ticketId) return;

    let isMounted = true;
    const redeemTicket = async () => {
      setIsClaimingTicket(true);
      setClaimError(null);
      try {
        const newSession = await AuthService.claimDelegation(ticketId);
        if (!isMounted) return;
        setSession(newSession);
        // Clear ticket query from browser URL without reloading
        window.history.replaceState({}, document.title, window.location.pathname);
      } catch (err: unknown) {
        if (!isMounted) return;
        setClaimError(err instanceof Error ? err.message : 'Invalid or expired delegation ticket');
      } finally {
        if (isMounted) setIsClaimingTicket(false);
      }
    };

    redeemTicket();
    return () => {
      isMounted = false;
    };
  }, []);

  const nativeUiStateRef = useRef({
    isServerModalOpen,
    isSosModalOpen,
    isDelegateModalOpen,
    isRouteModalOpen,
    isRunning: daemonState.isRunning,
  });
  nativeUiStateRef.current = {
    isServerModalOpen,
    isSosModalOpen,
    isDelegateModalOpen,
    isRouteModalOpen,
    isRunning: daemonState.isRunning,
  };

  const refreshLocationReadiness = useCallback(async () => {
    if (isNativeAndroidPlatform()) {
      try {
        const status = await DriverTelemetry.checkLocationReadiness();
        setLocationReadiness(status);
        setBatteryStatus(status.isBatteryExempted ? 'Doze Exempted' : 'Exemption Recommended');
      } catch {}
      return;
    }

    // Browser / PWA readiness fallback
    if (typeof navigator !== 'undefined' && 'permissions' in navigator) {
      try {
        const perm = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
        const granted = perm.state === 'granted';
        const denied = perm.state === 'denied';
        setLocationReadiness({
          hasFineLocation: granted,
          hasCoarseLocation: granted,
          hasBackgroundLocation: true,
          hasPostNotifications: true,
          isGpsEnabled: !denied,
          isBatteryExempted: true,
          promptedGps: false,
          ready: granted,
        });
      } catch {}
    }
  }, []);

  const handleRequestLocationReady = useCallback(async () => {
    if (isNativeAndroidPlatform()) {
      try {
        const status = await DriverTelemetry.ensureLocationReady();
        setLocationReadiness(status);
        setBatteryStatus(status.isBatteryExempted ? 'Doze Exempted' : 'Exemption Recommended');
      } catch {}
      return;
    }

    if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        () => {
          refreshLocationReadiness();
        },
        () => {
          refreshLocationReadiness();
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    }
  }, [refreshLocationReadiness]);

  // Proactive startup Location Permission + GPS toggle pre-flight (Uber/Rapido pattern)
  useEffect(() => {
    if (isNativeAndroidPlatform()) {
      handleRequestLocationReady();
    } else if (typeof navigator !== 'undefined' && 'permissions' in navigator && 'geolocation' in navigator) {
      navigator.permissions
        .query({ name: 'geolocation' as PermissionName })
        .then((perm) => {
          if (perm.state === 'prompt') {
            navigator.geolocation.getCurrentPosition(
              () => refreshLocationReadiness(),
              () => refreshLocationReadiness(),
              { enableHighAccuracy: true, timeout: 8000 }
            );
          } else {
            refreshLocationReadiness();
          }
        })
        .catch(() => {});
    }

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        refreshLocationReadiness();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [handleRequestLocationReady, refreshLocationReadiness]);

  // Native Capacitor mobile lifecycle hooks: status bar styling, battery check, back button, resume flush & deep links
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
    if (Capacitor.getPlatform() === 'android') {
      StatusBar.setBackgroundColor({ color: '#0a0e14' }).catch(() => {});
      checkBatteryOptimizations()
        .then((isExempted) => {
          setBatteryStatus(isExempted ? 'Doze Exempted' : 'Exemption Recommended');
        })
        .catch(() => {});
    }

    const claimFromUrl = async (urlStr: string) => {
      const ticketId = extractDelegationTicket(urlStr);
      if (!ticketId || !urlStr.includes('ticket=')) return;
      try {
        setIsClaimingTicket(true);
        setClaimError(null);
        const newSession = await AuthService.claimDelegation(ticketId);
        setSession(newSession);
      } catch (err: unknown) {
        setClaimError(err instanceof Error ? err.message : 'Invalid or expired delegation ticket');
      } finally {
        setIsClaimingTicket(false);
      }
    };

    // Handle cold-start deep link launches (app opened from WhatsApp/camera link while closed)
    CapacitorApp.getLaunchUrl()
      .then((res) => {
        if (res?.url) claimFromUrl(res.url);
      })
      .catch(() => {});

    const backPromise = CapacitorApp.addListener('backButton', () => {
      const state = nativeUiStateRef.current;
      if (state.isServerModalOpen) {
        setIsServerModalOpen(false);
      } else if (state.isSosModalOpen) {
        setIsSosModalOpen(false);
      } else if (state.isDelegateModalOpen) {
        setIsDelegateModalOpen(false);
      } else if (state.isRouteModalOpen) {
        setIsRouteModalOpen(false);
      } else if (state.isRunning) {
        CapacitorApp.minimizeApp().catch(() => {});
      } else {
        CapacitorApp.exitApp().catch(() => {});
      }
    });

    const statePromise = CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        refreshLocationReadiness();
        if (nativeUiStateRef.current.isRunning) {
          trackingDaemon.flushAndSyncNow().then(() => setDaemonState(trackingDaemon.getState()));
        }
      }
    });

    const resumePromise = CapacitorApp.addListener('resume', () => {
      refreshLocationReadiness();
    });

    const urlPromise = CapacitorApp.addListener('appUrlOpen', ({ url }) => {
      if (url) claimFromUrl(url);
    });

    return () => {
      backPromise.then((h) => h.remove()).catch(() => {});
      statePromise.then((h) => h.remove()).catch(() => {});
      resumePromise.then((h) => h.remove()).catch(() => {});
      urlPromise.then((h) => h.remove()).catch(() => {});
    };
  }, []);

  const holdTimerRef = useRef<NodeJS.Timeout | null>(null);
  const holdStartRef = useRef<number>(0);

  // Active shift duration tracker for mission telemetry
  useEffect(() => {
    if (!daemonState.isRunning) {
      setShiftDurationSeconds(0);
      return;
    }
    const interval = setInterval(() => {
      setShiftDurationSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [daemonState.isRunning]);

  const formatDuration = (totalSeconds: number): string => {
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    if (hrs > 0) {
      return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  // Auto-resume persisted active shift after browser tab reload/discard
  useEffect(() => {
    if (!session || parentDelegationActive?.activeSession) return;
    if (trackingDaemon.getState().isRunning) return;

    const saved = trackingDaemon.getPersistedShift();
    if (!saved || saved.driverId !== session.user.id) return;

    setPassengerCount(saved.passengerCount);
    trackingDaemon
      .startTracking({
        busId: session.user.assignedBusId || saved.busId,
        routeId: session.user.assignedRouteId || saved.routeId,
        driverId: session.user.id,
        authToken: session.token,
        passengerCount: saved.passengerCount,
      })
      .then(() => setDaemonState(trackingDaemon.getState()));
  }, [session?.user?.id, session?.token, parentDelegationActive?.activeSession]);

  // Poll daemon status every second (hydrating native Android ForegroundService metrics when active)
  useEffect(() => {
    if (!session) return;
    const interval = setInterval(() => {
      trackingDaemon.refreshFromNative().then(setDaemonState);
    }, 1000);
    return () => clearInterval(interval);
  }, [session]);

  // Fetch Route Manifest for assigned route with offline fallback
  useEffect(() => {
    const routeId = session?.user?.assignedRouteId;
    if (!routeId) {
      setRouteManifest(null);
      return;
    }
    let isMounted = true;

    const fetchManifest = async () => {
      setLoadingManifest(true);
      try {
        const res = await fetch(ENDPOINTS.ROUTE_MANIFEST(routeId));
        if (res.ok) {
          const body = await res.json();
          if (isMounted && body?.data) {
            setRouteManifest(body.data);
            setLoadingManifest(false);
            return;
          }
        }
      } catch (err) {
        console.warn('Failed to fetch route manifest from backend, using corridor fallback:', err);
      }

      if (isMounted) {
        setRouteManifest(null);
        setLoadingManifest(false);
      }
    };

    fetchManifest();
    return () => {
      isMounted = false;
    };
  }, [session?.user?.assignedRouteId, session?.user?.routeNumber, session?.user?.routeName]);

  // Sync activeStopIndex from backend polyline-snapped geofence engine (handles mid-route / late shift starts)
  useEffect(() => {
    if (!routeManifest || routeManifest.stops.length === 0) return;
    if (typeof daemonState.targetStopOrder !== 'number' || daemonState.targetStopOrder < 1) return;

    const syncedIdx = Math.min(routeManifest.stops.length - 1, Math.max(0, daemonState.targetStopOrder - 1));
    setActiveStopIndex(syncedIdx);
  }, [daemonState.targetStopOrder, routeManifest]);

  // Automated Geofence Engine Fallback (Haversine forward-snap when offline / before backend sync)
  useEffect(() => {
    if (!daemonState.isRunning || !routeManifest || routeManifest.stops.length === 0) return;
    if (typeof daemonState.targetStopOrder === 'number' && daemonState.targetStopOrder >= 1) return;

    const lat = daemonState.lastKnownLatitude;
    const lng = daemonState.lastKnownLongitude;
    if (lat === null || lng === null) return;

    const stops = routeManifest.stops;
    const distanceMeters = (stopLat: number, stopLng: number): number => {
      const R = 6371e3;
      const dLat = ((stopLat - lat) * Math.PI) / 180;
      const dLon = ((stopLng - lng) * Math.PI) / 180;
      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos((lat * Math.PI) / 180) *
          Math.cos((stopLat * Math.PI) / 180) *
          Math.sin(dLon / 2) ** 2;
      return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
    };

    // 1. Check if vehicle is inside any forward stop geofence (index >= activeStopIndex)
    for (let i = activeStopIndex; i < stops.length; i++) {
      const candidate = stops[i]!;
      const dist = distanceMeters(candidate.latitude, candidate.longitude);
      if (dist <= candidate.geofenceRadiusMeters || (daemonState.currentSpeed < 5 && dist <= 75)) {
        const nextIdx = i === activeStopIndex ? Math.min(stops.length - 1, i + 1) : i;
        if (nextIdx !== activeStopIndex) {
          setActiveStopIndex(nextIdx);
        }
        return;
      }
    }

    // 2. Late-start / skipped-stops fallback: if far (>300m) from current target, snap to nearest forward stop
    const currentTarget = stops[activeStopIndex];
    if (!currentTarget) return;
    const currentDist = distanceMeters(currentTarget.latitude, currentTarget.longitude);
    if (currentDist > 300) {
      let nearestIdx = activeStopIndex;
      let nearestDist = currentDist;
      for (let i = activeStopIndex + 1; i < stops.length; i++) {
        const d = distanceMeters(stops[i]!.latitude, stops[i]!.longitude);
        if (d < nearestDist) {
          nearestDist = d;
          nearestIdx = i;
        }
      }
      if (nearestIdx > activeStopIndex) {
        setActiveStopIndex(nearestIdx);
      }
    }
  }, [
    daemonState.lastKnownLatitude,
    daemonState.lastKnownLongitude,
    daemonState.currentSpeed,
    daemonState.isRunning,
    daemonState.targetStopOrder,
    activeStopIndex,
    routeManifest,
  ]);

  // Synchronize persisted SOS state & flush any offline SOS resolutions with backend
  useEffect(() => {
    const token = session?.token;
    const busId = session?.user?.assignedBusId;
    if (!token || !busId) return;

    let isMounted = true;
    const syncSosState = async () => {
      await SosService.flushPendingResolutions(token);
      const { checked, incident } = await SosService.fetchActiveIncidentForBus(busId, token);
      if (!isMounted || !checked) return;

      if (incident) {
        SosService.saveStoredActiveIncident(incident);
        setActiveIncident(incident);
        trackingDaemon.setEmergencyStatus(true);
        setDaemonState(trackingDaemon.getState());
      } else {
        SosService.saveStoredActiveIncident(null);
        setActiveIncident(null);
        if (trackingDaemon.getState().isEmergency) {
          trackingDaemon.setEmergencyStatus(false);
          setDaemonState(trackingDaemon.getState());
        }
      }
    };

    syncSosState();
    const onOnline = () => {
      syncSosState();
    };
    window.addEventListener('online', onOnline);
    return () => {
      isMounted = false;
      window.removeEventListener('online', onOnline);
    };
  }, [session?.token, session?.user?.assignedBusId]);

  // Elapsed time tracker for active SOS incident
  useEffect(() => {
    if (!activeIncident) {
      setSosElapsedSeconds(0);
      return;
    }
    const interval = setInterval(() => {
      setSosElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [activeIncident]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setIsLoggingIn(true);

    try {
      const authSession = await AuthService.login(loginEmail, loginPassword);
      setSession(authSession);
    } catch (err: any) {
      setLoginError(err.message || 'Login failed');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = () => {
    if (daemonState.isRunning) {
      trackingDaemon.stopTracking();
    } else {
      trackingDaemon.clearPersistedShift();
    }
    trackingDaemon.setEmergencyStatus(false);
    SosService.saveStoredActiveIncident(null);
    setActiveIncident(null);
    setActiveStopIndex(0);
    AuthService.clearSession();
    setSession(null);
  };

  const handleRouteUpdated = (newManifest: RouteManifest) => {
    setRouteManifest(newManifest);
    setActiveStopIndex(0);
    if (session && session.user) {
      const updatedUser = {
        ...session.user,
        assignedRouteId: newManifest.routeId,
        routeNumber: newManifest.routeNumber,
        routeName: newManifest.name,
      };
      const updatedSession = {
        ...session,
        user: updatedUser,
      };
      AuthService.saveSession(updatedSession);
      setSession(updatedSession);
    }
  };

  const handleEndDelegatedShift = async () => {
    if (confirmAction !== 'release') {
      setConfirmAction('release');
      window.setTimeout(() => setConfirmAction((prev) => (prev === 'release' ? null : prev)), 3500);
      return;
    }
    setConfirmAction(null);
    try {
      if (session?.token) {
        await AuthService.revokeDelegation(session.token, session.user.jti);
      }
    } catch (err) {
      console.warn('Revoke delegation error:', err);
    } finally {
      if (daemonState.isRunning) {
        trackingDaemon.stopTracking();
      }
      trackingDaemon.setEmergencyStatus(false);
      SosService.saveStoredActiveIncident(null);
      setActiveIncident(null);
      AuthService.clearSession();
      setSession(null);
      setIsShiftReleased(true);
    }
  };

  const handleRequestExemption = async () => {
    const status = await requestBatteryExemption();
    setBatteryStatus(status.message);
  };

  const handlePassengerChange = (delta: number) => {
    triggerLightTap();
    const maxCapacity = session?.user?.capacity || 55;
    setPassengerCount((prev) => {
      const next = Math.max(0, Math.min(maxCapacity, prev + delta));
      trackingDaemon.updatePassengerCount(next);
      return next;
    });
  };

  const handleToggleTracking = async () => {
    if (!session || parentDelegationActive?.activeSession) return;

    if (daemonState.isRunning) {
      triggerLightTap();
      await trackingDaemon.stopTracking();
    } else {
      triggerMediumImpact();
      const busId = session.user.assignedBusId || '11111111-1111-4111-8111-111111111111';
      const routeId = session.user.assignedRouteId || 'a1111111-1111-4111-8111-111111111111';

      await trackingDaemon.startTracking({
        busId,
        routeId,
        driverId: session.user.id,
        authToken: session.token,
        forceSimulatedGps: false,
        passengerCount,
      });
    }
    setDaemonState(trackingDaemon.getState());
  };

  // ---------------------------------------------------------------------------
  // 2-SECOND PRESS-AND-HOLD SOS BREAKDOWN HANDLERS (Sprint 9 Requirement)
  // ---------------------------------------------------------------------------
  const HOLD_DURATION_MS = 2000;

  const startSosHold = useCallback(() => {
    if (activeIncident) return; // Incident already triggered
    setIsHoldingSos(true);
    holdStartRef.current = performance.now();

    if (holdTimerRef.current) clearInterval(holdTimerRef.current);

    holdTimerRef.current = setInterval(() => {
      const elapsed = performance.now() - holdStartRef.current;
      const progress = Math.min(100, Math.round((elapsed / HOLD_DURATION_MS) * 100));
      setSosHoldProgress(progress);

      if (progress >= 100) {
        if (holdTimerRef.current) clearInterval(holdTimerRef.current);
        setIsHoldingSos(false);
        setSosHoldProgress(0);

        // Haptic feedback trigger on completion
        triggerWarningHaptic();

        // Auto pre-select passenger band matching current passenger load
        setSelectedBand(getBandForPassengerCount(passengerCount));
        setIsSosModalOpen(true);
      }
    }, 30);
  }, [activeIncident, passengerCount]);

  const cancelSosHold = useCallback(() => {
    if (holdTimerRef.current) {
      clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setIsHoldingSos(false);
    setSosHoldProgress(0);
  }, []);

  // Submit Emergency Breakdown Broadcast
  const handleConfirmSosTrigger = async () => {
    if (!session) return;
    setIsSubmittingSos(true);

    const coords = trackingDaemon.getCurrentCoordinates();
    const busId = session.user.assignedBusId || '11111111-1111-4111-8111-111111111111';
    const routeId = session.user.assignedRouteId || 'a1111111-1111-4111-8111-111111111111';

    try {
      const response = await SosService.triggerSos(
        {
          busId,
          routeId,
          latitude: coords.latitude,
          longitude: coords.longitude,
          strandedPassengerBand: selectedBand,
          reason: selectedReason,
          notes: sosNotes.trim() || undefined,
        },
        session.token
      );

      SosService.saveStoredActiveIncident(response.incident);
      setActiveIncident(response.incident);
      trackingDaemon.setEmergencyStatus(true);
      setDaemonState(trackingDaemon.getState());
      setIsSosModalOpen(false);
      triggerSuccessHaptic();
    } catch (err: any) {
      console.error('Failed to trigger SOS:', err);
    } finally {
      setIsSubmittingSos(false);
    }
  };

  // Resolve / Clear Emergency (clears local state immediately AND notifies backend PostgreSQL/Redis)
  const handleResolveSos = async () => {
    const incidentToResolve = activeIncident;
    const busId =
      incidentToResolve?.busId ||
      session?.user?.assignedBusId ||
      '11111111-1111-4111-8111-111111111111';

    trackingDaemon.setEmergencyStatus(false);
    SosService.saveStoredActiveIncident(null);
    setActiveIncident(null);
    setDaemonState(trackingDaemon.getState());

    if (session?.token) {
      await SosService.resolveSos(
        incidentToResolve?.incidentId,
        busId,
        session.token,
        'Resolved by captain from Driver Console'
      );
    }
  };

  const getStatusBadge = () => {
    if (activeIncident) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-rose-600 text-white border border-rose-500">
          <AlertOctagon className="w-3.5 h-3.5" />
          Emergency SOS active
        </span>
      );
    }
    if (!daemonState.isRunning) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-slate-900 text-slate-300 border border-slate-700">
          <span className="w-2 h-2 rounded-full bg-slate-500" />
          Off duty
        </span>
      );
    }
    if (daemonState.isOffRoute) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/40">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
          Off-route detour
        </span>
      );
    }
    if (!daemonState.isOnline) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/35 tabular-nums">
          <WifiOff className="w-3.5 h-3.5" />
          Offline ({daemonState.bufferedPingsCount} buffered)
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-blue-500/15 text-blue-300 border border-blue-500/35">
        <span className="w-2 h-2 rounded-full bg-blue-400" />
        On duty · Live
      </span>
    );
  };

  // ---------------------------------------------------------------------------
  // 404 ROUTE GRACE FALLBACK (Unrecognized Kiosk Path)
  // ---------------------------------------------------------------------------
  const currentPathname = typeof window !== 'undefined' ? window.location.pathname.replace(/\/+$/, '') || '/' : '/';
  const isKnownPath = ['/', '/index.html', '/delegate'].includes(currentPathname);
  if (!isKnownPath) {
    return (
      <div className="min-h-screen bg-[#090d14] text-slate-100 font-sans flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center space-y-4 shadow-2xl">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <AlertTriangle className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-amber-400">
              404 · Page not found
            </span>
            <h1 className="text-lg font-semibold text-white">Path unavailable</h1>
            <p className="text-xs text-slate-400">
              The Driver Console page <span className="text-slate-200">{currentPathname}</span> does not exist.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.location.assign('/')}
            className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            Return to Captain Console
          </button>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // SHIFT CONCLUDED SCREEN (When Delegated Driver clicks "Release Bus")
  // ---------------------------------------------------------------------------
  if (isShiftReleased) {
    return (
      <div
        className="min-h-screen bg-[#090d14] text-slate-100 font-sans flex items-center justify-center p-4 selection:bg-blue-500/30 selection:text-blue-200"
        style={{
          paddingTop: 'calc(max(env(safe-area-inset-top, 0px), 1rem) + 0.5rem)',
          paddingBottom: 'calc(max(env(safe-area-inset-bottom, 0px), 1rem) + 0.5rem)',
        }}
      >
        <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center space-y-4 shadow-2xl">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
            <Check className="w-7 h-7 stroke-[2.5]" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-white">Shift concluded</h2>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              Vehicle control has been returned to the primary driver.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsShiftReleased(false)}
            className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs transition-colors cursor-pointer"
          >
            Return to Sign In
          </button>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // LOGIN SCREEN (If Not Authenticated)
  // ---------------------------------------------------------------------------
  if (!session) {
    return (
      <div
        className="min-h-screen bg-[#0a0e14] text-slate-100 font-sans flex items-center justify-center p-4 selection:bg-blue-500/30 selection:text-blue-200"
        style={{
          paddingTop: 'calc(max(env(safe-area-inset-top, 0px), 1rem) + 0.5rem)',
          paddingBottom: 'calc(max(env(safe-area-inset-bottom, 0px), 1rem) + 0.5rem)',
        }}
      >
        <div className="w-full max-w-md space-y-5">
          <div className="flex items-center gap-3 px-1">
            <div className="w-11 h-11 rounded-xl bg-[#11161f] border border-slate-800 flex items-center justify-center shrink-0">
              <Bus className="w-5 h-5 text-blue-400" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-white">ANITS Captain Console</h1>
              <p className="text-xs text-slate-400">Driver Telemetry & Dispatch Portal</p>
            </div>
          </div>

          {isClaimingTicket && (
            <ConsoleCard tone="default">
              <div className="flex items-center gap-3 text-blue-300">
                <div className="w-4 h-4 border-2 border-blue-400 border-t-transparent rounded-full animate-spin shrink-0" />
                <div>
                  <p className="font-semibold text-xs text-white">Validating Shift Handover Pass</p>
                  <p className="text-[11px] text-slate-400">Claiming temporary driver credentials from QR ticket</p>
                </div>
              </div>
            </ConsoleCard>
          )}

          {claimError && (
            <ConsoleCard tone="danger">
              <div className="text-xs text-rose-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{claimError}</span>
                </div>
                <button
                  onClick={() => setClaimError(null)}
                  className="text-rose-300 hover:text-white text-xs font-semibold cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </ConsoleCard>
          )}

          <GpsReadinessBanner
            readiness={locationReadiness}
            onEnableLocation={handleRequestLocationReady}
            onOpenSettings={() => DriverTelemetry.openAppSettings().catch(() => {})}
            showBackgroundPrompt={false}
          />

          <ConsoleCard
            title="Captain Authentication"
            icon={<Lock className="w-3.5 h-3.5 text-blue-400" />}
          >
            {loginError && (
              <div className="bg-rose-500/10 border border-rose-500/35 rounded-lg p-3 text-xs text-rose-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Driver Email</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="captain@transport.college.edu"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-blue-500 transition-colors"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Captain Password</label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                  <input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-blue-500 transition-colors"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoggingIn}
                className="w-full min-h-[48px] py-3 px-4 rounded-xl font-bold text-xs tracking-wider uppercase bg-blue-600 hover:bg-blue-500 text-white border border-blue-500/50 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isLoggingIn ? 'Authenticating...' : 'Sign In To Captain Console'}
              </button>
            </form>
          </ConsoleCard>

          <div className="flex flex-col items-center gap-2.5">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setShowPassInput((prev) => !prev)}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-[11px] font-medium text-amber-300 transition-colors cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>Claim handover pass</span>
              </button>
              <button
                type="button"
                onClick={() => setIsServerModalOpen(true)}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-[11px] text-slate-300 transition-colors cursor-pointer"
              >
                <Server className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <span className="truncate max-w-[180px]">Server: {activeApiUrl}</span>
              </button>
            </div>

            {showPassInput && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ticketId = extractDelegationTicket(manualPassCode);
                  if (!ticketId) return;
                  setIsClaimingTicket(true);
                  setClaimError(null);
                  try {
                    const newSession = await AuthService.claimDelegation(ticketId);
                    setSession(newSession);
                    setManualPassCode('');
                    setShowPassInput(false);
                  } catch (err: unknown) {
                    setClaimError(err instanceof Error ? err.message : 'Invalid or expired pass code');
                  } finally {
                    setIsClaimingTicket(false);
                  }
                }}
                className="w-full flex items-center gap-2 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800"
              >
                <input
                  type="text"
                  value={manualPassCode}
                  onChange={(e) => setManualPassCode(e.target.value)}
                  placeholder="Paste pass code (del_...) or handover link"
                  className="flex-1 min-w-0 h-9 bg-slate-950 border border-slate-800 rounded-lg px-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
                <button
                  type="submit"
                  disabled={!manualPassCode.trim() || isClaimingTicket}
                  className="h-9 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold disabled:opacity-50 shrink-0 cursor-pointer"
                >
                  Claim
                </button>
              </form>
            )}

            <p className="text-center text-[11px] text-slate-500">
              Captain accounts are provisioned by the College Transport Authority.
            </p>
          </div>
        </div>

        <ServerConfigModal
          isOpen={isServerModalOpen}
          onClose={() => setIsServerModalOpen(false)}
          onSaved={(url) => setActiveApiUrl(url)}
        />
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // AUTHENTICATED CAPTAIN CONSOLE (Dynamic State)
  // ---------------------------------------------------------------------------
  const user = session.user;
  const maxCapacity = user.capacity || 55;
  const activeCorridor = {
    id: user.assignedRouteId || 'unassigned',
    routeNumber: routeManifest?.routeNumber || user.routeNumber || 'UNASSIGNED',
    name: routeManifest?.name || user.routeName || 'No Active Corridor',
  };

  // Safe-area header top padding tailored for mobile status bars & punch-hole cutouts
  const headerTopPadding = 'calc(max(env(safe-area-inset-top, 0px), 0.75rem) + 0.35rem)';

  return (
    <div className="min-h-screen bg-[#0a0e14] text-slate-100 font-sans pb-16 selection:bg-blue-500/30 selection:text-blue-200">
      <DriverHeader
        driverName={user.name}
        vehicleLabel={user.licensePlate || user.busNumber || 'UNASSIGNED'}
        routeNumber={activeCorridor.routeNumber}
        isDelegated={Boolean(user.isDelegated)}
        headerTopPadding={headerTopPadding}
        onOpenServerConfig={() => setIsServerModalOpen(true)}
        onLogout={handleLogout}
      />

      {/* Main Kiosk Content Area */}
      <main
        className="max-w-md mx-auto px-4 pt-4 space-y-3.5"
        style={{ paddingBottom: 'calc(max(env(safe-area-inset-bottom, 0px), 1rem) + 2rem)' }}
      >
        <GpsReadinessBanner
          readiness={locationReadiness}
          onEnableLocation={handleRequestLocationReady}
          onOpenSettings={() => DriverTelemetry.openAppSettings().catch(() => {})}
          showBackgroundPrompt={true}
        />

        {user.isDelegated && (
          <ConsoleCard tone="warning">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <UserCheck className="w-4 h-4 text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <p className="font-semibold text-xs text-amber-200 truncate">Delegated Shift Active</p>
                  <p className="text-[11px] text-amber-300/80 truncate">
                    Acting for {user.parentDriverName || 'Primary Captain'} • 4h limit
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleEndDelegatedShift}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl font-semibold text-xs transition-colors shrink-0 cursor-pointer ${
                  confirmAction === 'release'
                    ? 'bg-rose-600 hover:bg-rose-500 text-white'
                    : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                }`}
              >
                {confirmAction === 'release' ? 'Tap again to release' : 'Release bus'}
              </button>
            </div>
          </ConsoleCard>
        )}

        {!user.isDelegated && parentDelegationActive?.activeSession && (
          <ConsoleCard
            tone="warning"
            title="Shift Delegated — Telemetry Paused"
            icon={<UserCheck className="w-3.5 h-3.5 text-amber-400" />}
            headerRight={
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 font-bold border border-amber-500/30">
                LOCKED
              </span>
            }
          >
            <p className="text-xs text-slate-300 leading-snug">
              Substitute{' '}
              <span className="font-semibold text-white">
                {parentDelegationActive.activeSession.delegateName || 'Relief Driver'}
              </span>{' '}
              is currently on duty. Revoke delegation below to resume transmission.
            </p>
            <button
              type="button"
              onClick={async () => {
                if (confirmAction !== 'revoke') {
                  setConfirmAction('revoke');
                  window.setTimeout(() => setConfirmAction((prev) => (prev === 'revoke' ? null : prev)), 3500);
                  return;
                }
                setConfirmAction(null);
                await AuthService.revokeDelegation(session.token, parentDelegationActive.activeSession?.jti);
                setParentDelegationActive(null);
              }}
              className={`w-full min-h-[44px] py-2.5 px-3 rounded-xl font-semibold text-xs transition-colors cursor-pointer ${
                confirmAction === 'revoke'
                  ? 'bg-rose-600 hover:bg-rose-500 text-white'
                  : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
              }`}
            >
              {confirmAction === 'revoke' ? 'Tap again to confirm take-back' : 'Revoke delegation & resume'}
            </button>
          </ConsoleCard>
        )}

        {/* Status Bar */}
        <div className="flex items-center justify-between px-0.5">
          {getStatusBadge()}
          <div className="flex items-center gap-2 text-xs text-slate-400">
            {daemonState.isRunning && (
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
                  daemonState.wakeLockActive
                    ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                    : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                }`}
                title="Browser tabs pause GPS when minimized or locked; keep console visible for continuous telemetry"
              >
                {daemonState.wakeLockActive ? 'Screen Awake' : 'Keep Tab Visible'}
              </span>
            )}
            <span className="flex items-center gap-1 font-mono text-[11px]">
              <Wifi className="w-3.5 h-3.5 text-blue-400" />
              5s
            </span>
          </div>
        </div>

        {daemonState.isOffRoute && daemonState.isRunning && (
          <ConsoleCard
            tone="warning"
            title="Off-Route Detour Detected"
            icon={<AlertTriangle className="w-3.5 h-3.5 text-amber-400" />}
            headerRight={
              <span className="text-[11px] font-mono font-semibold text-amber-300">
                ~{daemonState.deviationMeters}m off corridor
              </span>
            }
          >
            <p className="text-xs text-slate-300 leading-snug">
              Vehicle has diverged from the corridor polyline for over 45 seconds. Stop ETAs are paused until you return within 150 m.
            </p>
          </ConsoleCard>
        )}

        {activeIncident && (
          <ActiveSosCard
            activeIncident={activeIncident}
            sosElapsedSeconds={sosElapsedSeconds}
            onResolveSos={handleResolveSos}
          />
        )}

        {daemonState.isRunning && daemonState.lastError && (
          <ConsoleCard
            tone="warning"
            title="Telemetry Delivery Warning"
            icon={<AlertTriangle className="w-3.5 h-3.5 text-amber-400" />}
          >
            <p className="text-xs text-amber-100/90 leading-snug">{daemonState.lastError}</p>
          </ConsoleCard>
        )}

        <ShiftControlCard
          corridorName={activeCorridor.name}
          routeNumber={activeCorridor.routeNumber}
          busNumber={user.busNumber}
          licensePlate={user.licensePlate}
          isRunning={daemonState.isRunning}
          isDelegated={Boolean(user.isDelegated)}
          isDelegationLocked={Boolean(!user.isDelegated && parentDelegationActive?.activeSession)}
          shiftDurationFormatted={formatDuration(shiftDurationSeconds)}
          onToggleTracking={handleToggleTracking}
          onOpenRouteModal={() => setIsRouteModalOpen(true)}
          onOpenDelegateModal={() => setIsDelegateModalOpen(true)}
        />

        <SosTriggerCard
          visible={daemonState.isRunning || Boolean(activeIncident)}
          isHoldingSos={isHoldingSos}
          sosHoldProgress={sosHoldProgress}
          hasActiveIncident={Boolean(activeIncident)}
          onStartHold={startSosHold}
          onCancelHold={cancelSosHold}
        />

        <RouteWindowCard
          routeManifest={routeManifest}
          activeStopIndex={activeStopIndex}
          loadingManifest={loadingManifest}
        />

        <PassengerLoadCard
          passengerCount={passengerCount}
          maxCapacity={maxCapacity}
          onChangeCount={handlePassengerChange}
        />

        <TelematicsCard
          currentSpeed={daemonState.currentSpeed}
          currentHeading={daemonState.currentHeading}
          totalPingsEmitted={daemonState.totalPingsEmitted}
          bufferedPingsCount={daemonState.bufferedPingsCount}
          batteryStatus={batteryStatus}
          onRequestExemption={handleRequestExemption}
        />
      </main>
      {/* ----------------------------------------------------------------------- */}
      {/* 1-TAP SOS BREAKDOWN CONFIRMATION MODAL (Sprint 9 Task 3)               */}
      {/* ----------------------------------------------------------------------- */}
      <SosConfirmModal
        isOpen={isSosModalOpen}
        selectedBand={selectedBand}
        selectedReason={selectedReason}
        sosNotes={sosNotes}
        isSubmittingSos={isSubmittingSos}
        onSelectBand={setSelectedBand}
        onSelectReason={setSelectedReason}
        onChangeNotes={setSosNotes}
        onConfirm={handleConfirmSosTrigger}
        onClose={() => setIsSosModalOpen(false)}
      />

      {/* Ephemeral Delegation QR Modal */}
      {session && !session.user.isDelegated && isDelegateModalOpen && (
        <Suspense fallback={null}>
          <DelegateShiftModal
            token={session.token}
            driverName={session.user.name}
            busNumber={session.user.licensePlate || session.user.busNumber || 'CAMPUS-01'}
            isOpen={isDelegateModalOpen}
            onClose={() => setIsDelegateModalOpen(false)}
          />
        </Suspense>
      )}

      {/* Driver & Bus In-Charge Route Configuration Kiosk (Sprint 21) */}
      {session && isRouteModalOpen && (
        <Suspense fallback={null}>
          <RouteConfigModal
            isOpen={isRouteModalOpen}
            onClose={() => setIsRouteModalOpen(false)}
            token={session.token}
            assignedBusId={session.user.assignedBusId || session.user.busNumber || 'bus-101'}
            busNumber={session.user.licensePlate || session.user.busNumber || 'CAMPUS-01'}
            currentRouteNumber={activeCorridor.routeNumber}
            currentRouteName={activeCorridor.name}
            onRouteUpdated={handleRouteUpdated}
          />
        </Suspense>
      )}

      <ServerConfigModal
        isOpen={isServerModalOpen}
        onClose={() => setIsServerModalOpen(false)}
        onSaved={(url) => setActiveApiUrl(url)}
      />
    </div>
  );
};

export default App;
