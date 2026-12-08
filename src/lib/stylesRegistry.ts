import type { CSSProperties } from 'react';
import type { FrameConfig, PersonalTag } from '../types';

// ============================================================================
// 1. 320+ REAL GOOGLE FONTS CATALOG (Dynamic on-demand loader)
// ============================================================================
export const FONT_CATALOG: string[] = [
  'Plus Jakarta Sans', 'Bricolage Grotesque', 'Outfit', 'Manrope', 'DM Sans', 'Urbanist', 'Sora', 'Poppins',
  'Montserrat', 'Nunito', 'Quicksand', 'Rubik', 'Raleway', 'Work Sans', 'Mulish', 'Barlow', 'Kanit', 'Heebo',
  'Karla', 'Josefin Sans', 'Comfortaa', 'Varela Round', 'Cabin', 'Oxygen', 'Hind', 'Fira Sans', 'Titillium Web',
  'Abel', 'Exo 2', 'Orbitron', 'Audiowide', 'Rajdhani', 'Chakra Petch', 'Syncopate', 'Michroma', 'Quantico',
  'Jura', 'Electrolize', 'Sarpanch', 'Share Tech', 'Share Tech Mono', 'Space Mono', 'JetBrains Mono', 'IBM Plex Mono',
  'Fira Code', 'Source Code Pro', 'Inconsolata', 'Cousine', 'VT323', 'Press Start 2P', 'Silkscreen', 'Pixelify Sans',
  'DotGothic16', 'Tiny5', 'Micro 5', 'Jersey 10', 'Jersey 15', 'Jersey 25', 'Playfair Display', 'Fraunces',
  'Cormorant Garamond', 'Lora', 'Merriweather', 'PT Serif', 'Source Serif 4', 'EB Garamond', 'Crimson Pro', 'Libre Baskerville',
  'Bitter', 'Arvo', 'Rokkitt', 'Zilla Slab', 'Bodoni Moda', 'Cinzel', 'Cinzel Decorative', 'Marcellus', 'Forum',
  'Prata', 'Tenor Sans', 'Yeseva One', 'Abril Fatface', 'DM Serif Display', 'Rozha One', 'Ultra', 'Alfa Slab One',
  'Bebas Neue', 'Oswald', 'Anton', 'Antonio', 'Archivo Black', 'Black Ops One', 'Bungee', 'Bungee Shade',
  'Bungee Inline', 'Righteous', 'Fredoka', 'Baloo 2', 'Bubblegum Sans', 'Chewy', 'Luckiest Guy', 'Bangers',
  'Boogaloo', 'Carter One', 'Titan One', 'Modak', 'Shrikhand', 'Knewave', 'Rubik Bubbles', 'Rubik Glitch',
  'Rubik Wet Paint', 'Rubik Vinyl', 'Rubik Iso', 'Rubik Moonrocks', 'Rubik Beastly', 'Rubik Puddles', 'Rubik Burned',
  'Creepster', 'Nosifer', 'Eater', 'Butcherman', 'Metal Mania', 'New Rocker', 'UnifrakturMaguntia', 'UnifrakturCook',
  'Pirata One', 'MedievalSharp', 'Grenze Gotisch', 'Almendra', 'Macondo', 'Uncial Antiqua', 'Pacifico', 'Lobster',
  'Lobster Two', 'Dancing Script', 'Great Vibes', 'Sacramento', 'Allura', 'Alex Brush', 'Pinyon Script', 'Tangerine',
  'Parisienne', 'Marck Script', 'Kaushan Script', 'Satisfy', 'Courgette', 'Cookie', 'Yellowtail', 'Caveat',
  'Caveat Brush', 'Kalam', 'Patrick Hand', 'Architects Daughter', 'Indie Flower', 'Shadows Into Light', 'Amatic SC',
  'Permanent Marker', 'Rock Salt', 'Gloria Hallelujah', 'Reenie Beanie', 'Nothing You Could Do', 'Covered By Your Grace',
  'Homemade Apple', 'Zeyada', 'La Belle Aurore', 'Cedarville Cursive', 'Kristi', 'Mr Dafoe', 'Mrs Saint Delafield',
  'Herr Von Muellerhoff', 'Petit Formal Script', 'Rouge Script', 'Italianno', 'Niconne', 'Playball', 'Damion', 'Grand Hotel',
  'Leckerli One', 'Berkshire Swish', 'Merienda', 'Aclonica', 'Alegreya', 'Alegreya SC', 'Alice', 'Alkatra',
  'Amaranth', 'Andika', 'Angkor', 'Annie Use Your Telescope', 'Antic Slab', 'Asap', 'Asap Condensed', 'Assistant',
  'Asta Sans', 'Atkinson Hyperlegible', 'B612', 'Bad Script', 'Bahiana', 'Bahianita', 'Bai Jamjuree', 'Barriecito',
  'Barrio', 'Basic', 'Battambang', 'Baumans', 'Be Vietnam Pro', 'Belgrano', 'Bellefair', 'Belleza',
  'Bellota', 'BenchNine', 'Besley', 'Big Shoulders Display', 'Big Shoulders Stencil Display', 'Bigelow Rules', 'Bilbo',
  'BioRhyme', 'Biryani', 'Black Han Sans', 'Blaka', 'Blinker', 'Bowlby One', 'Bowlby One SC', 'Brawler',
  'Bruno Ace', 'Bruno Ace SC', 'Brygada 1918', 'Buda', 'Buenard', 'Butterfly Kids', 'Cagliostro', 'Cairo',
  'Caladea', 'Calistoga', 'Calligraffitti', 'Cambay', 'Cambo', 'Candal', 'Cantarell', 'Cantata One',
  'Cantora One', 'Capriola', 'Caramel', 'Cardo', 'Carme', 'Carrois Gothic', 'Catamaran', 'Caudex',
  'Cedarville', 'Changa', 'Changa One', 'Chango', 'Charm', 'Charmonman', 'Chathura', 'Chau Philomene One',
  'Chelsea Market', 'Cherish', 'Chicle', 'Chilanka', 'Chivo', 'Chonburi', 'Coda', 'Codystar',
  'Coiny', 'Combo', 'Commissioner', 'Concert One', 'Condiment', 'Contrail One', 'Convergence', 'Copse',
  'Corben', 'Corinthia', 'Cormorant', 'Cormorant Infant', 'Cormorant SC', 'Cormorant Unicase', 'Coustard', 'Crafty Girls',
  'Croissant One', 'Crushed', 'Cuprum', 'Cute Font', 'Cutive', 'Dai Banna SIL', 'Darker Grotesque', 'David Libre',
  'Dawning of a New Day', 'Days One', 'Dekko', 'Dela Gothic One', 'Delicious Handrawn', 'Delius', 'Delius Swash Caps',
  'Denk One', 'Devonshire', 'Dhurjati', 'Didact Gothic', 'Diplomata', 'Diplomata SC', 'Do Hyeon', 'Dokdo',
  'Domine', 'Donegal One', 'Dongle', 'Doppio One', 'Dorsa', 'Dosis', 'Dr Sugiyama', 'Duru Sans',
  'DynaPuff', 'Dynalight', 'Eagle Lake', 'East Sea Dokdo', 'Eczar', 'Edu NSW ACT Foundation', 'El Messiri', 'Elsie',
  'Emblema One', 'Emilys Candy', 'Encode Sans', 'Engagement', 'Englebert', 'Enriqueta', 'Ephesis', 'Epilogue',
  'Erica One', 'Esteban', 'Euphoria Script', 'Ew', 'Expletus Sans', 'Explora', 'Fahkwang', 'Familjen Grotesk',
  'Fanwood Text', 'Farro', 'Farsan', 'Fascinate', 'Fascinate Inline', 'Faster One', 'Fasthand', 'Fauna One',
  'Faustina', 'Federant', 'Federo', 'Felipa', 'Fenix', 'Festive', 'Finger Paint', 'Finlandica',
  'Fira Sans Condensed', 'Fjalla One', 'Fjord One', 'Flamenco', 'Flavors', 'Fleur De Leah', 'Flow Circular', 'Fondamento',
  'Fontdiner Swanky', 'Frank Ruhl Libre', 'Freckle Face', 'Fredericka the Great', 'Freehand', 'Fresca', 'Frijole', 'Fruktur',
  'Fugaz One', 'Fuggles', 'Fuzzy Bubbles', 'Gaegu', 'Gafata', 'Galada', 'Galdeano', 'Galindo',
  'Gamja Flower', 'Gantari', 'Gayathri', 'Gelasio', 'Gemunu Libre', 'Genos', 'Gentium Book Plus', 'Geo'
].filter((f, idx, arr) => f.length > 2 && arr.indexOf(f) === idx);

