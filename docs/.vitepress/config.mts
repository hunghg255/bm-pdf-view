import { defineConfig, type DefaultTheme } from 'vitepress';

const REPO = 'https://github.com/hunghg255/bm-pdf-view';
/** Where the site is served from: GitHub Pages serves the repo under /bm-pdf-view/. */
const BASE = process.env.DOCS_BASE ?? '/bm-pdf-view/';

function sidebar(prefix: '' | '/vi', vi: boolean): DefaultTheme.SidebarItem[] {
  const t = (en: string, viText: string) => (vi ? viText : en);
  const p = (path: string) => `${prefix}${path}`;
  return [
    {
      text: t('Introduction', 'Giới thiệu'),
      items: [
        { text: t('What is bm-pdf-view?', 'bm-pdf-view là gì?'), link: p('/guide/') },
        { text: t('Getting started', 'Bắt đầu'), link: p('/guide/getting-started') },
      ],
    },
    {
      text: t('Concepts', 'Khái niệm'),
      items: [
        { text: t('Engine', 'Engine'), link: p('/guide/engine') },
        { text: t('Plugins', 'Plugin'), link: p('/guide/plugins') },
        { text: t('Documents', 'Tài liệu'), link: p('/guide/documents') },
        { text: t('React hooks', 'React hook'), link: p('/guide/react-hooks') },
      ],
    },
    {
      text: t('Guides', 'Hướng dẫn'),
      items: [
        { text: t('Minimal viewer', 'Trình xem tối giản'), link: p('/guide/minimal-viewer') },
        { text: t('Full viewer block', 'Khối trình xem đầy đủ'), link: p('/guide/full-viewer') },
        { text: t('Composing registry items', 'Ghép các item registry'), link: p('/guide/composing') },
        { text: t('Search', 'Tìm kiếm'), link: p('/guide/search') },
        { text: t('Annotations', 'Chú thích'), link: p('/guide/annotations') },
        { text: t('Forms', 'Biểu mẫu'), link: p('/guide/forms') },
        { text: t('Thumbnails', 'Ảnh thu nhỏ'), link: p('/guide/thumbnails') },
        { text: t('Large documents & performance', 'Tài liệu lớn & hiệu năng'), link: p('/guide/performance') },
        { text: t('Self-hosting the wasm / CSP', 'Tự host wasm / CSP'), link: p('/guide/self-hosting') },
      ],
    },
    {
      text: t('Reference', 'Tham khảo'),
      items: [
        { text: t('Registry items', 'Các item registry'), link: p('/reference/registry') },
        { text: t('Entry points', 'Các entry point'), link: p('/reference/entry-points') },
      ],
    },
    {
      text: t('More', 'Khác'),
      items: [
        { text: t('Migration from EmbedPDF', 'Chuyển từ EmbedPDF'), link: p('/guide/migration') },
        { text: t('Benchmarks', 'Đo hiệu năng'), link: p('/guide/benchmarks') },
        { text: t('Device benchmark', 'Đo trên máy của bạn'), link: p('/guide/device-benchmark') },
        { text: t('License & attribution', 'Giấy phép & ghi công'), link: p('/guide/license') },
        { text: t('Playground', 'Playground'), link: p('/playground') },
      ],
    },
  ];
}

function nav(prefix: '' | '/vi', vi: boolean): DefaultTheme.NavItem[] {
  return [
    { text: vi ? 'Hướng dẫn' : 'Guide', link: `${prefix}/guide/getting-started`, activeMatch: `${prefix}/guide/` },
    { text: vi ? 'Tham khảo' : 'Reference', link: `${prefix}/reference/registry`, activeMatch: `${prefix}/reference/` },
    { text: 'Playground', link: `${prefix}/playground` },
  ];
}

export default defineConfig({
  base: BASE,
  title: 'bm-pdf-view',
  cleanUrls: true,
  lastUpdated: false,
  // The registry is copied into dist/r after the build; links to it are not pages.
  ignoreDeadLinks: [/^\/r\//, /^https?:\/\/localhost/],
  head: [['link', { rel: 'icon', type: 'image/svg+xml', href: `${BASE}logo.svg` }]],
  themeConfig: {
    logo: '/logo.svg',
    socialLinks: [{ icon: 'github', link: REPO }],
    search: {
      provider: 'local',
      options: {
        locales: {
          vi: {
            translations: {
              button: { buttonText: 'Tìm kiếm', buttonAriaLabel: 'Tìm kiếm' },
              modal: {
                noResultsText: 'Không có kết quả cho',
                resetButtonTitle: 'Xoá',
                footer: { selectText: 'chọn', navigateText: 'di chuyển', closeText: 'đóng' },
              },
            },
          },
        },
      },
    },
  },
  locales: {
    root: {
      label: 'English',
      lang: 'en-US',
      description: 'A PDF viewer for React: PDFium in WebAssembly, a headless core on npm, the UI as a shadcn registry.',
      themeConfig: {
        nav: nav('', false),
        sidebar: sidebar('', false),
        editLink: { pattern: `${REPO}/edit/main/docs/:path`, text: 'Edit this page on GitHub' },
        footer: {
          message: 'Apache-2.0. Derived from EmbedPDF (Apache-2.0); PDFium is BSD-3-Clause.',
          copyright: 'bm-pdf-view contributors',
        },
      },
    },
    vi: {
      label: 'Tiếng Việt',
      lang: 'vi-VN',
      link: '/vi/',
      description: 'Trình xem PDF cho React: PDFium chạy bằng WebAssembly, lõi headless trên npm, giao diện là registry của shadcn.',
      themeConfig: {
        nav: nav('/vi', true),
        sidebar: sidebar('/vi', true),
        editLink: { pattern: `${REPO}/edit/main/docs/:path`, text: 'Sửa trang này trên GitHub' },
        docFooter: { prev: 'Trang trước', next: 'Trang sau' },
        outline: { label: 'Trên trang này' },
        lastUpdated: { text: 'Cập nhật lần cuối' },
        returnToTopLabel: 'Lên đầu trang',
        sidebarMenuLabel: 'Menu',
        darkModeSwitchLabel: 'Giao diện',
        lightModeSwitchTitle: 'Chuyển sang sáng',
        darkModeSwitchTitle: 'Chuyển sang tối',
        langMenuLabel: 'Đổi ngôn ngữ',
        footer: {
          message: 'Apache-2.0. Dựa trên EmbedPDF (Apache-2.0); PDFium theo giấy phép BSD-3-Clause.',
          copyright: 'Những người đóng góp bm-pdf-view',
        },
      },
    },
  },
  vite: {
    // The viewer's engine emits its WebAssembly and workers through `new URL(..., import.meta.url)`;
    // prebundling would move those files away from the code that points at them.
    optimizeDeps: { exclude: ['@bm-pdf-view/viewer', '@bm-pdf-view/engine', '@bm-pdf-view/engine-runtime-wasm32'] },
    build: { chunkSizeWarningLimit: 4096 },
  },
});
