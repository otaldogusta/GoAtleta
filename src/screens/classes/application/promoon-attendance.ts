const promoonOrganizationId = "e8622a02-1c6c-49a1-a2c9-b2a5fb9ee934";
const saturdayAngelsClassId = "c_1790092237536";

export function isPromoonAttendanceClass(classId: string, organizationId: string) {
  return classId === saturdayAngelsClassId && organizationId === promoonOrganizationId;
}
