import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Gauge,
  Users,
  BatteryCharging,
  Maximize2,
  Minimize2,
  AlertTriangle,
  Play,
  Square,
  Wifi,
  WifiOff,
  Bus,
  LogOut,
  Lock,
  Mail,
  KeyRound,
  UserCheck,
  ShieldAlert,
  AlertOctagon,
  X,
  Check,
  MapPin,
  Clock,
  Flag,
  QrCode,
  Route as RouteIcon,
} from 'lucide-react';
import { requestBatteryExemption } from './services/batteryOptimization';
import { trackingDaemon, TrackingDaemonState } from './services/trackingDaemon';
import { AuthService, AuthSession, DelegationActiveStatus } from './services/auth';
import { DelegateShiftModal } from './components/DelegateShiftModal';
import { RouteConfigModal } from './components/RouteConfigModal';
import { RouteManifest } from './types/route';
import { ENDPOINTS } from './config/api';
import {
  SosService,
  PassengerBand,
  SosReason,
  SosIncidentRecord,
  PASSENGER_BAND_LABELS,
  SOS_REASON_LABELS,
  getBandForPassengerCount,
} from './services/sos';

// Available campus corridors for active shift binding
const CAMPUS_CORRIDORS = [
  { id: 'a1111111-1111-4111-8111-111111111111', routeNumber: 'R-101', name: 'Sector 1 Express Corridor' },
  { id: 'a2222222-2222-4222-8222-222222222222', routeNumber: 'R-102', name: 'Sector 2 Tech Park Express' },
  { id: 'a3333333-3333-4333-8333-333333333333', routeNumber: 'R-103', name: 'Central Hostels Corridor' },
  { id: 'a4444444-4444-4444-8444-444444444444', routeNumber: 'R-104', name: 'North Tagarapuvalasa Shuttle' },
];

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
  const [passengerCount, setPassengerCount] = useState<number>(38);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // SOS Breakdown & Press-and-Hold State (Sprint 9 Requirement)
  const [isHoldingSos, setIsHoldingSos] = useState<boolean>(false);
  const [sosHoldProgress, setSosHoldProgress] = useState<number>(0); // 0 - 100%
  const [isSosModalOpen, setIsSosModalOpen] = useState<boolean>(false);
  const [selectedBand, setSelectedBand] = useState<PassengerBand>('BAND_C_30_TO_50');
  const [selectedReason, setSelectedReason] = useState<SosReason>('MECHANICAL_BREAKDOWN');
  const [sosNotes, setSosNotes] = useState<string>('');
  const [isSubmittingSos, setIsSubmittingSos] = useState<boolean>(false);
  const [activeIncident, setActiveIncident] = useState<SosIncidentRecord | null>(null);
  const [sosElapsedSeconds, setSosElapsedSeconds] = useState<number>(0);
  const [shiftDurationSeconds, setShiftDurationSeconds] = useState<number>(0);

  // Dynamic Route Manifest & APSRTC Stop Sequence State
  const [routeManifest, setRouteManifest] = useState<RouteManifest | null>(null);
  const [activeStopIndex, setActiveStopIndex] = useState<number>(0);
  const [loadingManifest, setLoadingManifest] = useState<boolean>(false);

  // Ephemeral Shift Delegation State (Sprint 17)
  const [isDelegateModalOpen, setIsDelegateModalOpen] = useState<boolean>(false);
  const [isRouteModalOpen, setIsRouteModalOpen] = useState<boolean>(false);
  const [isClaimingTicket, setIsClaimingTicket] = useState<boolean>(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [isShiftReleased, setIsShiftReleased] = useState<boolean>(false);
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

  // Poll daemon status every second to update UI
  useEffect(() => {
    if (!session) return;
    const interval = setInterval(() => {
      setDaemonState(trackingDaemon.getState());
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
        setRouteManifest({
          routeId,
          routeNumber: session?.user?.routeNumber || 'R-101',
          name: session?.user?.routeName || 'Sector 1 Express Corridor',
          totalDistanceKm: 14.5,
          estimatedDurationMinutes: 35,
          polylineCoordinates: [],
          stops: [
            {
              id: 'rs-1',
              stopId: 'stop-1',
              name: 'Campus Main Gate Terminal',
              code: 'STOP-101',
              stopOrder: 1,
              latitude: 17.9045,
              longitude: 83.4215,
              estimatedMinutesFromStart: 0,
              distanceFromOriginKm: 0.0,
              geofenceRadiusMeters: 50,
            },
            {
              id: 'rs-2',
              stopId: 'stop-2',
              name: 'Tagarapuvalasa Junction',
              code: 'STOP-102',
              stopOrder: 2,
              latitude: 17.912,
              longitude: 83.428,
              estimatedMinutesFromStart: 8,
              distanceFromOriginKm: 3.8,
              geofenceRadiusMeters: 50,
            },
            {
              id: 'rs-3',
              stopId: 'stop-3',
              name: 'Anandapuram Toll Gate',
              code: 'STOP-103',
              stopOrder: 3,
              latitude: 17.925,
              longitude: 83.442,
              estimatedMinutesFromStart: 20,
              distanceFromOriginKm: 9.2,
              geofenceRadiusMeters: 50,
            },
            {
              id: 'rs-4',
              stopId: 'stop-4',
              name: 'ANITS Central Campus Terminal',
              code: 'STOP-104',
              stopOrder: 4,
              latitude: 17.935,
              longitude: 83.456,
              estimatedMinutesFromStart: 35,
              distanceFromOriginKm: 14.5,
              geofenceRadiusMeters: 60,
            },
          ],
        });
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

  // Fullscreen Synchronizer (Handles Esc key, back gesture, and programmatic toggles)
  useEffect(() => {
    const handleFullscreenChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      document.documentElement.setAttribute('data-fullscreen', active ? 'true' : 'false');
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, []);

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
    if (!confirm('Are you sure you want to end this delegated shift and release the vehicle?')) return;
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
      setActiveIncident(null);
      AuthService.clearSession();
      setIsShiftReleased(true);
      alert('Shift released successfully. Vehicle control returned to primary driver. Please close this browser tab.');
      try {
        window.close();
      } catch {
        // Fallback to UI screen
      }
    }
  };

  const handleRequestExemption = async () => {
    const status = await requestBatteryExemption();
    setBatteryStatus(status.message);
  };

  const handlePassengerChange = (delta: number) => {
    const maxCapacity = session?.user?.capacity || 55;
    setPassengerCount((prev) => {
      const next = Math.max(0, Math.min(maxCapacity, prev + delta));
      trackingDaemon.updatePassengerCount(next);
      return next;
    });
  };

  const handleToggleTracking = async () => {
    if (!session) return;

    if (parentDelegationActive?.activeSession) {
      alert('Shift is currently delegated to a substitute driver. Telemetry transmission is locked for parent driver. Revoke delegation to resume control.');
      return;
    }

    if (daemonState.isRunning) {
      await trackingDaemon.stopTracking();
    } else {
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

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement
        .requestFullscreen()
        .then(() => {
          setIsFullscreen(true);
          document.documentElement.setAttribute('data-fullscreen', 'true');
        })
        .catch(() => { });
    } else {
      if (document.exitFullscreen) {
        document
          .exitFullscreen()
          .then(() => {
            setIsFullscreen(false);
            document.documentElement.setAttribute('data-fullscreen', 'false');
          })
          .catch(() => { });
      }
    }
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
        if (typeof window !== 'undefined' && 'vibrate' in navigator) {
          navigator.vibrate([100, 50, 150]);
        }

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

      setActiveIncident(response.incident);
      trackingDaemon.setEmergencyStatus(true);
      setDaemonState(trackingDaemon.getState());
      setIsSosModalOpen(false);
    } catch (err: any) {
      console.error('Failed to trigger SOS:', err);
    } finally {
      setIsSubmittingSos(false);
    }
  };

  // Resolve / Clear Emergency
  const handleResolveSos = () => {
    trackingDaemon.setEmergencyStatus(false);
    setActiveIncident(null);
    setDaemonState(trackingDaemon.getState());
  };

  const getStatusBadge = () => {
    if (activeIncident) {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-rose-600 text-white shadow-lg shadow-rose-900/60 animate-pulse">
          <AlertOctagon className="w-3.5 h-3.5" />
          EMERGENCY SOS ACTIVE
        </span>
      );
    }
    if (!daemonState.isRunning) {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20">
          <span className="w-2 h-2 rounded-full bg-rose-500"></span>
          OFF DUTY
        </span>
      );
    }
    if (daemonState.isOffRoute) {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
          OFF-ROUTE DETOUR
        </span>
      );
    }
    if (!daemonState.isOnline) {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20 animate-pulse">
          <WifiOff className="w-3.5 h-3.5" />
          CELLULAR DISCONNECT ({daemonState.bufferedPingsCount} BUFFERED)
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-blue-500/10 text-blue-400 border border-blue-500/20">
        <span className="w-2 h-2 rounded-full bg-blue-400 animate-ping"></span>
        ON DUTY (LIVE TELEMETRY)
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
        <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-3xl p-6 text-center space-y-5 shadow-2xl">
          <div className="w-16 h-16 mx-auto rounded-3xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <AlertTriangle className="w-8 h-8" />
          </div>
          <div className="space-y-1.5">
            <span className="text-[10px] font-mono uppercase tracking-widest text-amber-400 font-bold">
              404 • Route Not Found
            </span>
            <h1 className="text-xl font-black text-white">Kiosk Path Unavailable</h1>
            <p className="text-xs text-slate-400">
              The Driver Console page <span className="font-mono text-slate-200">{currentPathname}</span> does not exist.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.location.assign('/')}
            className="w-full py-3.5 px-4 rounded-2xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-extrabold uppercase tracking-wider active:scale-95 transition-all cursor-pointer"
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
        <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-3xl p-6 text-center space-y-4 shadow-2xl">
          <div className="w-16 h-16 mx-auto rounded-3xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
            <Check className="w-8 h-8 stroke-[2.5]" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">Shift Concluded</h2>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              Bus has been successfully released and duty returned to primary driver. You can safely close this browser tab or window.
            </p>
          </div>
          <button
            onClick={() => window.close()}
            className="w-full py-3.5 px-4 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs tracking-wider uppercase transition-colors cursor-pointer"
          >
            Close Window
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
        className="min-h-screen bg-[#0b0f17] text-slate-100 font-sans flex items-center justify-center p-4 selection:bg-blue-500/30 selection:text-blue-200"
        style={{
          paddingTop: 'calc(max(env(safe-area-inset-top, 0px), 1rem) + 0.5rem)',
          paddingBottom: 'calc(max(env(safe-area-inset-bottom, 0px), 1rem) + 0.5rem)',
        }}
      >
        <div className="w-full max-w-md space-y-6">
          {/* App Branding Header */}
          <div className="text-center space-y-3">
            <div className="inline-flex p-4 rounded-3xl bg-blue-600 p-0.5 shadow-xl shadow-blue-950/40">
              <div className="bg-slate-950 p-4 rounded-[22px]">
                <Bus className="w-10 h-10 text-blue-400" />
              </div>
            </div>
            <div>
              <h1 className="text-2xl font-black tracking-tight text-white">ANITS CAPTAIN CONSOLE</h1>
              <p className="text-xs text-slate-400 mt-1">Driver Kiosk Telemetry & Emergency Dispatch Portal</p>
            </div>
          </div>

          {/* Login Glass Card */}
          {/* Claiming Delegated Pass Loading Banner */}
          {isClaimingTicket && (
            <div className="glass-card rounded-3xl p-5 border border-cyan-500/40 bg-cyan-950/40 flex items-center gap-3 text-cyan-300">
              <div className="w-5 h-5 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin shrink-0" />
              <div>
                <p className="font-bold text-xs text-white">Validating Shift Handover Pass...</p>
                <p className="text-[11px] text-cyan-300/80">Claiming temporary driver credentials from QR ticket</p>
              </div>
            </div>
          )}

          {claimError && (
            <div className="bg-rose-500/10 border border-rose-500/30 rounded-2xl p-4 text-xs text-rose-300 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{claimError}</span>
              </div>
              <button
                onClick={() => setClaimError(null)}
                className="text-rose-400 hover:text-white text-xs font-bold cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          <div className="glass-card rounded-3xl p-6 space-y-5 border border-slate-800">
            <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
              <Lock className="w-4 h-4 text-blue-400" />
              <h2 className="text-sm font-bold text-white uppercase tracking-wider">Captain Authentication</h2>
            </div>

            {loginError && (
              <div className="bg-rose-500/10 border border-rose-500/30 rounded-2xl p-3 text-xs text-rose-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Driver Email</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="captain@transport.college.edu"
                    className="w-full bg-slate-950/80 border border-slate-800 rounded-xl pl-10 pr-4 py-3 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-blue-500 transition-colors"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Captain Password</label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                  <input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full bg-slate-950/80 border border-slate-800 rounded-xl pl-10 pr-4 py-3 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-blue-500 transition-colors"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoggingIn}
                className="w-full min-h-[54px] py-3.5 px-4 rounded-xl font-bold text-xs tracking-wider uppercase bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-950/50 transition-all transform active:scale-98 disabled:opacity-50 cursor-pointer"
              >
                {isLoggingIn ? 'Authenticating...' : 'Sign In To Captain Console'}
              </button>
            </form>
          </div>

          <p className="text-center text-[11px] text-slate-500">
            🔒 Captain accounts are provisioned by College Transport Authority.
          </p>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // AUTHENTICATED CAPTAIN CONSOLE (Dynamic State)
  // ---------------------------------------------------------------------------
  const user = session.user;
  const maxCapacity = user.capacity || 55;
  const activeCorridor = {
    id: user.assignedRouteId || CAMPUS_CORRIDORS[0]!.id,
    routeNumber: routeManifest?.routeNumber || user.routeNumber || 'UNASSIGNED',
    name: routeManifest?.name || user.routeName || 'No Active Corridor',
  };

  // Radial progress math for SOS press-and-hold (circle radius 44, circumference ~276.46)
  const RADIUS = 44;
  const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
  const strokeDashoffset = CIRCUMFERENCE * (1 - sosHoldProgress / 100);

  // Dynamic header top padding accounting for notch and fullscreen mode
  const headerTopPadding = isFullscreen
    ? 'calc(max(env(safe-area-inset-top, 0px), 1.5rem) + 0.5rem)'
    : 'calc(max(env(safe-area-inset-top, 0px), 0.5rem) + 0.5rem)';

  return (
    <div className="min-h-screen bg-[#0b0f17] text-slate-100 font-sans pb-16 selection:bg-blue-500/30 selection:text-blue-200">
      {/* Top Header Bar (Opaque background prevents content bleed-through on scroll) */}
      <header
        className="sticky top-0 z-50 bg-[#0b0f17] px-3 sm:px-4 pb-3 flex items-center justify-between border-b border-slate-800 shadow-md shadow-black/40 transition-[padding] duration-200"
        style={{ paddingTop: headerTopPadding }}
      >
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 mr-2">
          <div className="relative shrink-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-blue-600 p-0.5 shadow-lg shadow-blue-950/40">
              <div className="w-full h-full bg-slate-950 rounded-[14px] flex items-center justify-center">
                <Bus className="w-5 h-5 sm:w-6 sm:h-6 text-blue-400" />
              </div>
            </div>
            <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 sm:w-3.5 sm:h-3.5 bg-blue-500 border-2 border-slate-950 rounded-full"></span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <h1 className="font-bold text-sm sm:text-base tracking-tight text-white truncate">{user.name}</h1>
              <span className="bg-blue-500/20 text-blue-300 text-[9px] sm:text-[10px] font-bold px-1.5 py-0.5 rounded border border-blue-500/30 flex items-center gap-1 shrink-0">
                <UserCheck className="w-3 h-3 text-blue-400" />
                <span className="hidden xs:inline">VERIFIED</span>
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-400 flex items-center gap-1 mt-0.5 truncate">
              <span className="truncate">{user.licensePlate || user.busNumber}</span>
              <span>•</span>
              <span className="text-sky-400 font-medium shrink-0">{activeCorridor.routeNumber}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {!user.isDelegated && (
            <button
              onClick={() => setIsRouteModalOpen(true)}
              className="glass-button p-2 sm:p-2.5 rounded-xl text-sky-400 hover:text-sky-300 hover:bg-sky-500/10 border border-sky-500/30 flex items-center gap-1.5 text-xs font-semibold active:scale-95 cursor-pointer"
              title="Configure Route / Import KML & GPX"
            >
              <RouteIcon className="w-4 h-4" />
              <span className="hidden sm:inline">Route</span>
            </button>
          )}

          {!user.isDelegated && (
            <button
              onClick={() => setIsDelegateModalOpen(true)}
              className="glass-button p-2 sm:p-2.5 rounded-xl text-amber-400 hover:text-amber-300 hover:bg-amber-500/10 border border-amber-500/30 flex items-center gap-1.5 text-xs font-semibold active:scale-95 cursor-pointer"
              title="Handover Bus / Generate QR Pass"
            >
              <QrCode className="w-4 h-4" />
              <span className="hidden sm:inline">Handover</span>
            </button>
          )}

          <button
            onClick={toggleFullscreen}
            className="glass-button p-2 sm:p-2.5 rounded-xl text-slate-300 hover:text-white flex items-center gap-1.5 text-xs font-medium active:scale-95"
            title="Toggle Fullscreen Mode"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span className="hidden sm:inline">{isFullscreen ? 'Exit' : 'Fullscreen'}</span>
          </button>

          <button
            onClick={handleLogout}
            className="glass-button p-2 sm:p-2.5 rounded-xl text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 border border-rose-500/20 flex items-center gap-1.5 text-xs font-medium active:scale-95"
            title="Sign Out"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </header>

      {/* Main Kiosk Content Area */}
      <main
        className="max-w-md mx-auto px-4 pt-4 space-y-4"
        style={{ paddingBottom: 'calc(max(env(safe-area-inset-bottom, 0px), 1rem) + 2rem)' }}
      >
        {/* Amber Delegated Shift Active HUD Banner (Substitute View) */}
        {user.isDelegated && (
          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/40 text-amber-300 text-xs flex items-center justify-between gap-3 shadow-lg shadow-amber-950/20">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-1.5 rounded-xl bg-amber-500/20 border border-amber-500/30 text-amber-400 shrink-0">
                <UserCheck className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="font-bold text-amber-200 truncate">Delegated Shift Active</p>
                <p className="text-[11px] text-amber-400/80 truncate">
                  Acting for {user.parentDriverName || 'Primary Captain'} • Auto-expires in 4 hrs
                </p>
              </div>
            </div>
            <button
              onClick={handleEndDelegatedShift}
              className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] tracking-wide uppercase transition-colors shrink-0 shadow cursor-pointer active:scale-95"
            >
              Release Bus
            </button>
          </div>
        )}

        {/* Parent Driver: Active Delegation Lockout Banner (Parent View - Item 3.1) */}
        {!user.isDelegated && parentDelegationActive?.activeSession && (
          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/40 text-amber-300 text-xs space-y-2.5 shadow-lg shadow-amber-950/20">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <div className="p-1.5 rounded-xl bg-amber-500/20 border border-amber-500/30 text-amber-400 shrink-0">
                  <UserCheck className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-amber-200 truncate">Shift Delegated — Telemetry Paused</p>
                  <p className="text-[11px] text-amber-400/80 truncate">
                    Substitute <span className="font-semibold text-white">{parentDelegationActive.activeSession.delegateName || 'Relief Driver'}</span> is on duty
                  </p>
                </div>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold border border-amber-500/30 shrink-0">
                LOCKED
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-snug">
              Telemetry transmission is locked for parent driver while substitute is active. Tap below to revoke delegation and take back control.
            </p>
            <button
              onClick={async () => {
                if (!confirm('Revoke substitute driver access and take back control of your bus?')) return;
                await AuthService.revokeDelegation(session.token, parentDelegationActive.activeSession?.jti);
                setParentDelegationActive(null);
              }}
              className="w-full py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer active:scale-98"
            >
              Revoke Delegation & Take Back Bus
            </button>
          </div>
        )}

        {/* Status Bar */}
        <div className="flex items-center justify-between px-1">
          {getStatusBadge()}
          <div className="flex items-center gap-2 text-xs text-slate-400">
            {daemonState.isRunning && (
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                  daemonState.wakeLockActive
                    ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                    : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                }`}
                title="Browser tabs pause GPS when minimized or locked; keep console visible for continuous telemetry"
              >
                {daemonState.wakeLockActive ? 'Screen Awake' : 'Keep Tab Visible'}
              </span>
            )}
            <span className="flex items-center gap-1">
              <Wifi className="w-3.5 h-3.5 text-blue-400" />
              5s
            </span>
          </div>
        </div>

        {/* Off-Route Detour Warning Banner (Sprint 18) */}
        {daemonState.isOffRoute && daemonState.isRunning && (
          <div className="p-3.5 rounded-2xl bg-amber-500/15 border-2 border-amber-500/50 text-amber-200 text-xs space-y-1.5 shadow-lg shadow-amber-950/30 animate-in fade-in duration-200">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-amber-400 flex items-center gap-2 text-xs">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                Off-Route Detour Detected
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/25 text-amber-300 font-bold border border-amber-500/40">
                ~{daemonState.deviationMeters}m off corridor
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-snug">
              Vehicle has diverged from the designated polyline corridor for over 45 seconds. Stop ETAs are temporarily paused. Detour alert will auto-clear once you return within 150m of the corridor.
            </p>
          </div>
        )}

        {/* ACTIVE SOS EMERGENCY BANNER (If Incident Triggered) */}
        {activeIncident && (
          <div className="glass-card-rose rounded-3xl p-5 border-2 border-rose-500 space-y-3 glow-rose animate-pulse">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 bg-rose-600 rounded-2xl text-white">
                  <ShieldAlert className="w-6 h-6 animate-spin-slow" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-black tracking-wider uppercase text-rose-300 bg-rose-950/80 px-2 py-0.5 rounded border border-rose-500/40">
                      INCIDENT {activeIncident.incidentId}
                    </span>
                    <span className="text-[10px] text-rose-200   font-bold">
                      {Math.floor(sosElapsedSeconds / 60)}m {sosElapsedSeconds % 60}s ago
                    </span>
                  </div>
                  <h3 className="text-sm font-extrabold text-white mt-1">
                    {SOS_REASON_LABELS[activeIncident.reason]?.label}
                  </h3>
                </div>
              </div>

              <span className="px-2.5 py-1 rounded-xl bg-rose-500/20 text-rose-300   text-[11px] font-bold border border-rose-500/30">
                {PASSENGER_BAND_LABELS[activeIncident.strandedPassengerBand]?.label}
              </span>
            </div>

            <p className="text-xs text-rose-200/90 leading-relaxed">
              📡 Emergency alert broadcasted. Control tower is sweeping nearby relief buses within 5km radius.
            </p>

            <div className="pt-1 flex items-center gap-2">
              <button
                onClick={handleResolveSos}
                className="w-full min-h-[54px] py-3 px-4 rounded-xl font-bold text-xs uppercase tracking-wider bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center gap-2 shadow-lg shadow-rose-950/80 transition-all active:scale-95"
              >
                <Check className="w-4 h-4 stroke-[3]" />
                RELIEF ARRIVED • RESOLVE INCIDENT
              </button>
            </div>
          </div>
        )}

        {daemonState.isRunning && daemonState.lastError && (
          <div className="bg-amber-950/70 border border-amber-500/50 rounded-2xl p-3.5 flex items-start gap-2.5 text-amber-200 shadow-lg">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs leading-snug">
              <span className="font-bold text-amber-300 block">Telemetry Delivery Warning</span>
              <span className="text-amber-100/90">{daemonState.lastError}</span>
            </div>
          </div>
        )}

        {/* ======================================================================= */}
        {/* REFERENCE B: SAMSARA CARD-STACK KIOSK (Modular Fleet Manifest)         */}
        {/* ======================================================================= */}

        {/* CARD 1: COMMAND & SHIFT MANIFEST (The Shift Controller Card) */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
            <div>
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                Vehicle & Shift Manifest
              </span>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-sm font-black text-white   bg-slate-950 px-2 py-0.5 rounded border border-slate-800">
                  {user.licensePlate || user.busNumber || 'UNASSIGNED'}
                </span>
                {user.licensePlate && user.busNumber && (
                  <span className="text-[11px] font-mono text-slate-400">
                    {user.busNumber}
                  </span>
                )}
              </div>
            </div>

            <span className={`text-[11px] font-bold px-2.5 py-1 mt-3 rounded-full flex items-center gap-1.5 bg-blue-500/20 text-blue-300 border border-blue-500/30`}>
              <span className="text-xs font-bold text-sky-400">{activeCorridor.routeNumber}</span>
            </span>
          </div>

          <div className="flex items-center justify-between text-xs">
            <div>
              <span className="text-slate-400 text-[11px] block">Assigned Corridor</span>
              <span className="text-white font-medium text-xs truncate max-w-[220px] block mt-0.5">
                {activeCorridor.name}
              </span>
            </div>

            <div className="text-right">
              <span className="text-slate-400 text-[11px] flex items-center justify-end gap-1">
                <Clock className="w-3 h-3 text-slate-500" /> Shift Duration
              </span>
              <span className="text-white   font-bold text-xs block mt-0.5 tabular-nums">
                {daemonState.isRunning ? formatDuration(shiftDurationSeconds) : '--:--'}
              </span>
            </div>
          </div>

          <button
            onClick={handleToggleTracking}
            disabled={Boolean(!user.isDelegated && parentDelegationActive?.activeSession)}
            style={{ minHeight: '56px' }}
            className={`w-full py-3 px-4 rounded-xl font-bold text-md tracking-wider flex items-center justify-center gap-2.5 transition-all transform active:scale-98 shadow-lg ${
              !user.isDelegated && parentDelegationActive?.activeSession
                ? 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
                : daemonState.isRunning
                ? 'bg-rose-600 hover:bg-rose-500 text-white border border-rose-500/40 shadow-rose-950/40 cursor-pointer'
                : 'bg-blue-600 hover:bg-blue-500 text-white shadow-blue-950/50 cursor-pointer'
            }`}
          >
            {!user.isDelegated && parentDelegationActive?.activeSession ? (
              <>
                <Lock className="w-4 h-4" />
                TELEMETRY PAUSED (DELEGATED)
              </>
            ) : daemonState.isRunning ? (
              <>
                <Square className="w-4 h-4 fill-current" />
                END SHIFT (OFFLINE)
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current ml-0.5" />
                START SHIFT (ONLINE)
              </>
            )}
          </button>
        </div>

        {/* EMERGENCY BREAKDOWN DISPATCH (Placed after Card 1 - Smooth Slide-in on Shift Start) */}
        <div
          className={`transition-all duration-500 ease-in-out overflow-hidden ${daemonState.isRunning || activeIncident
              ? 'max-h-96 opacity-100 transform mb-4 translate-y-0 my-0'
              : 'max-h-0 opacity-0 transform -translate-y-2 pointer-events-none'
            }`}
        >
          <div className="bg-slate-900/90 border-2 border-rose-500/50 rounded-2xl p-4 sm:p-5 space-y-3 relative overflow-hidden shadow-xl shadow-rose-950/20">
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded border border-rose-500/20">
                Active Transit Safety Safeguard
              </span>
              <span className="text-[10px] text-slate-400  ">2s Accidental Guard</span>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-extrabold text-white">Broadcast Emergency SOS</h3>
                <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                  {isHoldingSos ? (
                    <span className="text-rose-400 font-bold animate-pulse">
                      Hold firmly... {((2000 - (sosHoldProgress / 100) * 2000) / 1000).toFixed(1)}s
                    </span>
                  ) : activeIncident ? (
                    <span className="text-rose-400 font-semibold">Incident broadcast active</span>
                  ) : (
                    <span>Hold 2 seconds to initiate relief bus dispatch</span>
                  )}
                </p>
              </div>

              <div className="relative w-20 h-20 flex items-center justify-center shrink-0 select-none touch-none">
                <svg className="w-20 h-20 -rotate-90 transform" viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r={RADIUS} className="stroke-slate-800/80" strokeWidth="6" fill="transparent" />
                  <circle
                    cx="50"
                    cy="50"
                    r={RADIUS}
                    className="stroke-rose-500 transition-all duration-75 ease-linear"
                    strokeWidth="6"
                    strokeDasharray={CIRCUMFERENCE}
                    strokeDashoffset={strokeDashoffset}
                    strokeLinecap="round"
                    fill="transparent"
                  />
                </svg>

                <button
                  type="button"
                  onPointerDown={startSosHold}
                  onPointerUp={cancelSosHold}
                  onPointerLeave={cancelSosHold}
                  onPointerCancel={cancelSosHold}
                  disabled={Boolean(activeIncident)}
                  className={`absolute w-14 h-14 rounded-full flex flex-col items-center justify-center transition-all transform active:scale-95 shadow-md ${activeIncident
                      ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      : isHoldingSos
                        ? 'bg-rose-500 text-white scale-105 shadow-rose-600/80'
                        : 'bg-rose-600 hover:bg-rose-500 text-white shadow-rose-900/60'
                    }`}
                  style={{ minWidth: '56px', minHeight: '56px' }}
                  aria-label="Hold 2 seconds to trigger SOS Breakdown"
                >
                  <AlertOctagon className={`w-6 h-6 ${isHoldingSos ? 'animate-bounce' : ''}`} />
                  <span className="text-[9px] font-black tracking-wider uppercase mt-0.5">
                    {isHoldingSos ? `${sosHoldProgress}%` : 'SOS'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* CARD 2: DYNAMIC ROUTE MANIFEST & STOP SEQUENCE (APSRTC 3-Stop Sliding Window) */}
        {(() => {
          const totalStops = routeManifest?.stops.length || 0;
          const stops = routeManifest?.stops || [];

          interface DisplayRow {
            stopId: string;
            name: string;
            code: string;
            stopOrder: number;
            hasBus: boolean;
            isPassed: boolean;
            isTerminus: boolean;
            statusText: string;
          }

          const displayRows: DisplayRow[] = [];

          if (stops.length > 0) {
            if (activeStopIndex === 0) {
              displayRows.push({
                stopId: stops[0]!.stopId,
                name: stops[0]!.name,
                code: stops[0]!.code,
                stopOrder: 1,
                hasBus: true,
                isPassed: false,
                isTerminus: false,
                statusText: 'Origin Terminal • Current Stop',
              });
              if (stops.length > 1) {
                displayRows.push({
                  stopId: stops[1]!.stopId,
                  name: stops[1]!.name,
                  code: stops[1]!.code,
                  stopOrder: 2,
                  hasBus: false,
                  isPassed: false,
                  isTerminus: stops.length === 2,
                  statusText: `+${stops[1]!.estimatedMinutesFromStart}m Scheduled`,
                });
              }
              if (stops.length > 2) {
                displayRows.push({
                  stopId: stops[2]!.stopId,
                  name: stops[2]!.name,
                  code: stops[2]!.code,
                  stopOrder: 3,
                  hasBus: false,
                  isPassed: false,
                  isTerminus: stops.length === 3,
                  statusText: `+${stops[2]!.estimatedMinutesFromStart}m Scheduled`,
                });
              }
            } else if (activeStopIndex >= totalStops - 1) {
              if (totalStops > 2) {
                const p2 = stops[totalStops - 3]!;
                displayRows.push({
                  stopId: p2.stopId,
                  name: p2.name,
                  code: p2.code,
                  stopOrder: p2.stopOrder,
                  hasBus: false,
                  isPassed: true,
                  isTerminus: false,
                  statusText: 'Departed',
                });
              }
              if (totalStops > 1) {
                const p1 = stops[totalStops - 2]!;
                displayRows.push({
                  stopId: p1.stopId,
                  name: p1.name,
                  code: p1.code,
                  stopOrder: p1.stopOrder,
                  hasBus: false,
                  isPassed: true,
                  isTerminus: false,
                  statusText: 'Departed',
                });
              }
              const cur = stops[totalStops - 1]!;
              displayRows.push({
                stopId: cur.stopId,
                name: cur.name,
                code: cur.code,
                stopOrder: cur.stopOrder,
                hasBus: true,
                isPassed: false,
                isTerminus: true,
                statusText: 'Route Terminus • Destination Reached',
              });
            } else {
              const prev = stops[activeStopIndex - 1]!;
              const cur = stops[activeStopIndex]!;
              const next = stops[activeStopIndex + 1]!;

              displayRows.push({
                stopId: prev.stopId,
                name: prev.name,
                code: prev.code,
                stopOrder: prev.stopOrder,
                hasBus: false,
                isPassed: true,
                isTerminus: false,
                statusText: 'Departed',
              });
              displayRows.push({
                stopId: cur.stopId,
                name: cur.name,
                code: cur.code,
                stopOrder: cur.stopOrder,
                hasBus: true,
                isPassed: false,
                isTerminus: false,
                statusText: `Active Geofenced Target • ~${cur.geofenceRadiusMeters}m Zone`,
              });
              displayRows.push({
                stopId: next.stopId,
                name: next.name,
                code: next.code,
                stopOrder: next.stopOrder,
                hasBus: false,
                isPassed: false,
                isTerminus: activeStopIndex + 1 === totalStops - 1,
                statusText: `+${next.estimatedMinutesFromStart}m Scheduled`,
              });
            }
          }

          return (
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-sky-400" />
                  Route Manifest (3-Stop Window)
                </span>
                <span className="text-[10px] font-bold text-blue-300 bg-blue-500/15 px-2 py-0.5 rounded border border-blue-500/30">
                  Stop {activeStopIndex + 1} of {totalStops}
                </span>
              </div>

              <div className="relative space-y-3 text-xs">
                {loadingManifest && !routeManifest ? (
                  <div className="space-y-2.5 py-2 animate-pulse" role="status" aria-label="Loading corridor stops">
                    {[1, 2, 3].map((row) => (
                      <div key={row} className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-950/70 border border-slate-800/80">
                        <div className="w-6 h-6 rounded-full bg-slate-800 shrink-0" />
                        <div className="flex-1 space-y-1.5">
                          <div className="h-3 w-36 rounded bg-slate-800" />
                          <div className="h-2.5 w-24 rounded bg-slate-800/70" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <>
                {displayRows.length > 1 && (
                  <div className="absolute left-[18px] top-[20px] bottom-[20px] w-[2px] bg-slate-800 rounded-full z-0" />
                )}

                {displayRows.map((row) => (
                  <div
                    key={row.stopId}
                    className={`flex items-center gap-3 p-3 rounded-xl border relative z-10 transition-all ${
                      row.hasBus
                        ? 'bg-slate-950/95 border-blue-500/60 shadow-lg shadow-blue-950/30'
                        : row.isPassed
                        ? 'bg-slate-950/40 border-slate-800/60 text-slate-400'
                        : 'bg-slate-950/30 border-slate-800/40 text-slate-400 opacity-70'
                    }`}
                  >
                    <div className="w-6 h-6 flex items-center justify-center shrink-0">
                      {row.hasBus ? (
                        <div
                          className="w-7 h-7 rounded-full bg-blue-600 text-white flex items-center justify-center shadow-lg shadow-blue-500/50 border border-slate-950 scale-105"
                          title="Bus Current Position"
                        >
                          <Bus className="w-3.5 h-3.5 fill-current" />
                        </div>
                      ) : row.isPassed ? (
                        <div className="w-5 h-5 rounded-full bg-slate-800 flex items-center justify-center text-blue-400 border border-slate-700">
                          <Check className="w-3 h-3 stroke-[3]" />
                        </div>
                      ) : row.isTerminus ? (
                        <div className="w-5 h-5 rounded-full border border-amber-500/50 bg-amber-500/10 flex items-center justify-center text-amber-400">
                          <Flag className="w-2.5 h-2.5" />
                        </div>
                      ) : (
                        <div className="w-5 h-5 rounded-full border border-slate-700 bg-slate-900 flex items-center justify-center text-[10px] text-slate-400 font-mono">
                          {row.stopOrder}
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`truncate text-xs ${
                            row.hasBus
                              ? 'font-extrabold text-white text-sm'
                              : row.isPassed
                              ? 'font-semibold text-slate-400 line-through'
                              : 'font-medium text-slate-300'
                          }`}
                        >
                          {row.name}
                        </span>
                      </div>
                      <span className="text-[9px] text-slate-400 block mt-0.5">
                        {row.code} • {row.statusText}
                      </span>
                    </div>

                    <span
                      className={`text-[10px] px-2 py-0.5 rounded font-bold shrink-0 tabular-nums ${
                        row.hasBus
                          ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                          : row.isPassed
                          ? 'bg-slate-900 text-slate-500'
                          : 'bg-slate-900 text-slate-400 border border-slate-800'
                      }`}
                    >
                      {row.hasBus ? 'Active Target' : row.isPassed ? 'Departed' : `Stop #${row.stopOrder}`}
                    </span>
                  </div>
                ))}
                  </>
                )}
              </div>
            </div>
          );
        })()}

        {/* CARD 3: PASSENGER LOAD MANAGEMENT (Large Tactile Stepper) */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-sky-400" />
              Passenger Load Management
            </span>
            <span className={`text-xs font-bold px-2 py-0.5 rounded border tabular-nums ${passengerCount / maxCapacity > 0.85
              ? 'bg-rose-500/20 text-rose-300 border-rose-500/30'
              : passengerCount / maxCapacity > 0.65
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                : 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
              }`}>
              {Math.round((passengerCount / maxCapacity) * 100)}% Capacity
            </span>
          </div>

          {/* Segmented Capacity Progress Bar */}
          <div className="w-full bg-slate-950 rounded-full h-2 overflow-hidden border border-slate-800 flex">
            <div
              className={`h-full transition-all duration-300 ${passengerCount / maxCapacity > 0.85 ? 'bg-rose-500' : passengerCount / maxCapacity > 0.65 ? 'bg-amber-500' : 'bg-blue-500'
                }`}
              style={{ width: `${Math.min(100, Math.round((passengerCount / maxCapacity) * 100))}%` }}
            ></div>
          </div>

          <div className="flex items-center justify-between gap-4 pt-1">
            <button
              onClick={() => handlePassengerChange(-1)}
              style={{ width: '72px', height: '72px' }}
              className="rounded-2xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-2xl flex items-center justify-center active:scale-90 border border-slate-700 shadow-md transition-transform cursor-pointer"
              aria-label="Decrease passenger count"
            >
              -
            </button>

            <div className="text-center">
              <span className="text-3xl font-black text-white tabular-nums">{passengerCount}</span>
              <span className="text-xs text-slate-400 font-medium block">/ {maxCapacity} Seats</span>
            </div>

            <button
              onClick={() => handlePassengerChange(1)}
              style={{ width: '72px', height: '72px' }}
              className="rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-2xl flex items-center justify-center active:scale-90 shadow-lg shadow-blue-950/40 transition-transform cursor-pointer"
              aria-label="Increase passenger count"
            >
              +
            </button>
          </div>
        </div>

        {/* CARD 4: VEHICLE TELEMATICS & DIAGNOSTICS (2x2 Grid) */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Gauge className="w-3.5 h-3.5 text-sky-400" />
              In-Cab Telematics & System Health
            </span>
            <span className="text-[10px]   text-slate-400">5s Live Cycle</span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            {/* Speedometer */}
            <div className="bg-slate-950/70 p-3 rounded-xl border border-slate-800/80">
              <span className="text-[10px] text-slate-400 uppercase font-semibold block">Vehicle Speed</span>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-2xl font-black text-white tabular-nums">{daemonState.currentSpeed}</span>
                <span className="text-[10px] font-bold text-sky-400">km/h</span>
              </div>
              <span className="text-[10px] text-slate-400   block mt-0.5 truncate">{daemonState.currentHeading}° Heading</span>
            </div>

            {/* Pings & Buffer */}
            <div className="bg-slate-950/70 p-3 rounded-xl border border-slate-800/80">
              <span className="text-[10px] text-slate-400 uppercase font-semibold block">Telemetry Pings</span>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-2xl font-black text-white tabular-nums">{daemonState.totalPingsEmitted}</span>
                <span className="text-[10px] font-bold text-slate-400">sent</span>
              </div>
              <span className={`text-[10px]   block mt-0.5 ${daemonState.bufferedPingsCount > 0 ? 'text-amber-400' : 'text-slate-400'}`}>
                Buffer: {daemonState.bufferedPingsCount}/20
              </span>
            </div>

            {/* Battery Shield */}
            <div className="col-span-2 bg-slate-950/70 p-2.5 rounded-xl border border-slate-800/80 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BatteryCharging className="w-4 h-4 text-sky-400" />
                <div>
                  <span className="text-xs font-bold text-white block">Android Battery Doze Shield</span>
                  <span className="text-[10px] text-slate-400 block">{batteryStatus}</span>
                </div>
              </div>
              <button
                onClick={handleRequestExemption}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold text-sky-300 hover:text-sky-200 bg-slate-800 hover:bg-slate-700 transition-colors cursor-pointer"
              >
                Re-check
              </button>
            </div>
          </div>
        </div>
      </main>
      {/* ----------------------------------------------------------------------- */}
      {/* 1-TAP SOS BREAKDOWN CONFIRMATION MODAL (Sprint 9 Task 3)               */}
      {/* ----------------------------------------------------------------------- */}
      {isSosModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-md animate-fade-in overflow-y-auto"
          style={{ paddingBottom: 'calc(max(env(safe-area-inset-bottom, 0px), 0.75rem) + 0.5rem)' }}
        >
          <div className="w-full max-w-md bg-slate-900 border-2 border-rose-500/70 rounded-3xl p-5 sm:p-6 space-y-5 shadow-2xl shadow-rose-950/80">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-rose-600 text-white">
                  <AlertOctagon className="w-5 h-5 animate-pulse" />
                </div>
                <div>
                  <h3 className="font-black text-sm text-white uppercase tracking-wider">
                    Confirm Emergency Breakdown
                  </h3>
                  <p className="text-[11px] text-rose-300">Fastify & BullMQ Immediate Relief Sweep</p>
                </div>
              </div>
              <button
                onClick={() => setIsSosModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-white bg-slate-800/80 hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 1-Tap Passenger Band Selector (4 Buttons) */}
            <div className="space-y-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-300">
                Stranded Passenger Load (Auto-detected)
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['BAND_A_UNDER_15', 'BAND_B_15_TO_30', 'BAND_C_30_TO_50', 'BAND_D_OVER_50'] as PassengerBand[]).map(
                  (band) => {
                    const info = PASSENGER_BAND_LABELS[band];
                    const isSelected = selectedBand === band;
                    return (
                      <button
                        key={band}
                        type="button"
                        onClick={() => setSelectedBand(band)}
                        style={{ minHeight: '56px' }}
                        className={`p-3 rounded-2xl text-left border transition-all active:scale-95 ${isSelected
                          ? 'bg-rose-500/20 border-rose-500 text-white shadow-md shadow-rose-950/50'
                          : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                          }`}
                      >
                        <span className={`block font-black text-sm ${isSelected ? 'text-rose-300' : 'text-slate-200'}`}>
                          {info.label}
                        </span>
                        <span className="block text-[10px] text-slate-400 truncate mt-0.5">
                          {info.countDesc}
                        </span>
                      </button>
                    );
                  }
                )}
              </div>
            </div>

            {/* Breakdown Reason Selector */}
            <div className="space-y-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-300">
                Primary Incident Cause
              </label>
              <div className="grid grid-cols-1 gap-1.5">
                {(
                  [
                    'MECHANICAL_BREAKDOWN',
                    'ACCIDENT',
                    'MEDICAL_EMERGENCY',
                    'ROAD_BLOCKED',
                    'OTHER',
                  ] as SosReason[]
                ).map((reason) => {
                  const info = SOS_REASON_LABELS[reason];
                  const isSelected = selectedReason === reason;
                  return (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => setSelectedReason(reason)}
                      style={{ minHeight: '48px' }}
                      className={`px-3.5 py-2.5 rounded-xl text-left border flex items-center justify-between transition-all active:scale-98 ${isSelected
                        ? 'bg-rose-600/30 border-rose-500 text-white'
                        : 'bg-slate-950/50 border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                    >
                      <div>
                        <span className={`block font-bold text-xs ${isSelected ? 'text-rose-200' : 'text-slate-300'}`}>
                          {info.label}
                        </span>
                        <span className="block text-[10px] text-slate-500">{info.description}</span>
                      </div>
                      {isSelected && <Check className="w-4 h-4 text-rose-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optional Notes */}
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">
                Field Notes (Optional)
              </label>
              <input
                type="text"
                value={sosNotes}
                onChange={(e) => setSosNotes(e.target.value)}
                placeholder="e.g. Near Anandapuram junction, radiator blown"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-rose-500"
              />
            </div>

            {/* Modal Actions (Primary Red Button Meets 72px touch target) */}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={handleConfirmSosTrigger}
                disabled={isSubmittingSos}
                style={{ minHeight: '72px' }}
                className="w-full py-4 px-6 rounded-2xl font-black text-sm tracking-wider uppercase bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center gap-2 shadow-xl shadow-rose-950/80 transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
              >
                <ShieldAlert className="w-6 h-6 stroke-[2.5]" />
                {isSubmittingSos ? 'Broadcasting Emergency...' : 'EMIT EMERGENCY SOS BROADCAST'}
              </button>

              <button
                type="button"
                onClick={() => setIsSosModalOpen(false)}
                className="w-full py-3 rounded-xl text-xs font-bold text-slate-400 hover:text-slate-200 transition-colors"
              >
                CANCEL / FALSE ALARM
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Ephemeral Delegation QR Modal */}
      {session && !session.user.isDelegated && (
        <DelegateShiftModal
          token={session.token}
          driverName={session.user.name}
          busNumber={session.user.licensePlate || session.user.busNumber || 'CAMPUS-01'}
          isOpen={isDelegateModalOpen}
          onClose={() => setIsDelegateModalOpen(false)}
        />
      )}

      {/* Driver & Bus In-Charge Route Configuration Kiosk (Sprint 21) */}
      {session && (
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
      )}
    </div>
  );
};

export default App;
