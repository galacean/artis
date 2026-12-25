import type { SupportedLocale } from '@galacean/artis-app-protocol';

export const locales = {
  'zh-CN': {
    description: '让 Agent 直接生成或编辑图片、视频和音频。关闭后，UI 设计仍可生成配图。',
  },
  'zh-TW': {
    description: '讓 Agent 直接產生或編輯圖片、影片和音訊。停用後 UI 設計仍可產生配圖。',
  },
  en: {
    description: 'Let the agent generate or edit images, video and audio directly. UI Design can still generate images when this is off.',
  },
  de: {
    description: 'Der Agent erstellt und bearbeitet Bilder, Videos und Audio direkt. UI Design kann auch bei deaktiviertem Plugin Bilder erstellen.',
  },
  ja: {
    description: 'エージェントが画像、動画、音声を直接生成・編集できます。オフでも UI Design の画像生成は使えます。',
  },
  ko: {
    description: '에이전트가 이미지, 동영상, 오디오를 직접 생성하거나 편집합니다. 꺼도 UI Design에서 이미지를 만들 수 있습니다.',
  },
  fr: {
    description: 'L’agent génère ou modifie directement des images, vidéos et sons. UI Design peut toujours générer des images si cette option est désactivée.',
  },
  pt: {
    description: 'O agente gera ou edita imagens, vídeo e áudio diretamente. Mesmo com o plugin desativado, o UI Design pode gerar imagens.',
  },
  es: {
    description: 'El agente genera o edita imágenes, vídeo y audio directamente. UI Design puede seguir generando imágenes si se desactiva.',
  },
  tr: {
    description: 'Ajan doğrudan görüntü, video ve ses oluşturur veya düzenler. Bu kapalıyken de UI Design görüntü oluşturabilir.',
  },
  ar: {
    description: 'يستطيع الوكيل إنشاء الصور والفيديو والصوت وتعديلها مباشرةً. يظل إنشاء الصور في UI Design متاحًا بعد التعطيل.',
  },
  ru: {
    description: 'Агент создаёт и редактирует изображения, видео и аудио. После отключения UI Design по-прежнему может создавать изображения.',
  },
  uk: {
    description: 'Агент створює та редагує зображення, відео й аудіо. Після вимкнення UI Design і надалі зможе створювати зображення.',
  },
  th: {
    description: 'ให้เอเจนต์สร้างหรือแก้ไขรูปภาพ วิดีโอ และเสียงได้โดยตรง แม้ปิดอยู่ UI Design ก็ยังสร้างรูปภาพได้',
  },
} satisfies Record<SupportedLocale, Record<string, string>>;