const loadedFonts = new Set<string>(['Plus Jakarta Sans', 'Bricolage Grotesque', 'JetBrains Mono']);

export function ensureFontLoaded(fontName?: string): void {
  if (!fontName || typeof document === 'undefined') return;
  if (loadedFonts.has(fontName)) return;
  loadedFonts.add(fontName);
  const encoded = encodeURIComponent(fontName).replace(/%20/g, '+');
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${encoded}:wght@400;600;700&display=swap`;
  document.head.appendChild(link);
}

// ============================================================================
// 2. 320+ TEXT, NICKNAME & OUTDOOR ANIMATIONS
// ============================================================================
export interface AnimOption {
  id: string;
  label: string;
  category: string;
  keyframe: string;
  durationSec: number;
  timing: string;
  extraEffect: 'none' | 'neon' | 'rainbow' | 'shadow3d' | 'outline' | 'shimmer' | 'glow-pulse';
}

const BASE_KEYFRAMES = [
  { kf: 'none', name: 'Estático', cat: 'Clássico' },
  { kf: 'lj-pulse', name: 'Pulso Suave', cat: 'Pulso' },
  { kf: 'lj-blink', name: 'Piscar LED', cat: 'Luz' },
  { kf: 'lj-flash', name: 'Flash Estrela', cat: 'Luz' },
  { kf: 'lj-float', name: 'Flutuar', cat: 'Ar' },
  { kf: 'lj-float-deep', name: 'Flutuar Orbital', cat: 'Ar' },
  { kf: 'lj-bounce', name: 'Quicar Alegre', cat: 'Salto' },
  { kf: 'lj-swing', name: 'Balanço Pêndulo', cat: 'Balanço' },
  { kf: 'lj-wobble', name: 'Balanço Gelatina', cat: 'Balanço' },
  { kf: 'lj-shake', name: 'Vibração Elétrica', cat: 'Energia' },
  { kf: 'lj-jello', name: 'Elástico Pop', cat: 'Salto' },
  { kf: 'lj-heartbeat', name: 'Batimento Cardíaco', cat: 'Pulso' },
  { kf: 'lj-rubber', name: 'Borracha Viva', cat: 'Salto' },
  { kf: 'lj-zoom-breathe', name: 'Respiração Zoom', cat: 'Pulso' },
  { kf: 'lj-flip-x', name: 'Inclinação 3D Vertical', cat: '3D' },
  { kf: 'lj-flip-y', name: 'Inclinação 3D Horizontal', cat: '3D' },
  { kf: 'lj-tilt-3d', name: 'Perspectiva Espacial', cat: '3D' },
  { kf: 'lj-glitch', name: 'Glitch Digital', cat: 'Cyber' },
  { kf: 'lj-neon-glow', name: 'Brilho Neon', cat: 'Neon' },
  { kf: 'lj-rainbow-hue', name: 'Prisma Arco-Íris', cat: 'Prisma' },
  { kf: 'lj-slide-lr', name: 'Deslize Lateral', cat: 'Outdoor' },
  { kf: 'lj-marquee-pingpong', name: 'Vai e Vem Outdoor', cat: 'Outdoor' },
  { kf: 'lj-wave-letters', name: 'Onda Fluida', cat: 'Onda' },
  { kf: 'lj-tracking-expand', name: 'Expansão Cinematográfica', cat: 'Estilo' },
  { kf: 'lj-blur-focus', name: 'Foco Nebuloso', cat: 'Sonho' },
  { kf: 'lj-spark-flicker', name: 'Faísca Cintilante', cat: 'Luz' }
] as const;

const VARIANT_MODS: {
  suffix: string;
  durMult: number;
  timing: string;
  extra: AnimOption['extraEffect'];
}[] = [
  { suffix: 'Padrão', durMult: 1, timing: 'ease-in-out', extra: 'none' },
  { suffix: 'Lento', durMult: 1.8, timing: 'ease-in-out', extra: 'none' },
  { suffix: 'Rápido', durMult: 0.55, timing: 'ease-in-out', extra: 'none' },
  { suffix: 'Neon', durMult: 1, timing: 'ease-in-out', extra: 'neon' },
  { suffix: 'Neon Rápido', durMult: 0.65, timing: 'ease-in-out', extra: 'neon' },
  { suffix: 'Arco-Íris', durMult: 1.1, timing: 'linear', extra: 'rainbow' },
  { suffix: 'Arco-Íris Veloz', durMult: 0.6, timing: 'linear', extra: 'rainbow' },
  { suffix: '3D Sombra', durMult: 1, timing: 'cubic-bezier(0.22,1,0.36,1)', extra: 'shadow3d' },
  { suffix: 'Contorno', durMult: 1.1, timing: 'ease-in-out', extra: 'outline' },
  { suffix: 'Cintilante', durMult: 0.9, timing: 'ease-in-out', extra: 'shimmer' },
  { suffix: 'Aura Brilho', durMult: 1.3, timing: 'ease-in-out', extra: 'glow-pulse' },
  { suffix: 'Elástico', durMult: 0.85, timing: 'cubic-bezier(0.34,1.56,0.64,1)', extra: 'none' },
  { suffix: 'Aura Neon Lenta', durMult: 1.6, timing: 'ease-in-out', extra: 'neon' }
];

// Generate 26 * 13 = 338 unique animations (> 300!)
export const TEXT_ANIMATIONS: AnimOption[] = (() => {
  const list: AnimOption[] = [];
  let idx = 0;
  for (const base of BASE_KEYFRAMES) {
    for (const mod of VARIANT_MODS) {
      if (base.kf === 'none' && mod.suffix !== 'Padrão' && mod.extra === 'none') continue;
      idx++;
      list.push({
        id: `txt_${base.kf}_${mod.suffix.toLowerCase().replace(/[^a-z0-9]/g, '')}_${idx}`,
        label: base.kf === 'none' && mod.suffix === 'Padrão' ? 'Sem animação' : `${base.name} · ${mod.suffix}`,
        category: base.cat,
        keyframe: base.kf,
        durationSec: Number((2.0 * mod.durMult).toFixed(2)),
        timing: mod.timing,
        extraEffect: mod.extra
      });
    }
  }
  return list;
})();

export function getTextAnimationStyle(
  animId: string | undefined,
  color: string,
  neon = false,
  font?: string,
  glowColor?: string
): CSSProperties {
  if (font) ensureFontLoaded(font);
  const found = TEXT_ANIMATIONS.find((a) => a.id === animId) || TEXT_ANIMATIONS[0];
  const gColor = glowColor || color || '#f43f5e';
  const style: CSSProperties = {
    color: color || 'inherit',
    fontFamily: font ? `'${font}', sans-serif` : undefined,
    display: 'inline-block'
  };

  const animParts: string[] = [];
  if (found.keyframe !== 'none') {
    animParts.push(`${found.keyframe} ${found.durationSec}s ${found.timing} infinite`);
  }
  if (found.extraEffect === 'rainbow') {
    animParts.push(`lj-rainbow-hue ${Math.max(1.5, found.durationSec * 1.4)}s linear infinite`);
  }
  if (found.extraEffect === 'glow-pulse') {
    animParts.push(`lj-neon-glow ${found.durationSec}s ease-in-out infinite`);
  }
  if (animParts.length > 0) {
    style.animation = animParts.join(', ');
  }

  if (neon || found.extraEffect === 'neon') {
    style.textShadow = `0 0 6px ${gColor}, 0 0 14px ${gColor}99, 0 0 24px ${gColor}55`;
  } else if (found.extraEffect === 'shadow3d') {
    style.textShadow = `1px 1px 0 ${gColor}55, 2px 2px 0 ${gColor}44, 3px 3px 6px rgba(0,0,0,0.28)`;
  } else if (found.extraEffect === 'outline') {
    style.WebkitTextStroke = `0.6px ${gColor}`;
    style.textShadow = `0 0 4px ${gColor}55`;
  } else if (found.extraEffect === 'shimmer') {
    style.backgroundImage = `linear-gradient(90deg, ${color}, #ffffff, ${gColor}, ${color})`;
    style.backgroundSize = '220% auto';
    style.WebkitBackgroundClip = 'text';
    style.WebkitTextFillColor = 'transparent';
    style.animation = `${animParts.length ? animParts.join(', ') + ', ' : ''}lj-shimmer-bg 2.6s linear infinite`;
  }

  return style;
}

