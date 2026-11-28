// Specialties used for doctor registration, routing and the specialty map (spec §7.9).
export const SPECIALTIES = [
  'General Medicine',
  'Cardiology',
  'Gastroenterology',
  'Orthopaedics',
  'Dermatology',
  'Obstetrics & Gynaecology',
  'Paediatrics',
  'ENT',
  'Ophthalmology',
  'Psychiatry',
  'Pulmonology',
  'Endocrinology',
] as const;
export type Specialty = (typeof SPECIALTIES)[number];
