export function createMobilePrototypeHTML () {
  return `
    <main style="box-sizing:border-box;width:100%;height:100%;display:flex;flex-direction:column;gap:14px;padding:18px;background:#f7fafc;font-family:Inter,system-ui,sans-serif;color:#172033;">
      <section>
        <h1 style="margin:0;font-size:28px;line-height:1.05;">Mobile Prototype</h1>
        <p style="margin:8px 0 0;font-size:14px;line-height:1.5;color:#53606f;">这段 inline HTML 内容被装载进 mobile shell。</p>
      </section>
      <section style="display:grid;gap:10px;padding:16px;border-radius:18px;background:#fff;box-shadow:0 12px 28px rgba(23,32,51,.1);">
        <div style="display:flex;justify-content:space-between;align-items:center;padding:12px;border-radius:14px;background:#eef5ff;color:#1b5ec9;font-weight:700;"><span>任务完成</span><strong id="count">3</strong></div>
        <p id="copy" style="margin:0;font-size:14px;line-height:1.5;color:#53606f;">shell 负责外层设备容器，content 可以替换成任意 kind。</p>
        <button id="action" style="width:100%;border:0;border-radius:14px;padding:13px 14px;color:#fff;background:#172033;font-weight:700;cursor:pointer;">完成一个任务</button>
      </section>
      <nav style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:auto;">
        <div style="height:44px;display:grid;place-items:center;border-radius:14px;color:#fff;background:#2f6fed;font-size:12px;font-weight:700;">Today</div>
        <div style="height:44px;display:grid;place-items:center;border-radius:14px;background:#fff;color:#687588;font-size:12px;font-weight:700;">Plan</div>
        <div style="height:44px;display:grid;place-items:center;border-radius:14px;background:#fff;color:#687588;font-size:12px;font-weight:700;">Me</div>
      </nav>
      <script>
        let value = 3
        document.querySelector('#action').addEventListener('click', () => {
          value += 1
          document.querySelector('#count').textContent = String(value)
          document.querySelector('#copy').textContent = '已在 mobile shell 内处理点击事件：' + value
        })
      </script>
    </main>
  `;
}
