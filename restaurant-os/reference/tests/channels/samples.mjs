// Recorded-style sample payloads of each provider (the shapes of their public docs), filled with
// the test menu's references. Each returns { body (object), ext (the order id at the platform) }.
export function deliverect(m, ext, o = {}) {
  return {
    ext,
    body: {
      _id: ext,
      channelOrderId: 'CH-' + ext,
      channelOrderDisplayId: 'D' + ext.slice(-4),
      channelLinkId: 'link1',
      location: 'loc-1',
      account: 'acc-1',
      status: o.status ?? 10,
      orderType: o.orderType ?? 2,
      channel: 1,
      decimalDigits: 2,
      deliveryIsAsap: true,
      created: new Date().toISOString(),
      customer: { name: 'Mei Ling', phoneNumber: '+60123456789', email: 'mei@example.com', note: 'Ring twice' },
      deliveryAddress: { street: 'Jalan Telawi', streetNumber: '12', postalCode: '59100', city: 'Kuala Lumpur', extraAddressInfo: 'Level 3' },
      orderIsAlreadyPaid: true,
      payment: { amount: 5480, type: 0 },
      deliveryCost: 500,
      serviceCharge: 0,
      discountTotal: 0,
      tip: 0,
      items: [
        { plu: m.plu.Burger, name: 'Burger', price: 3290, quantity: 1, remark: 'No onions', subItems: [{ plu: m.options.Medium, name: 'Medium', price: 0, quantity: 1, subItems: [] }, { plu: m.options.Cheese, name: 'Cheese', price: 150, quantity: 1, subItems: [] }] },
        { plu: m.plu['Iced tea'], name: 'Iced tea', price: 650, quantity: 2, subItems: [] },
      ],
      note: '',
    },
  };
}

export function deliverectCancel(ext) {
  return { _id: ext, status: 100, cancellationReason: 'Customer cancelled' };
}

export function otter(m, ext, o = {}) {
  return {
    ext,
    body: {
      eventId: 'ev-' + ext,
      eventTime: new Date().toISOString(),
      eventType: o.eventType ?? 'orders.new_order',
      metadata: {
        storeId: 'store-1',
        applicationId: 'app-1',
        resourceId: ext,
        payload: {
          externalIdentifiers: { id: ext, friendlyId: 'OT' + ext.slice(-3), source: 'ubereats' },
          currencyCode: 'MYR',
          customer: { name: 'Arjun', phone: '+60111222333' },
          customerNote: '',
          items: [
            { id: m.items['Nasi lemak'], name: 'Nasi lemak', quantity: 2, price: 21.9, modifiers: [] },
            { id: m.items.Cheesecake, name: 'Cheesecake', quantity: 1, price: 16.9, modifiers: [] },
          ],
          orderTotal: { subtotal: 60.7, tax: 3.64, deliveryFee: 5, tip: 0, discount: 0, total: 69.34 },
          fulfillmentInfo: { fulfillmentMode: 'DELIVERY', schedulingType: 'ASAP' },
          orderedAt: new Date().toISOString(),
        },
      },
    },
  };
}

export function urbanpiper(m, ext) {
  return {
    ext,
    body: {
      customer: { name: 'Siti', phone: '+60199988877', email: 'siti@example.com', address: { line_1: '8 Jalan Bangsar', city: 'Kuala Lumpur', pin: '59200' } },
      order: {
        details: { id: ext, ext_platforms: [{ name: 'foodpanda', id: 'FP' + ext.slice(-4) }], order_type: 'delivery', created: Date.now(), order_subtotal: 47.8, order_total: 50.67, total_taxes: 2.87, total_charges: 0, discount: 0, instructions: 'Leave at the guard house' },
        items: [{ merchant_id: m.plu.Satay, title: 'Satay', quantity: 2, price: 15.9, options_to_add: [] }, { merchant_id: m.plu['Iced tea'], title: 'Iced tea', quantity: 1, price: 6.5, options_to_add: [] }],
        payment: [{ option: 'payment_gateway', amount: 50.67 }],
        store: { merchant_ref_id: 'bangsar-1' },
      },
    },
  };
}

export function grab(m, ext, o = {}) {
  return {
    ext,
    body: {
      orderID: ext,
      shortOrderNumber: 'GF-' + ext.slice(-3),
      merchantID: 'MERCHANT-1',
      partnerMerchantID: 'BGS',
      paymentType: 'CASHLESS',
      cutlery: false,
      orderTime: new Date().toISOString(),
      currency: { code: 'MYR', symbol: 'RM', exponent: 2 },
      featureFlags: { orderAcceptedType: o.accept ?? 'MANUAL', orderType: o.orderType ?? 'DeliveredByGrab', paymentType: 'CASHLESS' },
      items: (o.items ?? [{ id: m.items.Ribeye, grabItemID: 'G1', quantity: 1, price: 6890, tax: 413, specifications: '', modifiers: [{ id: m.options.Rare, price: 0, tax: 0, quantity: 1 }] }]).map((x) => x),
      price: { subtotal: 6890, tax: 413, merchantChargeFee: 0, grabFundPromo: 0, merchantFundPromo: 0, basketPromo: 0, deliveryFee: 500, eaterPayment: 7803 },
      receiver: { name: 'Kumar', phones: '+60177766655', address: { unitNumber: 'A-3', address: 'Jalan Maarof', postcode: '59000', deliveryInstruction: '' } },
    },
  };
}

export function grabState(ext, state) {
  return { orderID: ext, merchantID: 'MERCHANT-1', partnerMerchantID: 'BGS', state, message: '' };
}

export function webhook(m, ext, o = {}) {
  return {
    ext,
    body: {
      event: 'order.created',
      order: {
        id: ext,
        number: ext.slice(-4),
        type: o.type ?? 'pickup',
        placed_at: new Date().toISOString(),
        due_at: '',
        customer: { name: 'Tan', phone: '+60123000111', email: '', address: '', note: '' },
        items: o.items ?? [{ ref: m.items.Burger, name: 'Burger', qty: 1, unit_minor: 3290, note: '', mods: [{ ref: m.options['Well done'], name: 'Well done', qty: 1, unit_minor: 0 }] }],
        totals: { currency: 'MYR', subtotal_minor: 3290, tax_minor: 197, delivery_minor: 0, fees_minor: 0, tip_minor: 0, discount_minor: 0, total_minor: 3487 },
        paid: true,
        note: '',
      },
    },
  };
}
