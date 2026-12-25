export const TAILWIND_AUTHORING_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <script src="https://cdn.tailwindcss.com"></script>
  <script id="tailwind-config">
    tailwind.config = {
      theme: {
        extend: {
          colors: {
            surface: '#f7f7fb',
            'on-surface': '#242631',
            primary: '#5b45e0',
            'primary-container': '#ece9ff',
            accent: '#ef6c4d'
          },
          spacing: {
            'space-sm': '12px',
            'space-md': '20px',
            'space-lg': '32px',
            card: '360px',
            section: '520px'
          },
          borderRadius: { card: '12px' },
          fontFamily: {
            heading: ['Noto Sans SC', 'PingFang SC', 'system-ui', 'sans-serif'],
            body: ['Noto Sans SC', 'PingFang SC', 'system-ui', 'sans-serif']
          },
          fontSize: { hero: ['36px', { lineHeight: '1.15' }] }
        }
      }
    }
  </script>
  <style>html,body{margin:0;min-height:100%;background:#f7f7fb}</style>
</head>
<body>
  <main class="min-h-screen bg-surface p-space-lg text-on-surface font-body">
    <section class="relative mx-auto flex max-w-5xl flex-col gap-space-lg rounded-card bg-white p-space-lg shadow-sm md:flex-row md:items-center">
      <span class="absolute left-space-sm top-space-sm rounded-full bg-accent px-2 py-1 text-xs font-semibold text-white">可定位</span>
      <div class="flex flex-1 flex-col items-start gap-space-md">
        <span class="rounded-full bg-primary-container px-space-sm py-1 text-sm font-semibold text-primary">Tailwind-first HTML editing</span>
        <h1 class="font-heading text-hero font-bold tracking-tight text-on-surface md:text-[44px] hover:text-primary">在画布中编辑语义 class</h1>
        <p class="max-w-xl text-base leading-7 text-gray-600">切换 Base、md 与 Hover，修改字体、颜色、盒模型和布局，检查 class diff 是否保持响应式语义。</p>
        <div class="flex flex-wrap items-center gap-space-sm">
          <button class="rounded-card bg-primary px-space-md py-space-sm font-semibold text-white hover:bg-accent focus:outline-2 focus:outline-primary">主要操作</button>
          <button class="rounded-card border border-gray-300 px-space-md py-space-sm font-semibold text-on-surface hover:border-primary hover:text-primary">次要操作</button>
        </div>
      </div>
      <img class="h-64 w-card rounded-card object-cover md:h-80" src="https://images.unsplash.com/photo-1558655146-9f40138edfeb?auto=format&fit=crop&w=900&q=80" alt="桌面上的设计工具与色卡" width="900" height="600">
    </section>
  </main>
</body>
</html>`;
