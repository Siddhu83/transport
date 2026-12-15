export type BusStatus = 'ACTIVE' | 'INACTIVE' | 'MAINTENANCE' | 'EMERGENCY';

export interface FleetCrewMember {
  id: string;
  name: string;
  email: string;
  phoneNumber: string | null;
  role: 'DRIVER' | 'BUS_INCHARGE' | string;
}

export interface FleetRouteRef {
  id: string;
  routeNumber: string;
  name: string;
}

export interface FleetBusRecord {
  id: string;
  busNumber: string;
  licensePlate: string;
  capacity: number;
  status: BusStatus;
  currentRouteId: string | null;
  currentRoute: FleetRouteRef | null;
  driverId: string | null;
  driver: FleetCrewMember | null;
  inchargeId: string | null;
  incharge: FleetCrewMember | null;
  createdAt: string;
  updatedAt: string;
}

export interface CrewFormPayload {
  userId?: string;
  name?: string;
  email?: string;
  phoneNumber?: string | null;
  password?: string;
  unlink?: boolean;
}

export interface BusFormPayload {
  busNumber: string;
  licensePlate: string;
  capacity: number;
  status: BusStatus;
  currentRouteId: string | null;
  driver?: CrewFormPayload | null;
  incharge?: CrewFormPayload | null;
}
