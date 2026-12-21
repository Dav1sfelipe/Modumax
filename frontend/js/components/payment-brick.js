// Payment Brick do Mercado Pago. Os campos do cartão são iframes do gateway:
// o número nunca passa pelo JavaScript nem pelo servidor da Modumax, só o token.
let sdk;
function loadSdk() {
  sdk ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://sdk.mercadopago.com/js/v2';
    s.onload = resolve;
    s.onerror = () => { sdk = null; s.remove(); reject(new Error('sdk')); };
    document.head.append(s);
  });
  return sdk;
}

export async function mountPaymentBrick(containerId, { publicKey, order, onPay, onReady, onError }) {
  await loadSdk();
  const mp = new window.MercadoPago(publicKey, { locale: 'pt-BR' });
  const [firstName, ...rest] = order.customer_name.split(' ');
  // O SDK não lança erro ao falhar: devolve null ou simplesmente nunca chama onReady.
  let ready = false;
  const limit = setTimeout(() => { if (!ready) onError(new Error('timeout')); }, 25000);
  const controller = await mp.bricks().create('payment', containerId, {
    initialization: {
      amount: order.total_cents / 100,
      payer: { email: order.customer_email, firstName, lastName: rest.join(' '), identification: { type: 'CPF', number: order.customer_cpf } },
    },
    customization: {
      paymentMethods: { creditCard: 'all', bankTransfer: 'all', ticket: 'all', maxInstallments: 12 },
      visual: {
        hideFormTitle: true,
        style: { theme: 'flat', customVariables: { baseColor: '#30231D', baseColorFirstVariant: '#765039', baseColorSecondVariant: '#43322A', textPrimaryColor: '#30231D', textSecondaryColor: '#6B625C', outlinePrimaryColor: '#CDBFB1', borderRadiusMedium: '8px', borderRadiusLarge: '12px' } },
      },
    },
    callbacks: {
      onReady: () => { ready = true; clearTimeout(limit); onReady(); },
      onSubmit: ({ formData }) => onPay({
        payment_method_id: formData.payment_method_id, token: formData.token, issuer_id: formData.issuer_id, installments: formData.installments,
        payer: { email: formData.payer?.email, identification: formData.payer?.identification },
      }),
      onError: (error) => { if (error?.type === 'critical') { clearTimeout(limit); onError(error); } else console.warn('[mercado pago]', error?.message); },
    },
  });
  if (!controller) { clearTimeout(limit); throw new Error('brick'); }
  return controller;
}
