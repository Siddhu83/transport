import React, { useState, useEffect } from 'react';
import {
  X,
  Bus,
  Route as RouteIcon,
  UserCheck,
  KeyRound,
  Copy,
  Check,
  RefreshCw,
  AlertCircle,
  Loader2,
  ExternalLink,
  ChevronDown,
} from 'lucide-react';
import {
  BusFormPayload,
  BusStatus,
  CrewFormPayload,
  FleetBusRecord,
  FleetRouteRef,
} from '../../types/fleet';

interface CrewDraft {
  name: string;
  email: string;
  phoneNumber: string;
  password: string;
  unlink: boolean;
}

interface BusOnboardingModalProps {
  isOpen: boolean;
  bus: FleetBusRecord | null;
  routes: FleetRouteRef[];
  onClose: () => void;
  onSubmit: (payload: BusFormPayload, busId?: string) => Promise<void>;
  onOpenRouteStudio: () => void;
}

function generateReadablePassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('') + '!';
}

interface CrewCredentialSectionProps {
  title: string;
  roleLabel: string;
  draft: CrewDraft;
  hasExistingUser: boolean;
  defaultExpanded?: boolean;
  onChange: (next: CrewDraft) => void;
}

const CrewCredentialSection: React.FC<CrewCredentialSectionProps> = ({
  title,
  roleLabel,
  draft,
  hasExistingUser,
  defaultExpanded = true,
  onChange,
}) => {
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(defaultExpanded);

  useEffect(() => {
    setExpanded(
      defaultExpanded ||
        hasExistingUser ||
        Boolean(draft.name || draft.email || draft.phoneNumber || draft.password)
    );
  }, [defaultExpanded, hasExistingUser, draft.name, draft.email, draft.phoneNumber, draft.password]);

  const handleGenerate = () => {
    onChange({ ...draft, password: generateReadablePassword(), unlink: false });
  };

  const handleCopy = async () => {
    if (!draft.email.trim()) return;
    const text = draft.password
      ? `${roleLabel}\nEmail: ${draft.email.trim()}\nPassword: ${draft.password}`
      : `${roleLabel}\nEmail: ${draft.email.trim()}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  return (
    <div className="rounded-xl bg-[#0d121c] border border-slate-800 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-blue-400 shrink-0" />
          <h3 className="text-xs font-semibold text-slate-100">{title}</h3>
          {hasExistingUser && !draft.unlink && (
            <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-800 text-slate-300">
              Assigned
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {hasExistingUser && (
            <button
              type="button"
              onClick={() => onChange({ ...draft, unlink: !draft.unlink })}
              className={`h-7 px-2.5 rounded-md text-[11px] font-medium border transition-colors duration-150 cursor-pointer ${
                draft.unlink
                  ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                  : 'bg-[#161e2e] border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {draft.unlink ? 'Will unlink' : 'Unlink'}
            </button>
          )}
          {!expanded && !hasExistingUser ? (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="h-7 px-2.5 rounded-md bg-[#161e2e] hover:bg-slate-800 border border-slate-800 text-[11px] font-medium text-blue-400 hover:text-blue-300 transition-colors duration-150 flex items-center gap-1 cursor-pointer"
            >
              <span>Assign {roleLabel.toLowerCase()}</span>
              <ChevronDown className="w-3 h-3" />
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleCopy}
                disabled={!draft.email.trim() || draft.unlink}
                className="h-7 px-2.5 rounded-md bg-[#161e2e] hover:bg-slate-800 border border-slate-800 text-[11px] font-medium text-slate-300 disabled:opacity-40 transition-colors duration-150 flex items-center gap-1 cursor-pointer"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? 'Copied' : 'Copy login'}</span>
              </button>
              {!defaultExpanded && !hasExistingUser && !draft.name && !draft.email && (
                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  className="h-7 px-2 rounded-md text-[11px] font-medium text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  Hide
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {!expanded ? (
        <p className="text-[11px] text-slate-500">
          Optional account. Click &ldquo;Assign {roleLabel.toLowerCase()}&rdquo; to add credentials now.
        </p>
      ) : draft.unlink ? (
        <p className="text-xs text-rose-300/90">
          This {roleLabel.toLowerCase()} will be detached from the vehicle when saved.
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">Full name</label>
            <input
              type="text"
              value={draft.name}
              onChange={(e) => onChange({ ...draft, name: e.target.value })}
              placeholder={`e.g. ${roleLabel} name`}
              className="w-full h-9 px-3 rounded-lg bg-[#090d14] border border-slate-800 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors duration-150"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">Phone number</label>
            <input
              type="tel"
              value={draft.phoneNumber}
              onChange={(e) => onChange({ ...draft, phoneNumber: e.target.value })}
              placeholder="+91 98480 00000"
              className="w-full h-9 px-3 rounded-lg bg-[#090d14] border border-slate-800 text-slate-100 placeholder-slate-500 tabular-nums focus:outline-none focus:border-blue-500 transition-colors duration-150"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">Login email</label>
            <input
              type="email"
              value={draft.email}
              onChange={(e) => onChange({ ...draft, email: e.target.value })}
              placeholder="account@transport.college.edu"
              className="w-full h-9 px-3 rounded-lg bg-[#090d14] border border-slate-800 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors duration-150"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-medium text-slate-400">
                {hasExistingUser ? 'Reset password (optional)' : 'Initial password'}
              </label>
              <button
                type="button"
                onClick={handleGenerate}
                className="text-[11px] font-medium text-blue-400 hover:text-blue-300 flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Generate</span>
              </button>
            </div>
            <div className="relative">
              <KeyRound className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={draft.password}
                onChange={(e) => onChange({ ...draft, password: e.target.value })}
                placeholder={hasExistingUser ? 'Leave blank to keep' : 'Min 6 characters'}
                className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#090d14] border border-slate-800 text-slate-100 placeholder-slate-500 tabular-nums focus:outline-none focus:border-blue-500 transition-colors duration-150"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

function buildCrewPayload(draft: CrewDraft, existingId: string | null): CrewFormPayload | null | undefined {
  if (draft.unlink) {
    return existingId ? { unlink: true } : undefined;
  }

  const email = draft.email.trim();
  const name = draft.name.trim();
  const phoneNumber = draft.phoneNumber.trim();
  const password = draft.password;

  const hasAnyValue = Boolean(email || name || phoneNumber || password);
  if (!hasAnyValue) {
    return undefined;
  }

  return {
    ...(existingId ? { userId: existingId } : {}),
    ...(name ? { name } : {}),
    ...(email ? { email } : {}),
    phoneNumber: phoneNumber || null,
    ...(password ? { password } : {}),
  };
}

export const BusOnboardingModal: React.FC<BusOnboardingModalProps> = ({
  isOpen,
  bus,
  routes,
  onClose,
  onSubmit,
  onOpenRouteStudio,
}) => {
  const [busNumber, setBusNumber] = useState('');
  const [licensePlate, setLicensePlate] = useState('');
  const [capacity, setCapacity] = useState('50');
  const [status, setStatus] = useState<BusStatus>('ACTIVE');
  const [currentRouteId, setCurrentRouteId] = useState('');
  const [driver, setDriver] = useState<CrewDraft>({
    name: '',
    email: '',
    phoneNumber: '',
    password: '',
    unlink: false,
  });
  const [incharge, setIncharge] = useState<CrewDraft>({
    name: '',
    email: '',
    phoneNumber: '',
    password: '',
    unlink: false,
  });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    if (bus) {
      setBusNumber(bus.busNumber);
      setLicensePlate(bus.licensePlate);
      setCapacity(String(bus.capacity));
      setStatus(bus.status);
      setCurrentRouteId(bus.currentRouteId || bus.currentRoute?.id || '');
      setDriver({
        name: bus.driver?.name || '',
        email: bus.driver?.email || '',
        phoneNumber: bus.driver?.phoneNumber || '',
        password: '',
        unlink: false,
      });
      setIncharge({
        name: bus.incharge?.name || '',
        email: bus.incharge?.email || '',
        phoneNumber: bus.incharge?.phoneNumber || '',
        password: '',
        unlink: false,
      });
    } else {
      setBusNumber('');
      setLicensePlate('');
      setCapacity('50');
      setStatus('ACTIVE');
      setCurrentRouteId('');
      setDriver({ name: '', email: '', phoneNumber: '', password: '', unlink: false });
      setIncharge({ name: '', email: '', phoneNumber: '', password: '', unlink: false });
    }
  }, [isOpen, bus]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen) return null;

  const validateCrewDraft = (draft: CrewDraft, existingId: string | null, label: string): string | null => {
    if (draft.unlink) return null;
    const anyFilled = Boolean(draft.name.trim() || draft.email.trim() || draft.phoneNumber.trim() || draft.password);
    if (!anyFilled) return null;

    if (draft.phoneNumber.trim() && draft.phoneNumber.trim().length < 5) {
      return `${label} phone number must be at least 5 characters.`;
    }

    if (!existingId) {
      if (!draft.email.trim()) return `${label} login email is required when assigning a new ${label.toLowerCase()}.`;
      if (!draft.name.trim() || draft.name.trim().length < 2) {
        return `${label} name (min 2 chars) is required.`;
      }
      if (draft.password.length < 6) {
        return `${label} initial password (min 6 chars) is required.`;
      }
    } else {
      if (!draft.email.trim()) {
        return `${label} login email cannot be blank (click Unlink to remove).`;
      }
      if (draft.password && draft.password.length < 6) {
        return `${label} replacement password must be at least 6 characters.`;
      }
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (busNumber.trim().length < 2) {
      setFormError('Bus number must be at least 2 characters.');
      return;
    }
    if (licensePlate.trim().length < 4) {
      setFormError('License plate must be at least 4 characters.');
      return;
    }
    const parsedCapacity = Number(capacity);
    if (!Number.isInteger(parsedCapacity) || parsedCapacity < 10 || parsedCapacity > 120) {
      setFormError('Seating capacity must be between 10 and 120.');
      return;
    }

    const driverErr = validateCrewDraft(driver, bus?.driverId ?? null, 'Driver');
    if (driverErr) {
      setFormError(driverErr);
      return;
    }
    const inchargeErr = validateCrewDraft(incharge, bus?.inchargeId ?? null, 'Bus In-Charge');
    if (inchargeErr) {
      setFormError(inchargeErr);
      return;
    }

    const payload: BusFormPayload = {
      busNumber: busNumber.trim(),
      licensePlate: licensePlate.trim().toUpperCase(),
      capacity: parsedCapacity,
      status,
      currentRouteId: currentRouteId || null,
      driver: buildCrewPayload(driver, bus?.driverId ?? null),
      incharge: buildCrewPayload(incharge, bus?.inchargeId ?? null),
    };

    setSubmitting(true);
    try {
      await onSubmit(payload, bus?.id);
      onClose();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Failed to save vehicle');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#090d14]/80 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bus-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] rounded-2xl bg-[#101622] border border-slate-800 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#161e2e] border border-slate-800 flex items-center justify-center text-blue-400 shrink-0">
              <Bus className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 id="bus-modal-title" className="text-sm font-semibold text-slate-50 truncate">
                {bus ? `Edit ${bus.busNumber}` : 'Add vehicle & crew'}
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Configure vehicle metadata, route corridor, and crew login accounts.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-lg bg-[#161e2e] hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-slate-100 flex items-center justify-center transition-colors duration-150 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Container with Scrollable Body & Pinned Action Footer */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
            {formError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            {/* Vehicle & Corridor Section */}
            <div className="rounded-xl bg-[#0d121c] border border-slate-800 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <RouteIcon className="w-4 h-4 text-blue-400" />
                <h3 className="text-xs font-semibold text-slate-100">Vehicle & corridor</h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">Bus number</label>
                  <input
                    type="text"
                    required
                    value={busNumber}
                    onChange={(e) => setBusNumber(e.target.value)}
                    placeholder="BUS-101"
                    className="w-full h-9 px-3 rounded-lg bg-[#090d14] border border-slate-800 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors duration-150"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">License plate</label>
                  <input
                    type="text"
                    required
                    value={licensePlate}
                    onChange={(e) => setLicensePlate(e.target.value)}
                    placeholder="AP-39-TE-1001"
                    className="w-full h-9 px-3 rounded-lg bg-[#090d14] border border-slate-800 text-slate-100 placeholder-slate-500 uppercase focus:outline-none focus:border-blue-500 transition-colors duration-150"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">Seating capacity</label>
                  <input
                    type="number"
                    min={10}
                    max={120}
                    required
                    value={capacity}
                    onChange={(e) => setCapacity(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[#090d14] border border-slate-800 text-slate-100 tabular-nums focus:outline-none focus:border-blue-500 transition-colors duration-150"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">Operational status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as BusStatus)}
                    className="w-full h-9 px-2.5 rounded-lg bg-[#090d14] border border-slate-800 text-slate-100 text-xs focus:outline-none focus:border-blue-500 transition-colors duration-150"
                  >
                    <option value="ACTIVE">Active</option>
                    <option value="MAINTENANCE">Maintenance</option>
                    <option value="INACTIVE">Inactive</option>
                    <option value="EMERGENCY">Emergency SOS</option>
                  </select>
                </div>
              </div>

              <div className="text-xs">
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="bus-corridor-select" className="text-[11px] font-medium text-slate-400">
                    Assigned corridor
                  </label>
                  <button
                    type="button"
                    onClick={onOpenRouteStudio}
                    className="text-[11px] font-medium text-blue-400 hover:text-blue-300 flex items-center gap-1 cursor-pointer"
                  >
                    <span>Route Studio</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
                <select
                  id="bus-corridor-select"
                  value={currentRouteId}
                  onChange={(e) => setCurrentRouteId(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#090d14] border border-slate-800 text-slate-100 text-xs focus:outline-none focus:border-blue-500 transition-colors duration-150"
                >
                  <option value="">Unassigned (no corridor)</option>
                  {(bus?.currentRoute && !routes.some((r) => r.id === bus.currentRoute!.id)
                    ? [bus.currentRoute, ...routes]
                    : routes
                  ).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.routeNumber} · {r.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <CrewCredentialSection
              title="Driver credentials"
              roleLabel="Driver"
              draft={driver}
              hasExistingUser={Boolean(bus?.driverId)}
              defaultExpanded={true}
              onChange={setDriver}
            />

            <CrewCredentialSection
              title="Bus In-Charge credentials"
              roleLabel="Bus In-Charge"
              draft={incharge}
              hasExistingUser={Boolean(bus?.inchargeId)}
              defaultExpanded={Boolean(bus?.inchargeId)}
              onChange={setIncharge}
            />
          </div>

          {/* Pinned Footer Actions */}
          <div className="px-6 py-4 bg-[#0d121c] border-t border-slate-800 flex items-center justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg bg-[#161e2e] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 transition-colors duration-150 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors duration-150 disabled:opacity-50 flex items-center gap-2 cursor-pointer"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{bus ? 'Save changes' : 'Create vehicle & crew'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