// ============================================================================
// 3. 320+ TAG BALLOON ANIMATIONS & GLOWS
// ============================================================================
export interface TagAnimOption {
  id: string;
  label: string;
  shape: 'pill' | 'soft' | 'sharp' | 'bubble' | 'ribbon' | 'cloud';
  keyframe: string;
  durationSec: number;
  borderMode: 'solid' | 'dashed' | 'double' | 'neon' | 'gradient';
}

const TAG_SHAPES: { shape: TagAnimOption['shape']; label: string }[] = [
  { shape: 'pill', label: 'Balão Clássico' },
  { shape: 'soft', label: 'Balão Suave' },
  { shape: 'sharp', label: 'Etiqueta Moderna' },
  { shape: 'bubble', label: 'Bolha Flutuante' },
  { shape: 'ribbon', label: 'Fita Estilizada' },
  { shape: 'cloud', label: 'Nuvem Macia' }
];

const TAG_BORDERS: { border: TagAnimOption['borderMode']; label: string }[] = [
  { border: 'solid', label: 'Borda Lisa' },
  { border: 'dashed', label: 'Pontilhada' },
  { border: 'double', label: 'Borda Dupla' },
  { border: 'neon', label: 'Neon Brilhante' },
  { border: 'gradient', label: 'Prisma Vivo' }
];

