<script setup lang="ts">
import { computed } from 'vue';
import { useData } from 'vitepress';
import { data } from '../../meta.data';

/** Hand-written purposes for the main entries; the rest show their package's description. */
const PURPOSE: Record<string, { en: string; vi: string }> = {
  'bm-pdf-view': { en: 'The kernel (everything in bm-pdf-view/core) plus localEngine(), and the Stage plugin.', vi: 'Kernel (toàn bộ bm-pdf-view/core), localEngine() và plugin Stage.' },
  'bm-pdf-view/core': { en: 'The framework-free kernel: createKernel, documents, plugins, capability tokens, commands.', vi: 'Kernel không phụ thuộc framework: createKernel, tài liệu, plugin, capability token, lệnh.' },
  'bm-pdf-view/engine': { en: 'localEngine(): PDFium compiled to WebAssembly, in a Web Worker (in-thread on Node).', vi: 'localEngine(): PDFium biên dịch sang WebAssembly, chạy trong Web Worker (trên Node chạy cùng luồng).' },
  'bm-pdf-view/engine-core': { en: 'The engine contract: types, errors and the shape of every engine call.', vi: 'Hợp đồng của engine: kiểu, lỗi và hình dạng mọi lời gọi engine.' },
  'bm-pdf-view/web': { en: 'The DOM layer the React UI is built on: gestures, cursors, clipboard, file dialogs, printing, theme.', vi: 'Lớp DOM mà giao diện React dựa vào: cử chỉ, con trỏ, clipboard, hộp thoại tệp, in, theme.' },
  'bm-pdf-view/plugin-stage': { en: 'The Stage: virtualized layout, scroll, zoom, pan, spreads and page navigation.', vi: 'Stage: bố cục ảo hoá, cuộn, thu phóng, kéo, trang đôi và chuyển trang.' },
  'bm-pdf-view/plugin-render': { en: 'Sharp page pictures at every zoom, with tiles for deep zoom.', vi: 'Ảnh trang sắc nét ở mọi mức zoom, chia ô (tile) khi zoom sâu.' },
  'bm-pdf-view/plugin-search': { en: 'Full-text search with every hit highlighted.', vi: 'Tìm kiếm toàn văn, đánh dấu mọi kết quả.' },
  'bm-pdf-view/plugin-selection': { en: 'Text selection and copy.', vi: 'Chọn và sao chép văn bản.' },
  'bm-pdf-view/plugin-annotation': { en: 'Annotations: create, edit and delete, with drawing tools.', vi: 'Chú thích: tạo, sửa, xoá, kèm công cụ vẽ.' },
  'bm-pdf-view/plugin-form': { en: 'Fill in AcroForm fields, and build forms.', vi: 'Điền trường AcroForm và tạo biểu mẫu.' },
  'bm-pdf-view/plugin-interaction': { en: 'The active tool, the pointer, the cursor and touch.', vi: 'Công cụ đang dùng, con trỏ, cursor và cảm ứng.' },
  'bm-pdf-view/plugin-outline': { en: 'Bookmarks: show, follow and edit the outline tree.', vi: 'Bookmark: hiển thị, đi tới và sửa cây mục lục.' },
  'bm-pdf-view/plugin-signature': { en: 'Digital signatures: sign fields and validate signatures.', vi: 'Chữ ký số: ký trường và kiểm tra chữ ký.' },
};

const { lang } = useData();
const vi = computed(() => lang.value.startsWith('vi'));
const rows = computed(() =>
  data.entries.map((row) => ({
    ...row,
    text: PURPOSE[row.entry]?.[vi.value ? 'vi' : 'en'] ?? row.description,
  })),
);
</script>

<template>
  <table>
    <thead>
      <tr>
        <th>{{ vi ? 'Import' : 'Import' }}</th>
        <th>{{ vi ? 'Dùng để' : 'What it is' }}</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="row in rows" :key="row.entry">
        <td><code>{{ row.entry }}</code></td>
        <td>{{ row.text }}</td>
      </tr>
    </tbody>
  </table>
</template>
