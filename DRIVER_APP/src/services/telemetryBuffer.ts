export interface TelemetryPingData {
  busId: string;
  routeId?: string;
  latitude: number;
  longitude: number;
  speed: number; // km/h
  heading: number; // degrees 0-360
  passengerCount?: number;
  status?: 'ACTIVE' | 'OFF_DUTY' | 'SOS';
  timestamp: string; // ISO 8601 string
}

const BUFFER_STORAGE_KEY = 'ats_telemetry_buffer';

export class TelemetryBuffer {
  private buffer: TelemetryPingData[] = [];
  private readonly maxCapacity: number;

  constructor(maxCapacity: number = 20) {
    this.maxCapacity = maxCapacity;
    this.hydrate();
  }

  private hydrate(): void {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(BUFFER_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          this.buffer = parsed.slice(-this.maxCapacity);
        }
      }
    } catch {
      this.buffer = [];
    }
  }

  private persist(): void {
    if (typeof window === 'undefined') return;
    try {
      if (this.buffer.length === 0) {
        localStorage.removeItem(BUFFER_STORAGE_KEY);
      } else {
        localStorage.setItem(BUFFER_STORAGE_KEY, JSON.stringify(this.buffer));
      }
    } catch {}
  }

  /**
   * Enqueues a ping into the buffer. If maximum capacity is reached,
   * the oldest ping is evicted (FIFO).
   */
  public enqueue(ping: TelemetryPingData): void {
    if (this.buffer.length >= this.maxCapacity) {
      this.buffer.shift(); // Evict oldest
    }
    this.buffer.push(ping);
    this.persist();
  }

  /**
   * Drains all enqueued pings from the buffer and returns them.
   */
  public drain(): TelemetryPingData[] {
    const pings = [...this.buffer];
    this.buffer = [];
    this.persist();
    return pings;
  }

  public isEmpty(): boolean {
    return this.buffer.length === 0;
  }

  public size(): number {
    return this.buffer.length;
  }
}
