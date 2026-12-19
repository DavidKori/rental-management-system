export const landlordStats = [
  { icon: 'building', label: 'Total properties', value: '4', note: '+1 this year' },
  { icon: 'home', label: 'Total rental units', value: '28', note: 'Across 4 properties' },
  { icon: 'users', label: 'Occupied units', value: '23', note: '82% occupancy', tone: 'blue' },
  { icon: 'key', label: 'Vacant units', value: '5', note: 'Ready to lease', tone: 'amber' },
  { icon: 'wallet', label: 'Expected monthly rent', value: 'KES 486K', note: 'Current month', tone: 'purple' },
  { icon: 'calendar', label: 'Outstanding rent', value: 'KES 42K', note: '3 pending payments', tone: 'red' },
]

export const tenantStats = [
  { icon: 'building', label: 'Current property', value: 'Bahari Heights', note: 'Kilifi Town' },
  { icon: 'home', label: 'Rental unit', value: 'B-12', note: '2 bedroom apartment', tone: 'blue' },
  { icon: 'wallet', label: 'Monthly rent', value: 'KES 24,000', note: 'Due monthly', tone: 'purple' },
  { icon: 'calendar', label: 'Next rent due', value: '05 Dec', note: '12 days remaining', tone: 'amber' },
  { icon: 'check', label: 'Payment status', value: 'Paid', note: 'November 2025' },
  { icon: 'file', label: 'Lease status', value: 'Active', note: 'Ends 31 Aug 2026', tone: 'blue' },
]

export const properties = [
  { id: 1, name: 'Bahari Heights', description: 'Contemporary coastal apartments', units: 12, occupancy: '10 / 12', status: 'Active' },
  { id: 2, name: 'Mnarani Court', description: 'Quiet family residences', units: 8, occupancy: '7 / 8', status: 'Active' },
  { id: 3, name: 'Palm View Villas', description: 'Spacious two-bedroom villas', units: 6, occupancy: '5 / 6', status: 'Active' },
  { id: 4, name: 'Creekside Annex', description: 'Newly renovated studio units', units: 2, occupancy: '1 / 2', status: 'Under Maintenance' },
]
export const units = [
  { id: 1, unit: 'B-12', property: 'Bahari Heights', type: '2 bedroom', rent: 'KES 24,000', status: 'Occupied' },
  { id: 2, unit: 'B-14', property: 'Bahari Heights', type: '1 bedroom', rent: 'KES 18,500', status: 'Vacant' },
  { id: 3, unit: 'M-03', property: 'Mnarani Court', type: '2 bedroom', rent: 'KES 22,000', status: 'Occupied' },
  { id: 4, unit: 'C-02', property: 'Creekside Annex', type: 'Studio', rent: 'KES 14,000', status: 'Under Maintenance' },
]
export const tenants = [
  { id: 1, name: 'Brian Otieno', email: 'brian@example.com', phone: '+254 7XX XXX XXX', unit: 'B-12', property: 'Bahari Heights', status: 'Active' },
  { id: 2, name: 'Nuru Said', email: 'nuru@example.com', phone: '+254 7XX XXX XXX', unit: 'M-03', property: 'Mnarani Court', status: 'Active' },
  { id: 3, name: 'Faith Wanjiku', email: 'faith@example.com', phone: '+254 7XX XXX XXX', unit: 'P-02', property: 'Palm View Villas', status: 'Pending' },
]
export const leases = [
  { id: 1, tenant: 'Brian Otieno', property: 'Bahari Heights', unit: 'B-12', start: '01 Sep 2025', end: '31 Aug 2026', rent: 'KES 24,000', deposit: 'KES 48,000', status: 'Active' },
  { id: 2, tenant: 'Nuru Said', property: 'Mnarani Court', unit: 'M-03', start: '01 Jun 2025', end: '31 May 2026', rent: 'KES 22,000', deposit: 'KES 44,000', status: 'Active' },
  { id: 3, tenant: 'Faith Wanjiku', property: 'Palm View Villas', unit: 'P-02', start: '01 Dec 2025', end: '30 Nov 2026', rent: 'KES 26,000', deposit: 'KES 52,000', status: 'Pending' },
]
export const payments = [
  { id: 1, reference: 'PAY-1084', tenant: 'Brian Otieno', property: 'Bahari Heights', unit: 'B-12', amount: 'KES 24,000', date: '03 Nov 2025', period: 'November 2025', status: 'Paid' },
  { id: 2, reference: 'PAY-1083', tenant: 'Nuru Said', property: 'Mnarani Court', unit: 'M-03', amount: 'KES 22,000', date: '05 Nov 2025', period: 'November 2025', status: 'Paid' },
  { id: 3, reference: 'PAY-1082', tenant: 'John Muli', property: 'Palm View Villas', unit: 'P-05', amount: 'KES 26,000', date: '—', period: 'November 2025', status: 'Overdue' },
]
export const maintenance = [
  { id: 'MNT-024', tenant: 'Brian Otieno', property: 'Bahari Heights', unit: 'B-12', issue: 'Kitchen sink is leaking under the cabinet', priority: 'Medium', date: '19 Nov 2025', status: 'In Progress' },
  { id: 'MNT-023', tenant: 'Nuru Said', property: 'Mnarani Court', unit: 'M-03', issue: 'Bedroom light fixture not working', priority: 'Low', date: '17 Nov 2025', status: 'Submitted' },
  { id: 'MNT-021', tenant: 'John Muli', property: 'Palm View Villas', unit: 'P-05', issue: 'Water heater has stopped working', priority: 'High', date: '12 Nov 2025', status: 'Completed' },
]