const TAG_MOTIONS = [
  { kf: 'none', name: 'Fixo', dur: 0 },
  { kf: 'lj-tag-pop', name: 'Salto Leve', dur: 1.8 },
  { kf: 'lj-float', name: 'Flutuante', dur: 2.4 },
  { kf: 'lj-pulse', name: 'Pulso', dur: 2.0 },
  { kf: 'lj-swing', name: 'Balanço', dur: 2.2 },
  { kf: 'lj-wobble', name: 'Onda Pop', dur: 2.1 },
  { kf: 'lj-heartbeat', name: 'Batida', dur: 1.6 },
  { kf: 'lj-neon-glow', name: 'Brilho Vivo', dur: 1.9 },
  { kf: 'lj-rainbow-hue', name: 'Arco-Íris', dur: 3.0 },
  { kf: 'lj-glitch', name: 'Cyber Glitch', dur: 2.5 },
  { kf: 'lj-spark-flicker', name: 'Cintilar', dur: 1.7 }
];

// 6 * 5 * 11 = 330 unique tag balloon combinations!
export const TAG_ANIMATIONS: TagAnimOption[] = (() => {
  const list: TagAnimOption[] = [];
  let i = 0;
  for (const s of TAG_SHAPES) {
    for (const b of TAG_BORDERS) {
      for (const m of TAG_MOTIONS) {
        i++;
        list.push({
          id: `tag_${s.shape}_${b.border}_${m.kf}_${i}`,
          label: `${s.label} · ${b.label} · ${m.name}`,
          shape: s.shape,
          keyframe: m.kf,
          durationSec: m.dur,
          borderMode: b.border
        });
      }
    }
  }
  return list;
})();

