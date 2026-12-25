import type { ArtisData } from '@galacean/artis';

export function readJSONFile (): Promise<ArtisData> {
  return new Promise((resolve, reject) => {
    const file = document.createElement('input');

    file.type = 'file';
    file.accept = '.json';
    file.onchange = e => {
      const file = (e.target as HTMLInputElement).files?.[0];

      if (!file) {
        reject(new Error('No file selected'));
      }

      const reader = new FileReader();

      reader.onload = e => {
        const text = e.target?.result as string;
        const data = JSON.parse(text) as unknown as ArtisData;

        resolve(data);
      };
      reader.onerror = () => {
        reject(new Error(`Failed to read file: ${reader.error?.message ?? 'unknown FileReader error'}`));
      };

      void file?.arrayBuffer().then(buffer => {
        const blob = new Blob([buffer], { type: 'application/json' });

        reader.readAsText(blob);
      });
    };
    file.click();
  });
}

export function downloadJSON (data: ArtisData, name?: string) {
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');

  a.href = url;
  a.download = name ?? 'page-data.json';
  a.click();
}

export function downloadHTML (html: string, name?: string) {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');

  a.href = url;
  a.download = name ?? 'html-prototype.html';
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
