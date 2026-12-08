export async function fileToCompactDataUrl(
  file: File,
  options: { maxWidth?: number; maxHeight?: number; maxBytes?: number; quality?: number } = {}
): Promise<string> {
  const { maxWidth = 1200, maxHeight = 1200, maxBytes = 380000, quality = 0.82 } = options;

  // Keep GIFs as-is if already within limit
  if (file.type === 'image/gif') {
    if (file.size > maxBytes) {
      throw new Error('O GIF é muito grande (máximo ~370KB para manter carregamento rápido).');
    }
    return readFileAsDataUrl(file);
  }

  // Video or Audio files
  if (file.type.startsWith('video/') || file.type.startsWith('audio/')) {
    if (file.size > 650000) {
      throw new Error('Arquivo de mídia excede ~630KB. Use um clipe mais curto ou leve.');
    }
    return readFileAsDataUrl(file);
  }

  // Compress static images (JPG/PNG/WebP) using Canvas
  const rawDataUrl = await readFileAsDataUrl(file);
  if (rawDataUrl.length <= maxBytes && file.type === 'image/webp') {
    return rawDataUrl;
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      let { width, height } = img;
      const ratio = Math.min(1, maxWidth / width, maxHeight / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);

      let q = quality;
      let result = canvas.toDataURL('image/webp', q);
      if (result.length > maxBytes) {
        q = 0.65;
        result = canvas.toDataURL('image/jpeg', q);
      }
      if (result.length > maxBytes) {
        q = 0.48;
        result = canvas.toDataURL('image/jpeg', q);
      }
      if (result.length > maxBytes) {
        reject(new Error('Imagem muito grande mesmo após compressão. Escolha uma imagem menor.'));
        return;
      }
      resolve(result);
    };
    img.onerror = () => reject(new Error('Não foi possível ler a imagem selecionada.'));
    img.src = rawDataUrl;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Erro ao ler arquivo.'));
    reader.readAsDataURL(file);
  });
}

export function extractYouTubeId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const u = new URL(trimmed);
    if (u.hostname.includes('youtu.be')) {
      const id = u.pathname.replace('/', '').slice(0, 11);
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    const v = u.searchParams.get('v');
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
    const shorts = u.pathname.match(/\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{11})/);
    if (shorts) return shorts[1];
  } catch {
    return null;
  }
  return null;
}

export function formatRelativeTime(ts: any): string {
  if (!ts) return 'agora';
  const date = typeof ts?.toDate === 'function' ? ts.toDate() : new Date(ts);
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return 'agora';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d`;
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
}

export function generateId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}
