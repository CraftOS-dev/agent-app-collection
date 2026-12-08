/**
 * app.guide section: the kitchen (station screens, the expo, the order
 * board, ticket times).
 */
module.exports = {
  title: 'Kitchen',
  rules: [
    'A fire (checks.fire) sends one ticket per station: each line goes to its station, each set-meal part to its own station. kitchen.board --station {id} shows a station (open tickets oldest first, rush first, ages, all-day counts fired and held); --view expo shows every order with each station done or not.',
    'Fire by prep time: an item with paced_until in the future has not started yet (shown grey); it starts then so the course finishes together.',
    'kitchen.check --check {id} answers whether a check is ready and how many items each station has done. kitchen.overview shows every station: open, late, oldest, average ticket time today.',
    'Ticket colours: amber and red after the outlet minutes (outlets.get, kitchen). Ticket times for reports: kitchen.times --from --to (fired to bumped, by station and hour).',
    'board.orders lists the collection numbers preparing and ready. Order types on the board, the dwell minutes and who says ready (every station, or the expo) are in kitchen.settings.',
    'You only read the kitchen: bumping, recalling, rushing, Ready and collecting are for the cooks and the expo. If an item runs out, propose eighty-six.set with a return time.',
  ],
  events: [],
};
