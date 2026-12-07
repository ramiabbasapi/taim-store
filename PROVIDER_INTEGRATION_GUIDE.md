# دليل ربط مزودي الخدمات والدفع — TAIM STORE

يدعم المتجر موصلاً عاماً لواجهات HTTP/JSON. لا يكفي وضع رابط API فقط؛ يجب أن تتطابق أسماء المسارات والحقول وحالات النجاح مع توثيق المورد. ابدأ دائماً بوضع Sandbox.

## 1) ربط API بمنتج

1. أضف المزود من **لوحة الإدارة → مزودو API**.
2. أدخل `Base URL` عاماً عبر HTTPS، وحدد نوع المصادقة.
3. ضع اسم متغير البيئة فقط في `secret_ref`، ثم أضف القيمة الحقيقية في Railway Variables. مثال: `SUPPLIER_A_TOKEN`.
4. في `request_config` مثال:

```json
{
  "order_endpoint": "/v1/orders",
  "health_endpoint": "/health",
  "method": "POST",
  "timeout_ms": 20000,
  "idempotency_header": "Idempotency-Key"
}
```

5. في `response_config` استخدم مفاتيح الاستجابة الفعلية عند المورد:

```json
{
  "status_path": "data.status",
  "external_id_path": "data.order_id",
  "success_values": ["success", "completed"]
}
```

6. فعّل المزود واختبر Health Endpoint.
7. افتح **المنتجات** وأضف المنتج أو عدّله، واختر `API`، ثم اختر المزود وأدخل SKU الخاص بالخدمة.
8. في `provider_field_map` اكتب أسماء الحقول التي يتوقعها المورد والمسارات المقابلة لها في بيانات الطلب. مثال:

```json
{
  "player_id": "order.target",
  "service_id": "product.sku",
  "quantity": "order.qty"
}
```

إذا كان المنتج يحتاج حقولاً إضافية، أضف تعريفاتها في حقول المنتج المطلوبة/الاختيارية عبر إعدادات المنتج المتقدمة. المنتج الذي لا تختار له مزوداً يبقى يدوياً.

## 2) ربط API بخيار إيداع

1. في إعدادات المزود فعّل `supports_idempotency` فقط إذا كان المورد يدعم فعلاً مفتاح منع التكرار، وأدخل `webhook_secret_ref`.
2. أضف متغير Webhook السري في Railway، ولا تحفظ قيمته داخل قاعدة البيانات.
3. من **طرق إيداع المحفظة** اختر `API` واربط طريقة الإيداع بالمزود.
4. `payment_config` مثال توضيحي؛ عدّل الحقول والمسارات حسب توثيق بوابة الدفع:

```json
{
  "create_endpoint": "/v1/payment-intents",
  "method": "POST",
  "idempotency_header": "Idempotency-Key",
  "static_body": {},
  "request_fields": {
    "amount": "deposit.amount",
    "currency": "deposit.currency",
    "merchant_reference": "deposit.idempotency_key",
    "webhook_url": "deposit.webhook_url"
  },
  "response_status_path": "status",
  "success_values": ["created", "success"],
  "response_reference_path": "data.reference",
  "response_payment_url_path": "data.checkout_url",
  "webhook": {
    "signature_header": "x-provider-signature",
    "event_id_path": "id",
    "reference_path": "data.reference",
    "status_path": "data.status",
    "amount_path": "data.amount",
    "currency_path": "data.currency",
    "success_values": ["paid", "completed", "success"]
  }
}
```

5. عنوان Webhook الذي ترسله إلى بوابة الدفع هو:

`https://YOUR_STORE_HOST/api/webhooks/deposits/PROVIDER_CODE`

6. موصل Webhook العام يتحقق من HMAC-SHA256 على نص جسم الطلب الخام، باستخدام متغير `webhook_secret_ref`. يجب أن ترسل البوابة قيمة Hex في الترويسة المحددة، أو `sha256=<hex>`.
7. لا تتم إضافة الرصيد عند إنشاء رابط الدفع. تتم الإضافة فقط بعد وصول Webhook صحيح، مطابق لمرجع العملية والمبلغ والعملة، وبحدث غير مكرر.

## 3) حدود التوافق

- الموصل العام يدعم HTTPS JSON POST/PUT ومصادقة Bearer أو API-Key Header أو Basic.
- لا يدعم OAuth2 أو HMAC خاصاً بطلبات إنشاء الطلبات أو تنسيقات Webhook غير HMAC-SHA256 ضمن هذا الموصل.
- أسماء JSON ومسارات الاستجابة تختلف بين الموردين. يجب اختبار كل مزود في Sandbox قبل تفعيل Live.
- إذا كان المزود لا يدعم Idempotency أو لا يرسل Webhook موثوقاً، لا تربطه كطريقة إيداع آلية؛ استخدم طريقة يدوية حتى لا يتعرض رصيد العملاء للتكرار أو التأكيد الخاطئ.
- لا يمكن اعتماد تكامل مزود بعينه دون وثائق API الفعلية وبيانات Sandbox الخاصة به.
