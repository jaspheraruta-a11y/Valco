// Modular payment provider abstraction prepared for future PayMongo integration.
// Never stores raw card details.

export interface PaymentGatewayStatus {
  paymongoConfigured: boolean;
  supportedMethods: Array<{
    id: string;
    label: string;
    description: string;
    requiresProofUpload: boolean;
  }>;
}

export function getPaymentGatewayStatus(): PaymentGatewayStatus {
  const paymongoConfigured = Boolean(process.env.PAYMONGO_SECRET_KEY);
  return {
    paymongoConfigured,
    supportedMethods: [
      {
        id: 'cash_pickup',
        label: 'Cash on Pickup',
        description: 'Pay in cash when collecting your order at the counter.',
        requiresProofUpload: false,
      },
      {
        id: 'cash_delivery',
        label: 'Cash on Delivery',
        description: 'Pay in cash directly to our Valencia City rider upon delivery.',
        requiresProofUpload: false,
      },
      {
        id: 'cash_dine_in',
        label: 'Cash for Dine-In',
        description: 'Settle your bill in cash at the cafe counter.',
        requiresProofUpload: false,
      },
      {
        id: 'qr_gcash_maya',
        label: 'GCash / Maya / QRPh',
        description: 'Scan our official QR code and upload your payment screenshot for staff verification.',
        requiresProofUpload: true,
      },
      {
        id: 'card_at_store',
        label: 'Card at Store',
        description: 'Tap or insert your debit/credit card at our cafe POS terminal.',
        requiresProofUpload: false,
      },
    ],
  };
}
