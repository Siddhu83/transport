import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Bus,
  Plus,
  Search,
  Pencil,
  Trash2,
  Route as RouteIcon,
  AlertCircle,
  Loader2,
  X,
  RefreshCw,
} from 'lucide-react';
import { ENDPOINTS } from '../../config/api';
import { AuthService } from '../../services/AuthService';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { BusFormPayload, BusStatus, FleetBusRecord, FleetRouteRef } from '../../types/fleet';
import { BusOnboardingModal } from '../../components/admin/BusOnboardingModal';

type FilterTab = 'ALL' | BusStatus;

const STATUS_BADGE_MAP: Record<BusStatus, { label: string; className: string; dotClass: string }> = {
  ACTIVE: {
    label: 'Active',
    className: 'bg-emerald-500/12 text-emerald-400 border-emerald-500/25',
    dotClass: 'bg-emerald-400',
  },
  MAINTENANCE: {
    label: 'Maintenance',
    className: 'bg-amber-500/12 text-amber-400 border-amber-500/25',
    dotClass: 'bg-amber-400',
  },
  INACTIVE: {
    label: 'Inactive',
    className: 'bg-slate-500/15 text-slate-300 border-slate-700',
    dotClass: 'bg-slate-400',
  },
  EMERGENCY: {
    label: 'SOS',
    className: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
    dotClass: 'bg-rose-400',
  },
};

