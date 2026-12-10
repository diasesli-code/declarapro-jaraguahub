const express = require('express');
const path = require('path');
const { MercadoPagoConfig, Payment } = require('mercadopago');

const app = express();
const PORT = process.env.PORT || 80;

const MP_PUBLIC_KEY = process.env.MP_PUBLIC_KEY || '';
const MP_ACCESS_TOKEN = process.env.MP_ACCESS_TOKEN || '';
const MODO_GRATUITO = String(process.env.MODO_GRATUITO || 'false').toLowerCase() === 'true';

let mpClient = null;
if (MP_ACCESS_TOKEN) {
  mpClient = new MercadoPagoConfig({ accessToken: MP_ACCESS_TOKEN });
}

app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// --- ARMAZENAMENTO TEMPORÁRIO EM MEMÓRIA (24H) PARA ASSINATURA REMOTA ---
const linksRemotos = new Map();

setInterval(() => {
  const agora = Date.now();
  for (const [id, item] of linksRemotos.entries()) {
    if (agora > item.expiraEm) linksRemotos.delete(id);
  }
}, 30 * 60 * 1000);

app.post('/api/compartilhar', (req, res) => {
  try {
    const id = Math.random().toString(36).substring(2, 8).toUpperCase();
    linksRemotos.set(id, {
      dados: req.body,
      expiraEm: Date.now() + 24 * 60 * 60 * 1000
    });
    res.json({ id });
  } catch (e) {
    res.status(500).json({ erro: 'Falha ao gerar link remoto' });
  }
});

app.get('/api/compartilhar/:id', (req, res) => {
  const id = (req.params.id || '').toUpperCase();
  const item = linksRemotos.get(id);
  if (!item || Date.now() > item.expiraEm) {
    linksRemotos.delete(id);
    return res.status(404).json({ erro: 'Link expirado ou inválido' });
  }
  res.json(item.dados);
});

// --- CONFIGURAÇÃO E PAGAMENTO MERCADO PAGO ---
app.get('/api/config', (req, res) => {
  res.json({
    publicKey: MP_PUBLIC_KEY,
    valor: MODO_GRATUITO ? 0 : 2.90,
    modoGratuito: MODO_GRATUITO
  });
});

app.post('/api/criar-pagamento', async (req, res) => {
  if (MODO_GRATUITO) {
    return res.json({ status: 'approved', id: 'gratis-' + Date.now() });
  }
  if (!mpClient) {
    return res.status(500).json({ erro: 'Mercado Pago não configurado no servidor.' });
  }

  try {
    const { formData, email } = req.body;
    const payment = new Payment(mpClient);

    const body = {
      transaction_amount: 2.90,
      description: 'DeclaraPro A4 Oficial - Jaraguá Hub',
      payment_method_id: formData.payment_method_id,
      payer: {
        email: email || formData?.payer?.email || 'cliente@jaraguahub.com.br',
        identification: formData?.payer?.identification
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
  } catch (err) {
    console.error('Erro Mercado Pago:', err);
    res.status(400).json({ erro: 'Não foi possível processar o pagamento.' });
  }
});

app.get('/api/status-pagamento/:id', async (req, res) => {
  if (MODO_GRATUITO) {
    return res.json({ status: 'approved' });
  }
  if (!mpClient) {
    return res.status(500).json({ erro: 'Mercado Pago não configurado.' });
  }

  try {
    const payment = new Payment(mpClient);
    const result = await payment.get({ id: req.params.id });
    res.json({ status: result.status });
  } catch (err) {
    res.status(400).json({ status: 'pending' });
  }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`DeclaraPro rodando na porta ${PORT} | Modo Gratuito: ${MODO_GRATUITO}`);
});
