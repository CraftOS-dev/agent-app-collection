# Phase 5 contract (channels)

Binding for the channels builder. Migrations `17400100xx` to `17400109xx`. Field types as phase1-contract. Real-time order intake and status are plain code; your AI agent only publishes menus where no API exists (`channel_publish`) and reconciles payouts (`payout_reconcile`).

| Collection | Fields |
|---|---|
| `channels` | outlet rel, kind (`online`,`qr`,`delivery`), provider (`own`,`deliverect`,`otter`,`urbanpiper`,`grabfood`,`webhook`,`manual`), name text (shown on tickets and reports: "GrabFood", "Website"), active bool, status (`open`,`paused`,`closed`), paused_until date, delay_min num (added to quotes), prep_min num (default quote), throttle json `{ per_15_min }`, auto_accept bool, auto_fire bool, price_level text (menu price level used), menus json, commission_bp num, hours json (null = outlet hours), webhook_secret (sealed), credentials (sealed json), sync json `{ menu_at, menu_status, errors: [] }`, agent_asks json |
| `channel_orders` | channel rel, outlet rel, external_id text (unique per channel), check rel, status (`new`,`accepted`,`rejected`,`preparing`,`ready`,`picked_up`,`delivered`,`cancelled`), customer json (name, phone, address only as the platform sends it), items json (as received), totals json, due_at date, raw json, events json (status history), errors json |
| `channel_payouts` | channel rel, outlet rel, period_from day, period_to day, file file, lines json, gross_minor minor, commission_minor minor, fees_minor minor, net_minor minor, matched json, disputes json, status (`imported`,`reconciled`,`disputed`), agent_asks json |
| `table_qr` | outlet rel, table rel floor_items, token text (unique, rotatable), active bool |
| `online_settings` | outlet rel, public json (pickup on/off, delivery on/off with zones as postcodes or radius and fee, lead time, slot size, max days ahead, note to guests), payment json (`at_pickup`, `cash_on_delivery`; online card payment only when a processor is configured, none in v1) |

Adapters: `pb/pb_hooks/lib_channels_adapters_<provider>.js`, each exporting `{ parseOrder(raw) -> normalized, verify(request, secret) -> bool, pushStatus(channel, order, status), pushMenu(channel, menu), push86(channel, itemIds, available) }`; outbound HTTPS literals only in those files (the gate records egress hosts). A `webhook` provider documents a generic JSON order format for any aggregator. Inbound route: `POST /api/channels/hook/{channel}` (public, verified by HMAC or the provider's scheme, idempotent by external_id, out-of-order statuses resolved by rank).

Contracts:
```
lib_channels.intake(app, channelId, normalizedOrder) -> { order, check }    // creates the check through lib_checks.create (source 'channel', mode by kind), fires per auto_fire
lib_channels.status(app, orderId, status)                                    // also called from kitchen ready (subscribe to check lines ready) and register close
lib_channels.isOpen(app, channelId, at) -> { open, reason, until }           // pause, hours, throttle
lib_channels.on86(app, itemId, available)                                    // subscriber of item.86 / item.back: pushes to every connected channel
```
Public pages (publicRoutes, by outlet public_slug or table token, rate limited, no data leaks): `#/p/order/<slug>` (own online ordering: menu by channel price level, modifiers, cart, pickup or delivery slot, contact, consent ticks unticked, place order, live status page `#/p/order/status/<token>`), `#/p/t/<token>` (QR at the table: the table's menu; guests add items to the table's open check (lines marked from guest, sent per the channel's auto_fire or after the server confirms), call the server, ask for the bill; the server owns the check (Sunday's hybrid)).
Agent jobs (`jobs_channels.js`): `channel_publish { channel_id }` (menu, prices and hours pushed by the agent with its own tools where no API exists; proposed), `payout_reconcile { payout_id }` (matches payout lines to orders, notes commission and disputes; allow; adjustments proposed; switch: a payout statement is imported).
Authorised edits: export `components/channels/ChannelStrip.tsx` (pause 20 or 40 minutes or the rest of the day, add minutes) and `components/channels/IncomingOrders.tsx` (accept or reject new orders with a sound); wiring them into the register and kitchen top bars is a later integration pass. The floor's table sheet gets a "Print QR" action through a component you export (`components/channels/TableQr.tsx`), wired later.
