import React, { useState, useEffect } from 'react';
import { Server, X, RotateCcw, Check } from 'lucide-react';
import {
  getApiBaseUrl,
  getDefaultApiBaseUrl,
  getStoredApiOverride,
  normalizeApiBaseUrl,
  setStoredApiOverride,
} from '../../config/api';

export interface ServerConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved?: (activeUrl: string) => void;
}

/**
 * Runtime backend endpoint switcher so installed APKs can point to a new
 * Cloudflare tunnel or deployed cloud backend without reinstalling the app.
 */
export const ServerConfigModal: React.FC<ServerConfigModalProps> = ({
  isOpen,
  onClose,
  onSaved,
}) => {
  const [urlInput, setUrlInput] = useState<string>('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setUrlInput(getStoredApiOverride());
    setSavedNotice(null);
  }, [isOpen]);

  if (!isOpen) return null;

  const defaultUrl = getDefaultApiBaseUrl();
  const previewUrl = normalizeApiBaseUrl(urlInput) || defaultUrl;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const activeUrl = setStoredApiOverride(urlInput);
    setSavedNotice(`Active endpoint updated to ${activeUrl}`);
    onSaved?.(activeUrl);
    setTimeout(() => {
      onClose();
    }, 550);
  };

  const handleReset = () => {
    setUrlInput('');
    const activeUrl = setStoredApiOverride('');
    setSavedNotice(`Reset to build default (${activeUrl})`);
    onSaved?.(activeUrl);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-sm bg-[#111827] border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden text-slate-100">
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
              <Server className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Backend Server URL</h2>
              <p className="text-[11px] text-slate-400">Switch telemetry API host anytime</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-xl hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
            aria-label="Close server settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-4 space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              API Domain or Tunnel URL
            </label>
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://your-backend.onrender.com"
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-blue-500"
            />
            <p className="text-[11px] text-slate-500 mt-1.5">
              Leave blank to use build default ({defaultUrl}). Trailing <span className="text-slate-300">/api/v1</span> is added automatically.
            </p>
          </div>

          <div className="rounded-xl bg-slate-950/70 border border-slate-800 px-3 py-2 text-[11px]">
            <span className="text-slate-400 block">Resolved Endpoint:</span>
            <span className="text-blue-300 font-semibold break-all">{previewUrl}</span>
          </div>

          {savedNotice && (
            <div className="rounded-xl bg-blue-500/15 border border-blue-500/35 px-3 py-2 text-xs text-blue-200 flex items-center gap-2">
              <Check className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <span className="truncate">{savedNotice}</span>
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleReset}
              className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              title={`Current active: ${getApiBaseUrl()}`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
            <button
              type="submit"
              className="flex-1 min-h-[44px] py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
            >
              Save server URL
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
