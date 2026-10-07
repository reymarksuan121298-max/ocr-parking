export type UserRole = "admin" | "guard";
export type OwnerType = "Student" | "Faculty" | "Staff" | "Visitor";
export type VehicleStatus = "Inside" | "Outside" | "Parked";
export type ParkingStatus = "Parked" | "Exited";

// NOTE: these are `type` aliases rather than `interface`s on purpose.
// GenericTable requires `Row: Record<string, unknown>`, and TypeScript only
// infers an implicit index signature for object-literal types, not for
// declared interfaces. Declaring them as interfaces made the whole `Schema`
// below collapse to `never`, which is why the code base was full of `as any`
// casts to work around it.
export type AppUser = {
  id: string;
  full_name: string;
  role: UserRole;
  contact_no: string | null;
  created_at: string;
};

export type VehicleOwner = {
  owner_id: string;
  fname: string;
  mname: string | null;
  lname: string;
  contact_no: string | null;
  type: OwnerType;
  created_at: string;
};

export type Vehicle = {
  vehicle_id: string;
  plate_number: string;
  owner_id: string;
  vehicle_type: string;
  status: VehicleStatus;
  created_at: string;
  // populated by joined queries
  owner?: VehicleOwner;
};

export type ParkingRecord = {
  record_id: string;
  user_id: string;
  vehicle_id: string;
  time_in: string;
  time_out: string | null;
  status: ParkingStatus;
  image_path: string | null;
  // populated by joined queries
  vehicle?: Vehicle;
};

export type LogEntry = {
  log_id: string;
  user_id: string;
  action: string;
  description: string | null;
  timestamp: string;
};

// PostgREST-shaped Database type. supabase-js requires every schema to expose
// `Tables`, `Views` AND `Functions`, and every table to expose `Relationships`,
// otherwise `Schema` resolves to `never` and all query builders return `never`.
// Kept in sync by hand with supabase/migrations/0001_init.sql.
export type Database = {
  public: {
    Tables: {
      users: {
        Row: AppUser;
        Insert: {
          id: string;
          full_name: string;
          role: UserRole;
          contact_no?: string | null;
          created_at?: string;
        };
        Update: {
          full_name?: string;
          role?: UserRole;
          contact_no?: string | null;
        };
        Relationships: [];
      };
      vehicle_owners: {
        Row: VehicleOwner;
        Insert: {
          owner_id?: string;
          fname: string;
          mname?: string | null;
          lname: string;
          contact_no?: string | null;
          type: OwnerType;
          created_at?: string;
        };
        Update: {
          fname?: string;
          mname?: string | null;
          lname?: string;
          contact_no?: string | null;
          type?: OwnerType;
        };
        Relationships: [];
      };
      vehicles: {
        Row: Vehicle;
        Insert: {
          vehicle_id?: string;
          plate_number: string;
          owner_id: string;
          vehicle_type: string;
          status?: VehicleStatus;
          created_at?: string;
        };
        Update: {
          plate_number?: string;
          owner_id?: string;
          vehicle_type?: string;
          status?: VehicleStatus;
        };
        Relationships: [
          {
            foreignKeyName: "vehicles_owner_id_fkey";
            columns: ["owner_id"];
            referencedRelation: "vehicle_owners";
            referencedColumns: ["owner_id"];
          },
        ];
      };
      parking_records: {
        Row: ParkingRecord;
        Insert: {
          record_id?: string;
          user_id: string;
          vehicle_id: string;
          time_in: string;
          time_out?: string | null;
          status?: ParkingStatus;
          image_path?: string | null;
        };
        Update: {
          user_id?: string;
          vehicle_id?: string;
          time_in?: string;
          time_out?: string | null;
          status?: ParkingStatus;
          image_path?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "parking_records_user_id_fkey";
            columns: ["user_id"];
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "parking_records_vehicle_id_fkey";
            columns: ["vehicle_id"];
            referencedRelation: "vehicles";
            referencedColumns: ["vehicle_id"];
          },
        ];
      };
      logs: {
        Row: LogEntry;
        Insert: {
          log_id?: string;
          user_id: string;
          action: string;
          description?: string | null;
          timestamp?: string;
        };
        Update: {
          user_id?: string;
          action?: string;
          description?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "logs_user_id_fkey";
            columns: ["user_id"];
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
  };
};
