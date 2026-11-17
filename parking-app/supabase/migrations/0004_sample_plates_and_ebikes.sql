-- 0004_sample_plates_and_ebikes.sql
-- Sample owners and vehicles covering Old Series, Temporary plates, New Series, and E-Bikes.
-- Allows testing multi-vehicle per owner and all plate routing formats.

DO $$
DECLARE
  juan_id uuid := gen_random_uuid();
  maria_id uuid := gen_random_uuid();
  carlos_id uuid := gen_random_uuid();
  roberto_id uuid := gen_random_uuid();
BEGIN
  -- Insert Sample Owners
  INSERT INTO public.vehicle_owners (owner_id, fname, mname, lname, contact_no, type)
  VALUES 
    (juan_id, 'Juan', 'Perez', 'Dela Cruz', '09171234567', 'Student'),
    (maria_id, 'Maria', 'Clara', 'Santos', '09187654321', 'Faculty'),
    (carlos_id, 'Carlos', 'Mendoza', 'Reyes', '09223334444', 'Staff'),
    (roberto_id, 'Roberto', null, 'Dizon', '09355556666', 'Visitor')
  ON CONFLICT DO NOTHING;

  -- Insert Sample Vehicles (including multiple vehicles for Juan Dela Cruz)
  -- 1. New Series 4-Wheel: ABC 1234 (Juan Dela Cruz)
  INSERT INTO public.vehicles (plate_number, owner_id, vehicle_type, status)
  VALUES ('ABC 1234', juan_id, 'CAR', 'Parked')
  ON CONFLICT (plate_number) DO NOTHING;

  -- 2. E-Bike Campus Plate: EBK-1024 (Juan Dela Cruz - 2nd vehicle!)
  INSERT INTO public.vehicles (plate_number, owner_id, vehicle_type, status)
  VALUES ('EBK-1024', juan_id, 'E-BIKE', 'Outside')
  ON CONFLICT (plate_number) DO NOTHING;

  -- 3. Old Series 4-Wheel: ABC 123 (Maria Santos)
  INSERT INTO public.vehicles (plate_number, owner_id, vehicle_type, status)
  VALUES ('ABC 123', maria_id, 'CAR', 'Outside')
  ON CONFLICT (plate_number) DO NOTHING;

  -- 4. Temporary / For-Registration Plate: TMP 1234 (Carlos Reyes)
  INSERT INTO public.vehicles (plate_number, owner_id, vehicle_type, status)
  VALUES ('TMP 1234', carlos_id, 'SUV', 'Outside')
  ON CONFLICT (plate_number) DO NOTHING;

  -- 5. New Series Motorcycle: AB 12345 (Roberto Dizon)
  INSERT INTO public.vehicles (plate_number, owner_id, vehicle_type, status)
  VALUES ('AB 12345', roberto_id, 'MOTORCYCLE', 'Parked')
  ON CONFLICT (plate_number) DO NOTHING;
END $$;
