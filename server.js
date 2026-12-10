const express = require('express');
const path = require('path');
const { MercadoPagoConfig, Payment } = require('mercadopago');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const MODO_GRATUITO = process.env.MODO_GRATUITO === 'true';

const client = new MercadoPagoConfig({
  accessToken: process.env.MP_ACCESS_TOKEN || ''
});

app.get('/api/config', (req, res) => {
  res.json({
    publicKey: process.env.MP_PUBLIC_KEY || '',
    valor: MODO_GRATUITO ? 0 : 2.90,
    modoGratuito: MODO_GRATUITO
  });
});

app.post('/api/criar-pagamento', async (req, res) => {
  try {
    // Máscara de gratuidade controlada pelo EasyPanel
    if (MODO_GRATUITO) {
      return res.json({
        id: 'teste-gratuito-' + Date.now(),
        status: 'approved',
        qr_code: null,
        qr_code_base64: null
      });
    }

    const { formData, email } = req.body;
    const payment = new Payment(client);

    const body = {
      transaction_amount: 2.90,
      description: 'DeclaraPro - Procuração / Declaração Oficial A4 (Jaraguá Hub)',
      payment_method_id: formData.payment_method_id,
      payer: {
        email: email || formData.payer?.email || 'cliente@jaraguahub.com.br',
        identification: formData.payer?.identification
      }
    };

    if (formData.token) body.token = formData.token;
    if (formData.installments) body.installments = Number(formData.installments);
    if (formData.issuer_id) body.issuer_id = formData.issuer_id;

    const result = await payment.create({ body });

    res.json({
      id: result.id,
      status: result.status,
      qr_code: result.point_of_interaction?.transaction_data?.qr_code || null,
      qr_code_base64: result.point_of_interaction?.transaction_data?.qr_code_base64 || null
    });
  } catch (error) {
    console.error('Erro Mercado Pago:', error);
    res.status(500).json({ error: 'Falha ao processar pagamento' });
  }
});

app.get('/api/status-pagamento/:id', async (req, res) => {
  try {
    if (MODO_GRATUITO || String(req.params.id).startsWith('teste-gratuito')) {
      return res.json({ status: 'approved' });
    }

    const payment = new Payment(client);
    const result = await payment.get({ id: req.params.id });
    res.json({ status: result.status });
  } catch (error) {
    res.status(500).json({ error: 'Erro ao consultar status' });
  }
});

const PORT = process.env.PORT || 80;
app.listen(PORT, () => {
  console.log(`DeclaraPro rodando na porta ${PORT} | Modo Gratuito: ${MODO_GRATUITO}`);
});