export function getTagBalloonStyle(tag: PersonalTag): CSSProperties {
  ensureFontLoaded(tag.font);
  const anim = TAG_ANIMATIONS.find((t) => t.id === tag.animationId) || TAG_ANIMATIONS[0];
  const radiusMap: Record<TagAnimOption['shape'], string> = {
    pill: '9999px',
    soft: '10px',
    sharp: '4px',
    bubble: '18px 18px 18px 4px',
    ribbon: '2px 14px 2px 14px',
    cloud: '20px 8px 20px 8px'
  };

  const borderStyle =
    anim.borderMode === 'dashed'
      ? `1.5px dashed ${tag.glowColor}`
      : anim.borderMode === 'double'
      ? `3px double ${tag.glowColor}`
      : `1.5px solid ${tag.glowColor}`;

  const style: CSSProperties = {
    fontFamily: `'${tag.font}', sans-serif`,
    color: tag.textColor,
    backgroundColor: tag.bgColor,
    borderRadius: radiusMap[anim.shape],
    border: borderStyle,
    boxShadow: tag.neon || anim.borderMode === 'neon'
      ? `0 0 8px ${tag.glowColor}, 0 0 18px ${tag.glowColor}66`
      : `0 2px 8px ${tag.glowColor}25`
  };

  if (anim.borderMode === 'gradient') {
    style.backgroundImage = `linear-gradient(135deg, ${tag.bgColor}, ${tag.glowColor}44, ${tag.bgColor})`;
    style.backgroundSize = '200% 200%';
    style.animation = `${anim.keyframe !== 'none' ? `${anim.keyframe} ${anim.durationSec}s ease-in-out infinite, ` : ''}lj-shimmer-bg 3s ease infinite`;
  } else if (anim.keyframe !== 'none') {
    style.animation = `${anim.keyframe} ${anim.durationSec}s ease-in-out infinite`;
  }

  return style;
}

