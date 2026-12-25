export function createDesktopPrototypeHTML () {
  return `
    <div style="box-sizing:border-box;width:100%;height:100%;display:grid;grid-template-columns:190px 1fr;background:#f8fafc;font-family:Inter,system-ui,sans-serif;color:#172033;">
      <aside style="padding:18px;border-right:1px solid #e2e8f0;background:#fff;">
        <div style="font-size:16px;font-weight:800;margin-bottom:16px;">Prototype</div>
        <div style="padding:10px 12px;border-radius:8px;background:#2f6fed;color:#fff;font-size:13px;font-weight:700;">Overview</div>
        <div style="padding:10px 12px;color:#607086;font-size:13px;font-weight:700;">Settings</div>
      </aside>
      <main style="padding:22px;display:grid;grid-template-rows:auto 1fr;gap:16px;min-width:0;">
        <header style="display:flex;align-items:center;justify-content:space-between;gap:16px;">
          <div>
            <h1 style="margin:0;font-size:28px;line-height:1.1;">Desktop Prototype</h1>
            <p style="margin:6px 0 0;color:#607086;font-size:13px;">inline HTML 内容被装载进 desktop shell。</p>
          </div>
          <button id="publish" style="border:0;border-radius:8px;padding:10px 14px;color:#fff;background:#172033;font-weight:700;cursor:pointer;">Publish</button>
        </header>
        <section style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;">
          <div style="padding:16px;border:1px solid #e2e8f0;border-radius:12px;background:#fff;"><span style="color:#607086;font-size:13px;">Views</span><strong id="views" style="display:block;margin-top:10px;font-size:22px;">12.4k</strong></div>
          <div style="padding:16px;border:1px solid #e2e8f0;border-radius:12px;background:#fff;"><span style="color:#607086;font-size:13px;">Status</span><strong id="status" style="display:block;margin-top:10px;font-size:22px;">Draft</strong></div>
          <div style="padding:16px;border:1px solid #e2e8f0;border-radius:12px;background:#fff;"><span style="color:#607086;font-size:13px;">Owner</span><strong style="display:block;margin-top:10px;font-size:22px;">Design</strong></div>
        </section>
      </main>
      <script>
        document.querySelector('#publish').addEventListener('click', () => {
          document.querySelector('#status').textContent = 'Published'
          document.querySelector('#views').textContent = '12.8k'
        })
      </script>
    </div>
  `;
}