export const FleetManager: React.FC = () => {
  const navigate = useNavigate();

  useDocumentTitle(
    'Fleet Manager',
    'Super Admin fleet registry, bus CRUD, corridor assignment, and driver/in-charge credentials.'
  );

  const [buses, setBuses] = useState<FleetBusRecord[]>([]);
  const [routes, setRoutes] = useState<FleetRouteRef[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<FilterTab>('ALL');

  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [editingBus, setEditingBus] = useState<FleetBusRecord | null>(null);

  const [deletingBus, setDeletingBus] = useState<FleetBusRecord | null>(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState<boolean>(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadFleetAndRoutes = useCallback(async () => {
    setLoading(true);
    setErrorBanner(null);
    try {
      const headers = AuthService.getAuthHeaders();
      const [busesRes, routesRes] = await Promise.all([
        fetch(ENDPOINTS.BUSES_LIST, { headers }),
        fetch(ENDPOINTS.ROUTES_LIST, { headers }),
      ]);

      if (busesRes.status === 401 || busesRes.status === 403) {
        AuthService.notifyAuthExpired();
        return;
      }

      if (!busesRes.ok) {
        const errBody = await busesRes.json().catch(() => null);
        throw new Error(errBody?.message || `Failed to load fleet (${busesRes.status})`);
      }

      const busesJson = await busesRes.json();
      setBuses(busesJson.buses || []);

      if (routesRes.ok) {
        const routesJson = await routesRes.json();
        const routeList = Array.isArray(routesJson)
          ? routesJson
          : routesJson?.data ?? routesJson?.routes ?? [];
        setRoutes(Array.isArray(routeList) ? routeList : []);
      }
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to fetch fleet records');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFleetAndRoutes();
  }, [loadFleetAndRoutes]);

  useEffect(() => {
    if (!deletingBus) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleteSubmitting) {
        setDeletingBus(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [deletingBus, deleteSubmitting]);

  const metrics = useMemo(() => {
    const total = buses.length;
    const active = buses.filter((b) => b.status === 'ACTIVE').length;
    const maintenance = buses.filter((b) => b.status === 'MAINTENANCE').length;
    const inactive = buses.filter((b) => b.status === 'INACTIVE').length;
    const emergency = buses.filter((b) => b.status === 'EMERGENCY').length;
    return { total, active, maintenance, inactive, emergency };
  }, [buses]);

  const filteredBuses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return buses.filter((bus) => {
      if (statusFilter !== 'ALL' && bus.status !== statusFilter) return false;
      if (!q) return true;
      return (
        bus.busNumber.toLowerCase().includes(q) ||
        bus.licensePlate.toLowerCase().includes(q) ||
        (bus.currentRoute?.routeNumber || '').toLowerCase().includes(q) ||
        (bus.currentRoute?.name || '').toLowerCase().includes(q) ||
        (bus.driver?.name || '').toLowerCase().includes(q) ||
        (bus.driver?.email || '').toLowerCase().includes(q) ||
        (bus.incharge?.name || '').toLowerCase().includes(q) ||
        (bus.incharge?.email || '').toLowerCase().includes(q)
      );
    });
  }, [buses, searchQuery, statusFilter]);

  const handleSaveBus = async (payload: BusFormPayload, busId?: string) => {
    const isEdit = Boolean(busId);
    const url = isEdit ? ENDPOINTS.BUS_UPDATE(busId!) : ENDPOINTS.BUS_CREATE;
    const res = await fetch(url, {
      method: isEdit ? 'PATCH' : 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...AuthService.getAuthHeaders(),
      },
      body: JSON.stringify(payload),
    });

    if (res.status === 401 || res.status === 403) {
      AuthService.notifyAuthExpired();
      return;
    }

    const body = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(body?.message || `Failed to save bus (HTTP ${res.status})`);
    }

    const savedBus = body.bus as FleetBusRecord;
    setBuses((prev) => {
      if (isEdit) {
        return prev.map((b) => (b.id === savedBus.id ? savedBus : b));
      }
      return [...prev, savedBus].sort((a, b) => a.busNumber.localeCompare(b.busNumber));
    });
  };

  const handleConfirmDelete = async () => {
    if (!deletingBus) return;
    setDeleteSubmitting(true);
    setDeleteError(null);
    try {
      const res = await fetch(ENDPOINTS.BUS_DELETE(deletingBus.id), {
        method: 'DELETE',
        headers: AuthService.getAuthHeaders(),
      });

      if (res.status === 401 || res.status === 403) {
        AuthService.notifyAuthExpired();
        return;
      }

      const body = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(body?.message || `Delete failed (HTTP ${res.status})`);
      }

      setBuses((prev) => prev.filter((b) => b.id !== deletingBus.id));
      setDeletingBus(null);
    } catch (err: unknown) {
      setDeleteError(err instanceof Error ? err.message : 'Unable to delete vehicle');
    } finally {
      setDeleteSubmitting(false);
    }
  };

  const filterTabs: Array<{ key: FilterTab; label: string; count: number }> = [
    { key: 'ALL', label: 'All', count: metrics.total },
    { key: 'ACTIVE', label: 'Active', count: metrics.active },
    { key: 'MAINTENANCE', label: 'Maintenance', count: metrics.maintenance },
    { key: 'INACTIVE', label: 'Inactive', count: metrics.inactive },
    { key: 'EMERGENCY', label: 'SOS', count: metrics.emergency },
  ];

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#090d14] text-slate-100 font-sans">
      {/* Compact Workspace Header (Aligned to Content Grid) */}
      <header className="h-14 bg-[#101622] border-b border-slate-800 shrink-0">
        <div className="max-w-7xl w-full h-full mx-auto px-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/admin')}
              className="h-8 px-2.5 rounded-lg bg-[#161e2e] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white flex items-center gap-1.5 transition-colors duration-150 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Control Tower</span>
            </button>

            <div className="h-4 w-px bg-slate-800 shrink-0" />

            <div className="flex items-center gap-2 min-w-0">
              <Bus className="w-4 h-4 text-blue-400 shrink-0" />
              <h1 className="text-sm font-semibold text-slate-50 truncate">Fleet Manager</h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={loadFleetAndRoutes}
              disabled={loading}
              aria-label="Refresh fleet list"
              title="Refresh fleet list"
              className="w-8 h-8 rounded-lg bg-[#161e2e] hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white flex items-center justify-center transition-colors duration-150 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-blue-400' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => navigate('/admin/route-studio')}
              className="h-8 px-3 rounded-lg bg-[#161e2e] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
            >
              <RouteIcon className="w-3.5 h-3.5 text-blue-400" />
              <span className="hidden sm:inline">Route Studio</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingBus(null);
                setModalOpen(true);
              }}
              className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add bus</span>
            </button>
          </div>
        </div>
      </header>

      {/* Single-Row Search & Inline Count Filter Bar */}
      <div className="bg-[#0d121c] border-b border-slate-800 shrink-0">
        <div className="max-w-7xl w-full mx-auto px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search bus, plate, corridor, or crew..."
              className="w-full h-9 pl-9 pr-8 rounded-lg bg-[#090d14] border border-slate-800 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors duration-150"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="w-6 h-6 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800 absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center cursor-pointer transition-colors duration-150"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {filterTabs.map((tab) => {
              const active = statusFilter === tab.key;
              const isSosAlert = tab.key === 'EMERGENCY' && tab.count > 0 && !active;
              return (
                <button
                  type="button"
                  key={tab.key}
                  onClick={() => setStatusFilter(tab.key)}
                  className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer ${
                    active
                      ? 'bg-blue-600 border-blue-500 text-white'
                      : isSosAlert
                      ? 'bg-rose-500/10 border-rose-500/30 text-rose-300 hover:bg-rose-500/15'
                      : 'bg-[#101622] border-slate-800 text-slate-400 hover:text-slate-100 hover:border-slate-700'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[11px] tabular-nums leading-none ${
                      active
                        ? 'bg-blue-500/50 text-white'
                        : isSosAlert
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'bg-[#161e2e] text-slate-300'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Scrollable Fleet List Area */}
      <main className="flex-1 min-h-0 p-5 flex flex-col gap-3 overflow-hidden max-w-7xl w-full mx-auto">
        {errorBanner && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorBanner}</span>
            </div>
            <button
              type="button"
              onClick={loadFleetAndRoutes}
              className="px-2.5 py-1 rounded-md bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-medium cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        <div className="flex-1 min-h-0 rounded-xl bg-[#101622] border border-slate-800 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-auto">
            {/* Compact Mobile Card List (< 768px) */}
            <div className="md:hidden divide-y divide-slate-800/80">
              {loading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} className="p-4 space-y-2 animate-pulse">
                    <div className="h-4 w-32 bg-slate-800 rounded" />
                    <div className="h-3 w-48 bg-slate-800 rounded" />
                  </div>
                ))
              ) : filteredBuses.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-2 text-xs text-slate-400">
                  <p>
                    {buses.length === 0
                      ? 'No vehicles configured yet. Tap "Add bus" to add your first bus.'
                      : 'No vehicles match the active search or status filter.'}
                  </p>
                  {buses.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setStatusFilter('ALL');
                      }}
                      className="h-8 px-3 rounded-lg bg-[#161e2e] border border-slate-800 text-slate-200 hover:bg-slate-800 font-medium cursor-pointer"
                    >
                      Reset filters
                    </button>
                  )}
                </div>
              ) : (
                filteredBuses.map((bus) => {
                  const badge = STATUS_BADGE_MAP[bus.status] || STATUS_BADGE_MAP.ACTIVE;
                  return (
                    <div key={bus.id} className="p-4 space-y-3 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-slate-100">{bus.busNumber}</div>
                          <div className="text-[11px] text-slate-400 tabular-nums">
                            {bus.licensePlate} · {bus.capacity} seats
                          </div>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-medium ${badge.className}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${badge.dotClass}`} />
                          {badge.label}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-400">
                        <div>
                          <span className="block text-slate-500">Corridor</span>
                          <span className="text-slate-200 font-medium truncate block">
                            {bus.currentRoute ? `${bus.currentRoute.routeNumber} · ${bus.currentRoute.name}` : 'Unassigned'}
                          </span>
                        </div>
                        <div>
                          <span className="block text-slate-500">Driver</span>
                          <span className="text-slate-200 font-medium truncate block">
                            {bus.driver ? bus.driver.name : 'Unassigned'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingBus(bus);
                            setModalOpen(true);
                          }}
                          className="h-9 px-3 rounded-lg bg-[#161e2e] hover:bg-slate-800 border border-slate-800 text-slate-200 font-medium inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setDeletingBus(bus);
                          }}
                          className="h-9 px-3 rounded-lg bg-[#161e2e] hover:bg-rose-500/15 border border-slate-800 hover:border-rose-500/30 text-slate-400 hover:text-rose-400 font-medium inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop Fleet Registry Table */}
            <table className="hidden md:table w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-[#0d121c] border-b border-slate-800">
                <tr className="text-[11px] font-medium text-slate-400">
                  <th className="py-3 px-4">Vehicle</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Seats</th>
                  <th className="py-3 px-4">Corridor</th>
                  <th className="py-3 px-4">Driver</th>
                  <th className="py-3 px-4">Bus In-Charge</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {loading ? (
                  Array.from({ length: 5 }).map((_, idx) => (
                    <tr key={idx} className="animate-pulse">
                      <td className="py-3.5 px-4"><div className="h-4 w-28 bg-slate-800 rounded" /></td>
                      <td className="py-3.5 px-4"><div className="h-5 w-16 bg-slate-800 rounded" /></td>
                      <td className="py-3.5 px-4"><div className="h-4 w-10 bg-slate-800 rounded" /></td>
                      <td className="py-3.5 px-4"><div className="h-4 w-36 bg-slate-800 rounded" /></td>
                      <td className="py-3.5 px-4"><div className="h-4 w-32 bg-slate-800 rounded" /></td>
                      <td className="py-3.5 px-4"><div className="h-4 w-32 bg-slate-800 rounded" /></td>
                      <td className="py-3.5 px-4" />
                    </tr>
                  ))
                ) : filteredBuses.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 px-4 text-center text-slate-400">
                      <div className="space-y-2.5">
                        <p>
                          {buses.length === 0
                            ? 'No vehicles configured yet. Click "Add bus" to add your first bus.'
                            : 'No vehicles match the active search or status filter.'}
                        </p>
                        {buses.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery('');
                              setStatusFilter('ALL');
                            }}
                            className="h-8 px-3 rounded-lg bg-[#161e2e] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 cursor-pointer transition-colors duration-150"
                          >
                            Reset filters
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredBuses.map((bus) => {
                    const badge = STATUS_BADGE_MAP[bus.status] || STATUS_BADGE_MAP.ACTIVE;
                    return (
                      <tr key={bus.id} className="hover:bg-[#161e2e]/60 transition-colors duration-150">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-100">{bus.busNumber}</div>
                          <div className="text-[11px] text-slate-400 tabular-nums">{bus.licensePlate}</div>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-medium ${badge.className}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${badge.dotClass}`} />
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 tabular-nums text-slate-300 font-medium">
                          {bus.capacity}
                        </td>
                        <td className="py-3 px-4 max-w-[220px]">
                          {bus.currentRoute ? (
                            <div>
                              <span className="font-medium text-blue-400">{bus.currentRoute.routeNumber}</span>
                              <span className="block text-[11px] text-slate-400 truncate">
                                {bus.currentRoute.name}
                              </span>
                            </div>
                          ) : (
                            <span className="text-slate-500">Unassigned</span>
                          )}
                        </td>
                        <td className="py-3 px-4 max-w-[220px]">
                          {bus.driver ? (
                            <div>
                              <div className="font-medium text-slate-200 truncate">{bus.driver.name}</div>
                              <div className="text-[11px] text-slate-400 truncate tabular-nums">
                                {bus.driver.email}
                                {bus.driver.phoneNumber ? ` · ${bus.driver.phoneNumber}` : ''}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-500">Unassigned</span>
                          )}
                        </td>
                        <td className="py-3 px-4 max-w-[220px]">
                          {bus.incharge ? (
                            <div>
                              <div className="font-medium text-slate-200 truncate">{bus.incharge.name}</div>
                              <div className="text-[11px] text-slate-400 truncate tabular-nums">
                                {bus.incharge.email}
                                {bus.incharge.phoneNumber ? ` · ${bus.incharge.phoneNumber}` : ''}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-500">Unassigned</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingBus(bus);
                                setModalOpen(true);
                              }}
                              title={`Edit ${bus.busNumber}`}
                              aria-label={`Edit ${bus.busNumber}`}
                              className="w-8 h-8 rounded-lg bg-[#161e2e] hover:bg-slate-800 border border-slate-800 hover:border-blue-500/40 text-slate-300 hover:text-blue-300 inline-flex items-center justify-center transition-colors duration-150 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <div className="ml-2 pl-2 border-l border-slate-800/80">
                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteError(null);
                                  setDeletingBus(bus);
                                }}
                                title={`Delete ${bus.busNumber}`}
                                aria-label={`Delete ${bus.busNumber}`}
                                className="w-8 h-8 rounded-lg bg-[#161e2e] hover:bg-rose-500/15 border border-slate-800 hover:border-rose-500/30 text-slate-500 hover:text-rose-400 inline-flex items-center justify-center transition-colors duration-150 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      {/* Unified Add / Edit Bus & Crew Modal */}
      <BusOnboardingModal
        isOpen={modalOpen}
        bus={editingBus}
        routes={routes}
        onClose={() => setModalOpen(false)}
        onSubmit={handleSaveBus}
        onOpenRouteStudio={() => {
          setModalOpen(false);
          navigate('/admin/route-studio');
        }}
      />

      {/* Safe Decommission / Delete Confirmation Dialog */}
      {deletingBus && (
        <div
          className="fixed inset-0 z-50 bg-[#090d14]/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-bus-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#101622] border border-slate-800 p-6 shadow-2xl space-y-4">
            <div className="space-y-1">
              <h2 id="delete-bus-title" className="text-sm font-semibold text-slate-50">
                Delete {deletingBus.busNumber}?
              </h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                This permanently removes <span className="text-slate-200 font-medium">{deletingBus.licensePlate}</span>{' '}
                and clears its live Redis telemetry state. Assigned crew accounts will be detached cleanly.
              </p>
            </div>

            {(deletingBus.driver || deletingBus.incharge || deletingBus.currentRoute) && (
              <div className="rounded-xl bg-[#0d121c] border border-slate-800 p-3 text-xs space-y-1.5 text-slate-300">
                {deletingBus.currentRoute && (
                  <div>
                    <span className="text-slate-400">Corridor:</span> {deletingBus.currentRoute.routeNumber} ·{' '}
                    {deletingBus.currentRoute.name}
                  </div>
                )}
                {deletingBus.driver && (
                  <div>
                    <span className="text-slate-400">Detach driver:</span> {deletingBus.driver.name}
                  </div>
                )}
                {deletingBus.incharge && (
                  <div>
                    <span className="text-slate-400">Detach in-charge:</span> {deletingBus.incharge.name}
                  </div>
                )}
              </div>
            )}

            {deleteError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{deleteError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeletingBus(null)}
                className="h-9 px-4 rounded-lg bg-[#161e2e] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 transition-colors duration-150 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteSubmitting}
                onClick={handleConfirmDelete}
                className="h-9 px-4 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white flex items-center gap-2 transition-colors duration-150 disabled:opacity-50 cursor-pointer"
              >
                {deleteSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Delete vehicle</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FleetManager;
