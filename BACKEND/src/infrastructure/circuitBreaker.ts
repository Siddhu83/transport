/**
 * Sliding-window Circuit Breaker protecting Redis and PostgreSQL critical paths.
 * Trips to OPEN when failure rate exceeds threshold (>50%) within windowMs (10s),
 * transitioning to HALF_OPEN after cooldownMs (15s) to probe recovery.
 */

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface CircuitBreakerOptions {
  name: string;
  windowMs?: number;
  cooldownMs?: number;
  failureThresholdRatio?: number;
  minimumRequests?: number;
}

export class CircuitOpenError extends Error {
  public readonly retryAfterSeconds: number;
  public readonly circuitName: string;

  constructor(circuitName: string, retryAfterMs: number) {
    const retryAfterSeconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
    super(`Service temporarily unavailable: '${circuitName}' circuit breaker is OPEN`);
    this.name = 'CircuitOpenError';
    this.circuitName = circuitName;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

interface OutcomeSample {
  timestamp: number;
  success: boolean;
}

export class CircuitBreaker {
  public readonly name: string;
  private readonly windowMs: number;
  private readonly cooldownMs: number;
  private readonly failureThresholdRatio: number;
  private readonly minimumRequests: number;

  private state: CircuitState = 'CLOSED';
  private openedAt = 0;
  private samples: OutcomeSample[] = [];
  private halfOpenProbeInFlight = false;

  constructor(options: CircuitBreakerOptions) {
    this.name = options.name;
    this.windowMs = options.windowMs ?? 10_000;
    this.cooldownMs = options.cooldownMs ?? 15_000;
    this.failureThresholdRatio = options.failureThresholdRatio ?? 0.5;
    this.minimumRequests = options.minimumRequests ?? 6;
  }

  public getState(): CircuitState {
    if (this.state === 'OPEN' && Date.now() - this.openedAt >= this.cooldownMs) {
      this.state = 'HALF_OPEN';
    }
    return this.state;
  }

  public getRetryAfterMs(): number {
    if (this.state !== 'OPEN') return 0;
    return Math.max(0, this.cooldownMs - (Date.now() - this.openedAt));
  }

  public reset(): void {
    this.state = 'CLOSED';
    this.openedAt = 0;
    this.samples = [];
    this.halfOpenProbeInFlight = false;
  }

  private prune(now: number): void {
    const cutoff = now - this.windowMs;
    while (this.samples.length > 0 && this.samples[0]!.timestamp < cutoff) {
      this.samples.shift();
    }
  }

  public recordSuccess(): void {
    const now = Date.now();
    this.halfOpenProbeInFlight = false;

    if (this.state === 'HALF_OPEN') {
      this.state = 'CLOSED';
      this.samples = [{ timestamp: now, success: true }];
      return;
    }

    this.prune(now);
    this.samples.push({ timestamp: now, success: true });
  }

  public recordFailure(): void {
    const now = Date.now();
    this.halfOpenProbeInFlight = false;

    if (this.state === 'HALF_OPEN') {
      this.state = 'OPEN';
      this.openedAt = now;
      return;
    }

    this.prune(now);
    this.samples.push({ timestamp: now, success: false });

    if (this.samples.length >= this.minimumRequests) {
      const failures = this.samples.reduce((acc, s) => (s.success ? acc : acc + 1), 0);
      const ratio = failures / this.samples.length;
      if (ratio > this.failureThresholdRatio) {
        this.state = 'OPEN';
        this.openedAt = now;
      }
    }
  }

  public async execute<T>(fn: () => Promise<T>): Promise<T> {
    const current = this.getState();

    if (current === 'OPEN') {
      throw new CircuitOpenError(this.name, this.getRetryAfterMs());
    }

    if (current === 'HALF_OPEN') {
      if (this.halfOpenProbeInFlight) {
        throw new CircuitOpenError(this.name, 1000);
      }
      this.halfOpenProbeInFlight = true;
    }

    try {
      const result = await fn();
      this.recordSuccess();
      return result;
    } catch (err) {
      this.recordFailure();
      throw err;
    }
  }
}

export const redisCircuitBreaker = new CircuitBreaker({
  name: 'redis',
  windowMs: 10_000,
  cooldownMs: 15_000,
  failureThresholdRatio: 0.5,
  minimumRequests: 6,
});

export const dbCircuitBreaker = new CircuitBreaker({
  name: 'postgres',
  windowMs: 10_000,
  cooldownMs: 15_000,
  failureThresholdRatio: 0.5,
  minimumRequests: 6,
});
