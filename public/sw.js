// Keep authenticated data and manga out of persistent service worker caches.
self.addEventListener('fetch', (event) => {
  if (event.request.mode === 'navigate' && event.request.method === 'GET') {
    event.respondWith(
      fetch(event.request).catch(
        () =>
          new Response(
            '<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>MoonShelf</title><body style="background:#f7faff;color:#112744;text-align:center;padding:20vh 5vw;font-family:Plus Jakarta Sans,Anuphan,system-ui,sans-serif"><h1>MoonShelf</h1><p>เชื่อมต่ออินเทอร์เน็ตเพื่อกลับมาอ่านต่อ</p><a href="/" style="color:#066bc7">ลองอีกครั้ง</a></body></html>',
            { headers: { 'Content-Type': 'text/html;charset=UTF-8' } },
          ),
      ),
    )
  }
})
