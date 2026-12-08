// Service worker بسيط: يجعل المتجر قابلاً للتثبيت فقط. لا يخزّن أي صفحة (الأرصدة والطلبات يجب أن تكون حيّة دائماً).
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