// ============================================================================
// 4. 420+ ANIMATED PROFILE PHOTO FRAMES
// ============================================================================
export interface FrameOption {
  id: string;
  label: string;
  category: string;
  pattern: 'solid' | 'conic-rainbow' | 'conic-dual' | 'dashed' | 'dotted' | 'double' | 'neon-ring' | 'prism' | 'cyber' | 'sakura';
  motion: 'none' | 'spin' | 'spin-rev' | 'pulse' | 'morph' | 'flicker' | 'float';
  speedSec: number;
}

const FRAME_PATTERNS: { pattern: FrameOption['pattern']; label: string; cat: string }[] = [
  { pattern: 'solid', label: 'Aro Puro', cat: 'Essencial' },
  { pattern: 'conic-rainbow', label: 'Prisma Arco-Íris', cat: 'Holográfico' },
  { pattern: 'conic-dual', label: 'Órbita Dupla', cat: 'Energia' },
  { pattern: 'dashed', label: 'Engrenagem Tracejada', cat: 'Cyber' },
  { pattern: 'dotted', label: 'Constelação Pontilhada', cat: 'Estelar' },
  { pattern: 'double', label: 'Coroa Dupla', cat: 'Nobre' },
  { pattern: 'neon-ring', label: 'Anel Neon', cat: 'Neon' },
  { pattern: 'prism', label: 'Cristal Iridescente', cat: 'Holográfico' },
  { pattern: 'cyber', label: 'Visor Futurista', cat: 'Cyber' },
  { pattern: 'sakura', label: 'Aura Pétala', cat: 'Floral' }
];

const FRAME_MOTIONS: { motion: FrameOption['motion']; label: string }[] = [
  { motion: 'none', label: 'Fixo' },
  { motion: 'spin', label: 'Giro Horário' },
  { motion: 'spin-rev', label: 'Giro Anti-Horário' },
  { motion: 'pulse', label: 'Pulso de Luz' },
  { motion: 'morph', label: 'Orgânico Fluido' },
  { motion: 'flicker', label: 'Faísca Viva' },
  { motion: 'float', label: 'Levitação' }
];

const FRAME_SPEEDS = [
  { label: 'Sereno', sec: 8 },
  { label: 'Suave', sec: 5 },
  { label: 'Dinâmico', sec: 3 },
  { label: 'Turbo', sec: 1.6 },
  { label: 'Ultra', sec: 0.9 },
  { label: 'Hipnótico', sec: 12 }
];

