import React, { useMemo, useState } from 'react';
import { Search, ChevronDown, X } from 'lucide-react';
import { ensureFontLoaded } from '../lib/stylesRegistry';

interface OptionItem {
  id: string;
  label: string;
  category?: string;
}

interface SearchableStyleSelectProps {
  label: string;
  value: string;
  options: OptionItem[];
  onChange: (id: string) => void;
  isFontSelector?: boolean;
}

export const SearchableStyleSelect: React.FC<SearchableStyleSelectProps> = ({
  label,
  value,
  options,
  onChange,
  isFontSelector = false
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [limitCount, setLimitCount] = useState(60);

  const selectedLabel = useMemo(() => {
    return options.find((o) => o.id === value)?.label || value || 'Selecionar';
  }, [options, value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) => o.label.toLowerCase().includes(q) || (o.category && o.category.toLowerCase().includes(q))
    );
  }, [options, query]);

  const visible = filtered.slice(0, limitCount);

  return (
    <div className="relative">
      <div className="mb-1 flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
        <span>{label}</span>
        <span className="tabular-nums text-[11px] text-slate-400">{options.length} opções</span>
      </div>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex h-10 w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 text-left text-xs font-medium text-slate-800 transition hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
      >
        <span
          className="truncate"
          style={isFontSelector ? { fontFamily: `'${value}', sans-serif` } : undefined}
        >
          {selectedLabel}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs sm:static sm:inset-auto sm:mt-1.5 sm:block sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl dark:border-slate-700 dark:bg-slate-900 sm:absolute sm:left-0 sm:right-0 sm:z-50 sm:max-w-none">
            <div className="mb-2 flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setLimitCount(60);
                  }}
                  placeholder="Buscar estilo..."
                  autoFocus
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs text-slate-800 outline-none focus:border-rose-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-60 space-y-1 overflow-y-auto pr-1">
              {visible.map((opt) => {
                if (isFontSelector) ensureFontLoaded(opt.id);
                const active = opt.id === value;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onChange(opt.id);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition ${
                      active
                        ? 'bg-rose-500 text-white'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span
                      className="truncate"
                      style={isFontSelector ? { fontFamily: `'${opt.id}', sans-serif`, fontSize: '14px' } : undefined}
                    >
                      {opt.label}
                    </span>
                    {opt.category && (
                      <span
                        className={`ml-2 shrink-0 text-[10px] ${
                          active ? 'text-white/80' : 'text-slate-400'
                        }`}
                      >
                        {opt.category}
                      </span>
                    )}
                  </button>
                );
              })}

              {filtered.length > visible.length && (
                <button
                  type="button"
                  onClick={() => setLimitCount((c) => c + 80)}
                  className="mt-1 w-full rounded-xl bg-slate-100 py-2 text-center text-xs font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  Carregar mais ({filtered.length - visible.length} restantes)
                </button>
              )}

              {filtered.length === 0 && (
                <p className="py-4 text-center text-xs text-slate-400">Nenhum estilo encontrado.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
