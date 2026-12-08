/**
 * Search providers of the bookings module: bookings by guest name and phone.
 */
module.exports = [{ kind: 'booking', collection: 'bookings', fields: ['name', 'phone'], label: 'name', sub: 'day', to: '#/bookings?booking={id}', perm: 'bookings:view', outlet: 'outlet', filter: "status IN ('booked', 'confirmed', 'late', 'seated') AND source != 'walk_in'", device: true }];