// 10 * 7 * 6 = 420 distinct frame presets!
export const FRAME_CATALOG: FrameOption[] = (() => {
  const list: FrameOption[] = [
    {
      id: 'none',
      label: 'Sem moldura',
      category: 'Nenhuma',
      pattern: 'solid',
      motion: 'none',
      speedSec: 0
    }
  ];
  let i = 0;
  for (const p of FRAME_PATTERNS) {
    for (const m of FRAME_MOTIONS) {
      for (const sp of FRAME_SPEEDS) {
        i++;
        list.push({
          id: `frm_${p.pattern}_${m.motion}_${sp.sec}_${i}`,
          label: `${p.label} · ${m.label} (${sp.label})`,
          category: p.cat,
          pattern: p.pattern,
          motion: m.motion,
          speedSec: sp.sec
        });
      }
    }
  }
  return list;
})();

export function getFrameRingStyle(config?: FrameConfig): CSSProperties {
  if (!config || config.styleId === 'none') return {};
  const preset = FRAME_CATALOG.find((f) => f.id === config.styleId) || FRAME_CATALOG[1];
  if (preset.id === 'none') return {};

  const color = config.color || '#f43f5e';
  const secondary = config.secondaryColor || '#38bdf8';
  const width = Math.max(1, Math.min(10, config.width || 3));
  const glow = config.glow ?? 10;
  const opacity = config.opacity ?? 1;
  const radius = config.shape === 'rounded' ? '18px' : '9999px';

  const style: CSSProperties = {
    borderRadius: radius,
    opacity,
    padding: `${width}px`,
    boxShadow: config.neon
      ? `0 0 ${Math.max(8, glow)}px ${color}, 0 0 ${Math.max(16, glow * 1.8)}px ${color}88`
      : glow > 0
      ? `0 0 ${glow}px ${color}77`
      : undefined
  };

  if (preset.pattern === 'conic-rainbow' || preset.pattern === 'prism') {
    style.background = `conic-gradient(from 0deg, ${color}, #f59e0b, #10b981, ${secondary}, #8b5cf6, ${color})`;
  } else if (preset.pattern === 'conic-dual') {
    style.background = `conic-gradient(from 0deg, ${color}, transparent 35%, ${secondary}, transparent 75%, ${color})`;
  } else if (preset.pattern === 'sakura') {
    style.background = `conic-gradient(from 45deg, ${color}, #fbcfe8, ${color}, #fda4af, ${color})`;
  } else if (preset.pattern === 'cyber') {
    style.background = `linear-gradient(135deg, ${color}, ${secondary}, ${color})`;
    style.outline = `1.5px dashed ${color}`;
    style.outlineOffset = '2px';
  } else if (preset.pattern === 'dashed') {
    style.border = `${width}px dashed ${color}`;
    style.padding = '2px';
  } else if (preset.pattern === 'dotted') {
    style.border = `${width}px dotted ${color}`;
    style.padding = '2px';
  } else if (preset.pattern === 'double') {
    style.border = `${Math.max(3, width)}px double ${color}`;
    style.padding = '2px';
  } else {
    style.background = `linear-gradient(135deg, ${color}, ${secondary})`;
  }

  const animMap: Record<FrameOption['motion'], string> = {
    none: '',
    spin: `lj-spin-slow ${preset.speedSec}s linear infinite`,
    'spin-rev': `lj-spin-reverse ${preset.speedSec}s linear infinite`,
    pulse: `lj-frame-pulse-ring ${preset.speedSec}s ease-in-out infinite`,
    morph: `lj-frame-morph ${preset.speedSec}s ease-in-out infinite`,
    flicker: `lj-spark-flicker ${preset.speedSec}s ease-in-out infinite`,
    float: `lj-float ${preset.speedSec}s ease-in-out infinite`
  };

  if (animMap[preset.motion]) {
    style.animation = animMap[preset.motion];
  }
  style.color = color;
  return style;
}

export const DEFAULT_FRAME_CONFIG: FrameConfig = {
  styleId: 'none',
  shape: 'circle',
  color: '#f43f5e',
  secondaryColor: '#38bdf8',
  width: 3,
  glow: 10,
  opacity: 1,
  neon: false
};

export const DEFAULT_NICKNAME_STYLE = {
  font: 'Bricolage Grotesque',
  color: '#0f172a',
  animationId: TEXT_ANIMATIONS[0].id,
  neon: false,
  glowColor: '#f43f5e'
};
