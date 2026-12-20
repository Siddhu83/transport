import maplibregl from 'maplibre-gl';
import type { VehicleFeatureProperties } from '../components/map/FleetCanvas';

/**
 * Curated mid-tone palette with crisp contrast on both CARTO Dark Matter (#090d14)
 * and CARTO Voyager light/white (#f4f5f0) basemaps when framed by a theme stroke.
 */
export const BUS_COLOR_PALETTE = [
  '#2563eb', // Cobalt blue
  '#10b981', // Emerald
  '#f59e0b', // Amber
  '#ec4899', // Rose
  '#8b5cf6', // Violet
  '#06b6d4', // Cyan
  '#f97316', // Orange
  '#14b8a6', // Teal
  '#6366f1', // Indigo
  '#65a30d', // Leaf green
] as const;

export const SOS_BUS_COLOR = '#ef4444';

// Shuffle palette indices once per session so buses get distinct random colors without flickering.
const shuffledOrder: number[] = BUS_COLOR_PALETTE.map((_, idx) => idx);
for (let i = shuffledOrder.length - 1; i > 0; i--) {
  const j = Math.floor(Math.random() * (i + 1));
  const tmp = shuffledOrder[i]!;
  shuffledOrder[i] = shuffledOrder[j]!;
  shuffledOrder[j] = tmp;
}

const busPaletteAssignments = new Map<string, number>();
let assignmentCursor = 0;

export function getBusPaletteIndex(busId: string): number {
  const existing = busPaletteAssignments.get(busId);
  if (existing !== undefined) return existing;
  const paletteIdx = shuffledOrder[assignmentCursor % shuffledOrder.length]!;
  assignmentCursor += 1;
  busPaletteAssignments.set(busId, paletteIdx);
  return paletteIdx;
}

export function getBusColor(busId: string, status?: string): string {
  if (status === 'SOS') return SOS_BUS_COLOR;
  return BUS_COLOR_PALETTE[getBusPaletteIndex(busId)]!;
}

export function getBusArrowIconName(busId: string, status?: string): string {
  if (status === 'SOS') return 'bus-arrow-sos';
  return `bus-arrow-${getBusPaletteIndex(busId)}`;
}

function drawNavigationArrowImageData(fillColor: string, strokeColor: string): ImageData {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return new ImageData(size, size);
  }

  // Forward-pointing navigation chevron (0 deg = North / straight up)
  ctx.beginPath();
  ctx.moveTo(32, 7);   // Nose tip
  ctx.lineTo(54, 53);  // Rear right wing
  ctx.lineTo(32, 42);  // Tail notch
  ctx.lineTo(10, 53);  // Rear left wing
  ctx.closePath();

  ctx.lineJoin = 'round';
  ctx.lineWidth = 5;
  ctx.strokeStyle = strokeColor;
  ctx.stroke();

  ctx.fillStyle = fillColor;
  ctx.fill();

  return ctx.getImageData(0, 0, size, size);
}

function getArrowFillColorByImageId(name: string): string | null {
  if (name === 'bus-arrow-sos') return SOS_BUS_COLOR;
  if (!name.startsWith('bus-arrow-')) return null;
  const idx = Number.parseInt(name.slice('bus-arrow-'.length), 10);
  if (!Number.isInteger(idx) || idx < 0 || idx >= BUS_COLOR_PALETTE.length) return null;
  return BUS_COLOR_PALETTE[idx] ?? null;
}

/**
 * Registers or updates a single directional bus arrow sprite by ID (used both proactively and by `styleimagemissing`).
 */
export function ensureBusArrowImage(
  map: maplibregl.Map,
  name: string,
  theme: 'dark' | 'light'
): boolean {
  const fillColor = getArrowFillColorByImageId(name);
  if (!fillColor) return false;

  const strokeColor = theme === 'dark' ? '#090d14' : '#ffffff';
  const imgData = drawNavigationArrowImageData(fillColor, strokeColor);
  if (map.hasImage(name)) {
    map.updateImage(name, imgData);
  } else {
    map.addImage(name, imgData, { pixelRatio: 2 });
  }
  return true;
}

/**
 * Registers pre-colored high-DPI directional arrow sprites onto a MapLibre instance.
 */
export function registerBusArrowIcons(map: maplibregl.Map, theme: 'dark' | 'light'): void {
  BUS_COLOR_PALETTE.forEach((_, idx) => {
    ensureBusArrowImage(map, `bus-arrow-${idx}`, theme);
  });
  ensureBusArrowImage(map, 'bus-arrow-sos', theme);
}

export interface EnrichedVehicleProperties extends VehicleFeatureProperties {
  busColor: string;
  arrowIcon: string;
}

/**
 * Attaches stable session-randomized color and matching arrow icon properties
 * for MapLibre data-driven styling.
 */
export function withBusMarkerVisuals(
  geoJson: GeoJSON.FeatureCollection<GeoJSON.Point, VehicleFeatureProperties>
): GeoJSON.FeatureCollection<GeoJSON.Point, EnrichedVehicleProperties> {
  return {
    type: 'FeatureCollection',
    features: (geoJson.features || []).map((feature) => {
      const props = feature.properties;
      return {
        ...feature,
        properties: {
          ...props,
          busColor: getBusColor(props.busId, props.status),
          arrowIcon: getBusArrowIconName(props.busId, props.status),
        },
      };
    }),
  };
}
