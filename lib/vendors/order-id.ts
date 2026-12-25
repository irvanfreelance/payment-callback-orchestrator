export const ORDER_ID_MAX_LENGTH = 128;
export const ORDER_ID_PATTERN = /^[A-Za-z0-9._~-]{1,128}$/;
export const MIDTRANS_DASHBOARD_TEST_ORDER_PREFIX = "payment_notif_test_";

export function isValidOrderId(orderId: string): boolean {
  return ORDER_ID_PATTERN.test(orderId);
}

export function isMidtransDashboardTestOrderId(orderId: string): boolean {
  return orderId.startsWith(MIDTRANS_DASHBOARD_TEST_ORDER_PREFIX);
}

export type MidtransTestNotificationAck = {
  status: 200;
  body: {
    status: "ok";
    test_notification: true;
    order_id: string;
  };
};

export function midtransTestNotificationAck(orderId: string): MidtransTestNotificationAck {
  return {
    status: 200,
    body: {
      status: "ok",
      test_notification: true,
      order_id: orderId,
    },
  };
}
